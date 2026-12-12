/**
 * 排查用：注入「正文第一行就是代码块」的备忘，截图看标题行是否把代码块顶掉一截。
 * 用法：node scripts/probe-codeblock.mjs
 * 产物：out/probe-codeblock.png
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

const CODE_HTML =
  '<pre class="code-block" data-lang="bash"><code>pnpm install\npnpm build\npnpm release</code></pre>' +
  "<p>先构建再发布，顺序别反。</p>";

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
      const base = { kind: 'text', groupId: gid, tags: [], keyword: '', pinned: false, useCount: 0,
        lastUsedAt: null, createdAt: now, updatedAt: now, schemaVersion: 1 };
      await window.ztools.db.put({ _id: 'sm/memo/probe-code', id: 'probe-code', title: '部署命令',
        content: 'pnpm install\\npnpm build\\npnpm release\\n先构建再发布，顺序别反。',
        html: ${JSON.stringify(CODE_HTML)}, order: -2, ...base, pinned: true, updatedAt: now + 20 });
      await window.ztools.db.put({ _id: 'sm/memo/probe-code-untitled', id: 'probe-code-untitled',
        title: '', content: 'docker compose up -d\\n然后等健康检查',
        html: '<pre class="code-block" data-lang="bash"><code>docker compose up -d</code></pre><p>然后等健康检查</p>',
        order: -1, ...base, updatedAt: now + 11 });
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

  const geo = await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const item = [...document.querySelectorAll('.memo-item')].find((el) => el.textContent.includes('docker compose'));
      if (!item) return null;
      const pick = (sel) => {
        const el = item.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        const cs = getComputedStyle(el);
        return { sel, top: +r.top.toFixed(1), bottom: +r.bottom.toFixed(1), h: +r.height.toFixed(1),
          mt: cs.marginTop, pt: cs.paddingTop, overflow: cs.overflow, display: cs.display };
      };
      const box = item.getBoundingClientRect();
      return { item: { top: +box.top.toFixed(1), h: +box.height.toFixed(1) },
        nodes: ['.body', '.collapse-box', '.line-preview', '.preview-clip', '.sm-rich > .code-block', '.code-block']
          .map(pick) };
    })()`,
    returnByValue: true,
  });
  console.log("GEO", JSON.stringify(geo.result.value, null, 1));

  // 展开「部署命令」这张卡：看展开态里代码块首行是否被标题行盖住
  await cdp.send("Runtime.evaluate", {
    expression: `(() => {
      const item = [...document.querySelectorAll('.memo-item')].find((el) => el.textContent.includes('pnpm install'));
      const main = item?.querySelector('.line-main');
      if (main) main.click();
      return !!main;
    })()`,
    returnByValue: true,
  });
  await sleep(900);
  const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("out/probe-codeblock-expanded.png", Buffer.from(shot2.data, "base64"));

  const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
  fs.mkdirSync("out", { recursive: true });
  fs.writeFileSync("out/probe-codeblock.png", Buffer.from(shot.data, "base64"));
  console.log("wrote out/probe-codeblock.png");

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
