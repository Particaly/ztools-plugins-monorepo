/**
 * 排查用：正文首行是行内代码片时，hover 高亮的边框被谁裁掉。
 * 用法：node scripts/probe-codechip.mjs
 * 产物：out/probe-chip-hover.png / out/probe-chip-geo.json
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";
import { CdpClient, waitForTarget } from "./lib/cdp.mjs";
import { serveStatic } from "./lib/static-server.mjs";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-probe/data";
const SNAP_MEMO_DIR = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
const SETTING_DIST = path.join(PROJECT_ROOT, "internal-plugins/setting/dist");
const PORT = 9334;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const env = {};
for (const [k, v] of Object.entries(process.env)) {
  if (!v || k.startsWith("ELECTRON_")) continue;
  env[k] = v;
}
Object.assign(env, {
  ZTOOLS_DATA_ROOT: DATA_ROOT,
  ZTOOLS_LEGACY_USER_DATA_PATH: path.join(DATA_ROOT, "legacy"),
  ZTOOLS_E2E: "1",
});

/**
 * 结束宿主进程。
 * ZTools 点关闭是「收进托盘」，app.close() 会一直挂着不返回（进程与窗口都留着），
 * 所以先温和关闭，超时就直接强杀，保证脚本一定能退出。
 */
async function forceQuit(app) {
  const closed = await Promise.race([
    app.close().then(() => true).catch(() => true),
    sleep(3000).then(() => false),
  ]);
  if (closed) return;
  console.log("[exit] 宿主未响应关闭，强制结束进程");
  try {
    await app.evaluate(({ app: electronApp }) => electronApp.exit(0));
  } catch {
    /* 连接已断，走 kill */
  }
  try {
    app.process()?.kill();
  } catch {
    /* 已经退出 */
  }
}

async function execInSettings(app, source, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await app.evaluate(async ({ webContents }, src) => {
      const c = webContents
        .getAllWebContents()
        .find((w) => !w.getURL().includes("out/renderer/index.html") && !w.getURL().includes("snap-memo"));
      if (!c) return { __error: "no settings wc" };
      try {
        return await c.executeJavaScript(src);
      } catch (e) {
        return { __error: String(e?.message || e) };
      }
    }, source);
    if (!r?.__error) return r;
    await sleep(400);
  }
  return null;
}

const CHIP_HTML =
  "<p>查看状态 <code class=\"code-chip\">git status</code>，提交 <code class=\"code-chip\">git commit -m \"msg\"</code>，推送 <code class=\"code-chip\">git push</code></p>" +
  "<p>顺手记一下常用命令，点一下即复制</p>";

