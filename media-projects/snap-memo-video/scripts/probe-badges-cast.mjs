/**
 * 调试：禁用 GPU + 1.5x 缩放后，Alt 快贴角标是否真的画出来。
 * 直接读 DOM（badge 数、layer 是否存在、activeElement、hasFocus），并落一张插件截图。
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";
import { CdpClient, waitForTarget } from "./lib/cdp.mjs";
import { serveStatic } from "./lib/static-server.mjs";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
const SNAP = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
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

const server = await serveStatic(path.join(PROJECT_ROOT, "internal-plugins/setting/dist"), 5177).catch(() => null);
fs.rmSync(DATA_ROOT, { recursive: true, force: true });

const app = await electron.launch({
  args: [`--remote-debugging-port=${PORT}`, "--disable-gpu", PROJECT_ROOT],
  cwd: PROJECT_ROOT,
  env,
  timeout: 90000,
});
const win = await app.firstWindow();
await win.waitForLoadState("domcontentloaded");
await sleep(1800);
await app.evaluate(({ nativeTheme }) => { nativeTheme.themeSource = "light"; });

const pluginsRoot = path.join(DATA_ROOT, "plugins");
fs.mkdirSync(pluginsRoot, { recursive: true });
fs.cpSync(path.join(SNAP, "release", "snap-memo"), path.join(pluginsRoot, "snap-memo"), { recursive: true });
await win.evaluate(() => window.ztools?.openSettings?.());
await sleep(2500);
await app.evaluate(async ({ webContents }, dir) => {
  const c = webContents.getAllWebContents().find((w) => w.getURL().includes("5177"));
  return c.executeJavaScript(`window.ztools.internal.adoptPluginEntity(${JSON.stringify(dir)})`);
}, path.join(pluginsRoot, "snap-memo"));
await win.keyboard.press("Escape");
await sleep(1200);
await win.locator(".search-input").first().click();
await win.locator(".search-input").first().fill("备忘");
await sleep(700);
await win.keyboard.press("Enter");
await sleep(3000);

const target = await waitForTarget(PORT, (t) => t.url.includes("snap-memo"), 15000);
const cdp = await CdpClient.connect(target.webSocketDebuggerUrl);
const ev = async (expr) => (await cdp.send("Runtime.evaluate", { expression: expr, returnByValue: true, awaitPromise: true })).result.value;

await app.evaluate(async ({ webContents }) => {
  const c = webContents.getAllWebContents().find((w) => w.getURL().includes("snap-memo"));
  await c.executeJavaScript(`window.ztools.dbStorage.setItem('sm/tour-done', true)`);
  return c.executeJavaScript("location.reload(); true");
});
await sleep(2500);

await app.evaluate(({ BrowserWindow }) => {
  const w = BrowserWindow.getAllWindows().find((x) => x.webContents.getURL().includes("out/renderer/index.html"));
  w.setBounds({ x: 60, y: 40, width: 1200, height: 957 });
  const c = w.contentView.children[0];
  if (c) { c.setBounds({ x: 0, y: 87, width: 1200, height: 870 }); c.webContents.setZoomFactor(1.5); }
  w.webContents.setZoomFactor(1.5);
  w.show();
  w.focus();
});
await sleep(800);

// 注入全页重绘动画：让 screencast 每次都拿到包含 fixed 覆盖层的完整帧
await ev(`(() => {
  const st = document.createElement('style');
  st.textContent = '@keyframes smrepaint{0%{opacity:.999}100%{opacity:1}} html::after{content:"";position:fixed;inset:0;pointer-events:none;z-index:99999;background:transparent;animation:smrepaint .35s linear infinite}';
  document.head.appendChild(st);
  return true;
})()`);

console.log("before:", await ev(`JSON.stringify({focus:document.hasFocus(),active:document.activeElement?.tagName,badges:document.querySelectorAll('.quick-key-badge').length,layer:!!document.querySelector('.quick-key-layer')})`));

// 方式 A：把焦点给插件后直接发 Alt
await app.evaluate(({ webContents }) => {
  const c = webContents.getAllWebContents().find((w) => w.getURL().includes("snap-memo"));
  c.focus();
});
await sleep(300);
await cdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Alt", code: "AltLeft", windowsVirtualKeyCode: 18, nativeVirtualKeyCode: 18, modifiers: 1 });
await sleep(1000);
console.log("after A:", await ev(`JSON.stringify({focus:document.hasFocus(),active:document.activeElement?.tagName,badges:document.querySelectorAll('.quick-key-badge').length,layer:!!document.querySelector('.quick-key-layer'),html:(document.querySelector('.quick-key-layer')?.innerHTML||'').slice(0,100)})`));
// 录屏测试
const frames = [];
cdp.on("Page.screencastFrame", (p) => {
  frames.push(Buffer.from(p.data, "base64"));
  cdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
});
await cdp.send("Page.enable");
await cdp.send("Page.startScreencast", { format: "jpeg", quality: 82, maxWidth: 1200, maxHeight: 870, everyNthFrame: 1 });
await sleep(1500);
await cdp.send("Page.stopScreencast");
fs.mkdirSync("out/probe-cast", { recursive: true });
frames.forEach((b, i) => fs.writeFileSync(`out/probe-cast/${String(i).padStart(3, "0")}.jpg`, b));
console.log("cast frames:", frames.length);

const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync("out/probe-badges.png", Buffer.from(shot.data, "base64"));

await cdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Alt", code: "AltLeft", windowsVirtualKeyCode: 18, nativeVirtualKeyCode: 18 });
await sleep(500);

// 方式 B：鼠标移动带 altKey
await cdp.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: 300, y: 260, button: "none", buttons: 0, modifiers: 1 });
await sleep(900);
console.log("after B:", await ev(`JSON.stringify({badges:document.querySelectorAll('.quick-key-badge').length,layer:!!document.querySelector('.quick-key-layer')})`));
const shot2 = await cdp.send("Page.captureScreenshot", { format: "png" });
fs.writeFileSync("out/probe-badges-b.png", Buffer.from(shot2.data, "base64"));

await app.close();
if (server) await server.close();
process.exit(0);
