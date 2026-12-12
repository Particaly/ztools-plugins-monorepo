/**
 * 打开一个可观察的 ZTools 真宿主：装好 snap-memo、关掉新手引导、按录制参数放大到 1200x957，
 * 然后保持运行，便于人工检查录制前的界面状态（不录屏）。
 *
 * 用法：node scripts/open-host.mjs
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";
import { serveStatic } from "./lib/static-server.mjs";

const ELECTRON = "D:/workspace/self/ZTools/node_modules/electron/dist/electron.exe";
const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
const SNAP_MEMO_DIR = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
const SETTING_DIST = path.join(PROJECT_ROOT, "internal-plugins/setting/dist");
const PORT = 9333;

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

async function execInSettings(app, source, timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const r = await app.evaluate(async ({ webContents }, src) => {
      const c = webContents.getAllWebContents().find((w) => !w.getURL().includes("out/renderer/index.html"));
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

async function main() {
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
  const adopted = await execInSettings(
    app,
    `window.ztools.internal.adoptPluginEntity(${JSON.stringify(targetDir)})`,
  );
  console.log("adopt:", JSON.stringify(adopted));
  await execInSettings(app, "window.ztools.internal.notifyPluginsChanged?.(); true");
  await sleep(500);

  await win.keyboard.press("Escape");
  await sleep(1500);
  await win.locator(".search-input").first().click();
  await win.locator(".search-input").first().fill("备忘");
  await sleep(800);
  await win.keyboard.press("Enter");
  await sleep(3000);

  // 放大前先记下窗口与缩放的原始状态：Ctrl+C 退出时还原，别把 1.5 倍缩放留给下次启动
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
    w.webContents.setZoomFactor(1.5);
    w.show();
    w.focus();
  });

  const wc = await app.evaluate(({ webContents }) =>
    webContents.getAllWebContents().map((w) => ({ url: w.getURL(), id: w.id })),
  );
  console.log("webContents:", JSON.stringify(wc));
  console.log("ZTools 已启动，保持运行中；Ctrl+C 结束。");

  // 保持进程存活，直到用户手动结束
  process.on("SIGINT", async () => {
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
    process.exit(0);
  });
  setInterval(() => {}, 1 << 30);
}

main().catch((e) => {
  console.error("FATAL:", e?.stack || e);
  process.exit(1);
});