async function main() {
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
  const settingServer = await serveStatic(SETTING_DIST, 5177).catch(() => null);
  const app = await electron.launch({
    args: [`--remote-debugging-port=${PORT}`, "--disable-gpu", PROJECT_ROOT],
    cwd: PROJECT_ROOT,
    env,
    timeout: 90000,
  });
  const win = await app.firstWindow();
  await win.waitForLoadState("domcontentloaded");
  await sleep(1800);
  await app.evaluate(({ nativeTheme }) => {
    nativeTheme.themeSource = "light";
  });

  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, "snap-memo");
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", "snap-memo"), targetDir, { recursive: true });

  await win.evaluate(() => window.ztools?.openSettings?.());
  await sleep(2500);
  await execInSettings(app, `window.ztools.internal.adoptPluginEntity(${JSON.stringify(targetDir)})`);
  await execInSettings(app, "window.ztools.internal.notifyPluginsChanged?.(); true");
  await sleep(500);

  await win.keyboard.press("Escape");
  await sleep(1500);
  const input = win.locator(".search-input").first();
  await input.click();
  await input.fill("备忘");
  await sleep(700);
  await win.keyboard.press("Enter");
  await sleep(3000);

  const target = await waitForTarget(PORT, (t) => t.url.includes("snap-memo"), 15000);
  const cdp = await CdpClient.connect(target.webSocketDebuggerUrl);

  await cdp.send("Runtime.evaluate", {
    expression: `(async () => {
      window.ztools.dbStorage.setItem('sm/tour-done', true);
      const groupsDoc = await window.ztools.db.get('sm/groups');
      const gid = groupsDoc?.groups?.[0]?.id ?? null;
      const now = Date.now();
      const base = { kind: 'text', groupId: gid, tags: ['命令'], keyword: '', useCount: 0,
        lastUsedAt: null, createdAt: now, updatedAt: now, schemaVersion: 1 };
      await window.ztools.db.put({ _id: 'sm/memo/probe-chip', id: 'probe-chip',
        title: '常用命令（点击代码片即复制）',
        content: '查看状态 git status，提交 git commit -m "msg"，推送 git push\\n顺手记一下常用命令，点一下即复制',
        html: ${JSON.stringify(CHIP_HTML)}, pinned: true, order: -3, ...base, updatedAt: now + 30 });
      return 'ok';
    })()`,
    returnByValue: true,
  });
  await cdp.send("Page.reload", { ignoreCache: true });
  await sleep(2500);

  // 放大前快照，退出前还原：别把 1.5 倍缩放留给宿主记住
  const layout = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("out/renderer/index.html"));
    if (!w) return null;
    const child = w.contentView.children[0];
    return {
      bounds: w.getBounds(),
      zoom: w.webContents.getZoomFactor(),
      childBounds: child ? child.getBounds() : null,
      childZoom: child ? child.webContents.getZoomFactor() : null,
    };
  });

  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("out/renderer/index.html"));
    if (!w) return;
    w.setBounds({ x: 60, y: 40, width: 1200, height: 957 });
    const child = w.contentView.children[0];
    if (child) {
      child.setBounds({ x: 0, y: 87, width: 1200, height: 870 });
      child.webContents.setZoomFactor(1.5);
    }
    w.show();
    w.focus();
  });
  await sleep(800);

  const before = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("out/probe-chip-normal.png", Buffer.from(before.data, "base64"));

  // 取首个代码片的矩形，并把鼠标移上去触发 hover
  const rect = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector('.memo-item .code-chip');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2, top: r.top, h: r.height };
    })()`,
    returnByValue: true,
  });
  console.log("chip rect:", JSON.stringify(rect.result.value));
  const { x, y } = rect.result.value;
  await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, buttons: 0 });
  await sleep(400);

  const geo = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector('.memo-item .code-chip');
      const chain = [];
      let n = el;
      while (n && n !== document.body) {
        const cs = getComputedStyle(n);
        const r = n.getBoundingClientRect();
        chain.push({ cls: n.className?.toString().slice(0, 40), top: +r.top.toFixed(1),
          h: +r.height.toFixed(1), overflow: cs.overflow, mask: cs.maskImage,
          padTop: cs.paddingTop, lineHeight: cs.lineHeight, display: cs.display, border: cs.borderTopWidth });
        n = n.parentElement;
      }
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return { chip: { top: +r.top.toFixed(1), h: +r.height.toFixed(1), border: cs.borderTopWidth,
        color: cs.borderTopColor, pad: cs.padding, lh: cs.lineHeight, font: cs.fontSize }, chain };
    })()`,
    returnByValue: true,
  });
  fs.writeFileSync("out/probe-chip-geo.json", JSON.stringify(geo.result.value, null, 1));

  const after = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("out/probe-chip-hover.png", Buffer.from(after.data, "base64"));

  // 三种「高亮描边」画法对比：看哪种能把上边框画实
  const variants = {
    inset: "box-shadow: inset 0 0 0 1px #059669 !important; border-color: transparent !important;",
    hairline1: "border-width: 1px !important;",
    outline: "outline: 1px solid #059669 !important; outline-offset: -1px !important;",
  };
  for (const [name, css] of Object.entries(variants)) {
    await cdp.send("Runtime.evaluate", {
      expression: `(() => {
        let el = document.getElementById('probe-variant');
        if (!el) { el = document.createElement('style'); el.id = 'probe-variant'; document.head.appendChild(el); }
        el.textContent = '.code-chip:hover, .code-chip.__hover { ${css} }';
        document.querySelector('.memo-item .code-chip')?.classList.add('__hover');
        return true;
      })()`,
      returnByValue: true,
    });
    await sleep(250);
    const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(`out/probe-chip-${name}.png`, Buffer.from(shot.data, "base64"));
  }
  // DPR=1（不放大）再验一次：确认修复不依赖 1.5 倍缩放
  await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("out/renderer/index.html"));
    const child = w?.contentView.children[0];
    if (child) child.webContents.setZoomFactor(1);
  });
  await sleep(600);
  const rect1 = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const el = document.querySelector('.memo-item .code-chip');
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
    })()`,
    returnByValue: true,
  });
  if (rect1.result.value) {
    await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...rect1.result.value, buttons: 0 });
    await sleep(350);
    const shot1 = await cdp.send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync("out/probe-chip-hover-dpr1.png", Buffer.from(shot1.data, "base64"));
  }

  console.log("wrote out/probe-chip-hover.png + variants + geo + dpr1");

  if (layout) {
    await app.evaluate(({ BrowserWindow }, s) => {
      const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("out/renderer/index.html"));
      if (!w) return;
      if (typeof s.zoom === "number") w.webContents.setZoomFactor(s.zoom);
      const child = w.contentView.children[0];
      if (child) {
        if (typeof s.childZoom === "number") child.webContents.setZoomFactor(s.childZoom);
        if (s.childBounds) child.setBounds(s.childBounds);
      }
      w.setBounds(s.bounds);
    }, layout);
    await sleep(300);
  }
  await forceQuit(app);
  if (settingServer) await settingServer.close();
}

main().catch((e) => {
  console.error("FATAL:", e?.stack || e);
  process.exit(1);
});
