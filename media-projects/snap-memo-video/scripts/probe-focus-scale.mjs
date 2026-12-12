/**
 * 探针 5：焦点归属 + 缩放录制（窗口 1.5x）+ 插件页输入路径。
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
const SNAP_MEMO_DIR = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
const PORT = 9333;

const env = {};
for (const [k, v] of Object.entries(process.env)) {
  if (!v) continue;
  if (k.startsWith("ELECTRON_")) continue;
  env[k] = v;
}
Object.assign(env, {
  ZTOOLS_DATA_ROOT: DATA_ROOT,
  ZTOOLS_LEGACY_USER_DATA_PATH: path.join(DATA_ROOT, "legacy"),
  ZTOOLS_E2E: "1",
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

class Cdp {
  constructor(ws) {
    this.ws = ws;
    this.id = 0;
    this.pending = new Map();
    this.handlers = new Map();
    ws.addEventListener("message", (ev) => {
      const msg = JSON.parse(ev.data);
      if (msg.id && this.pending.has(msg.id)) {
        const { resolve, reject } = this.pending.get(msg.id);
        this.pending.delete(msg.id);
        msg.error ? reject(new Error(JSON.stringify(msg.error))) : resolve(msg.result);
      } else if (msg.method) {
        for (const fn of this.handlers.get(msg.method) ?? []) fn(msg.params);
      }
    });
  }
  static async connect(url) {
    const ws = new WebSocket(url);
    await new Promise((resolve, reject) => {
      ws.addEventListener("open", resolve, { once: true });
      ws.addEventListener("error", reject, { once: true });
    });
    return new Cdp(ws);
  }
  send(method, params = {}) {
    const id = ++this.id;
    this.ws.send(JSON.stringify({ id, method, params }));
    return new Promise((resolve, reject) => this.pending.set(id, { resolve, reject }));
  }
  on(method, fn) {
    if (!this.handlers.has(method)) this.handlers.set(method, []);
    this.handlers.get(method).push(fn);
  }
}

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  return res.json();
}

function jpegSize(buf) {
  let i = 2;
  while (i < buf.length) {
    if (buf[i] !== 0xff) { i++; continue; }
    const marker = buf[i + 1];
    if (marker >= 0xc0 && marker <= 0xc3) return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    i += 2 + buf.readUInt16BE(i + 2);
  }
  return null;
}

async function main() {
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
  fs.rmSync("out/probe", { recursive: true, force: true });
  fs.mkdirSync("out/probe", { recursive: true });

  const app = await electron.launch({
    args: [`--remote-debugging-port=${PORT}`, PROJECT_ROOT],
    cwd: PROJECT_ROOT,
    env,
    timeout: 90000,
  });
  const win = await app.firstWindow();
  await win.waitForLoadState("domcontentloaded");
  await sleep(2000);

  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, "snap-memo");
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", "snap-memo"), targetDir, { recursive: true });
  await win.evaluate(() => window.ztools?.openSettings?.());
  await sleep(2500);
  await app.evaluate(async ({ webContents }, dir) => {
    const c = webContents.getAllWebContents().find((w) => w.getURL().includes("5177"));
    return c.executeJavaScript(`window.ztools.internal.adoptPluginEntity(${JSON.stringify(dir)})`);
  }, targetDir);
  await app.evaluate(async ({ webContents }) => {
    const c = webContents.getAllWebContents().find((w) => w.getURL().includes("5177"));
    return c.executeJavaScript("window.ztools.internal.notifyPluginsChanged?.(); true");
  });
  await win.keyboard.press("Escape");
  await sleep(1000);
  const input = win.locator(".search-input").first();
  await input.click();
  await input.pressSequentially("备忘", { delay: 120 });
  await sleep(700);
  await input.press("Enter");
  await sleep(3500);

  // 焦点状态
  console.log("host active:", await win.evaluate(() => ({
    active: document.activeElement?.className,
    focused: document.hasFocus(),
    inner: [innerWidth, innerHeight],
  })));
  const pluginTarget = (await listTargets()).find((t) => t.url.includes("snap-memo"));
  const pluginCdp = await Cdp.connect(pluginTarget.webSocketDebuggerUrl);

  // 关掉引导：tour-done 必须是布尔 true（repository 里 === true 判断）
  const tour = await app.evaluate(async ({ webContents }) => {
    const c = webContents.getAllWebContents().find((w) => w.getURL().includes("snap-memo"));
    return c.executeJavaScript(`(function(){ try { window.ztools.dbStorage.setItem('sm/tour-done', true); return 'set:' + window.ztools.dbStorage.getItem('sm/tour-done'); } catch(e){ return 'err ' + e.message; } })()`);
  });
  console.log("tour:", tour);
  await pluginCdp.send("Page.reload", { ignoreCache: true });
  await sleep(2500);
  const pstate = await pluginCdp.send("Runtime.evaluate", {
    expression: `JSON.stringify({
      focused: document.hasFocus(),
      active: document.activeElement?.tagName + '.' + (document.activeElement?.className||''),
      tour: !!document.querySelector('.tour-card'),
      rows: document.querySelectorAll('.row').length,
      inputs: [...document.querySelectorAll('input,textarea,[contenteditable]')].map(e => e.tagName + '.' + (e.className||'') + '|' + (e.placeholder||'')).slice(0,8),
      inner: [innerWidth, innerHeight],
    })`,
    returnByValue: true,
  });
  console.log("plugin state:", pstate.result.value);

  // 1.5x 缩放
  const scaled = await app.evaluate(({ BrowserWindow }) => {
    const w = BrowserWindow.getAllWindows().find((x) => x.isVisible());
    if (!w) return "no window";
    w.setBounds({ x: 60, y: 40, width: 1200, height: 957 });
    const child = w.contentView.children[0];
    if (child) {
      child.setBounds({ x: 0, y: 87, width: 1200, height: 870 });
      child.webContents.setZoomFactor(1.5);
    }
    w.webContents.setZoomFactor(1.5);
    return { bounds: w.getBounds(), children: w.contentView.children.length };
  });
  console.log("scaled:", JSON.stringify(scaled));
  await sleep(1200);
  console.log("host inner after scale:", await win.evaluate(() => [innerWidth, innerHeight]));
  const pstate2 = await pluginCdp.send("Runtime.evaluate", {
    expression: "JSON.stringify([innerWidth, innerHeight, devicePixelRatio])",
    returnByValue: true,
  });
  console.log("plugin inner after scale:", pstate2.result.value);

  // screencast
  let pf = 0, pfirst = null;
  pluginCdp.on("Page.screencastFrame", (p) => {
    pf++;
    if (!pfirst) pfirst = Buffer.from(p.data, "base64");
    pluginCdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
  });
  await pluginCdp.send("Page.enable");
  await pluginCdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 2000, maxHeight: 2000, everyNthFrame: 1 });
  await sleep(800);

  // Alt 直接派发到插件 target
  await pluginCdp.send("Input.dispatchKeyEvent", { type: "keyDown", key: "Alt", code: "AltLeft", windowsVirtualKeyCode: 18, nativeVirtualKeyCode: 18, modifiers: 1 });
  await sleep(1000);
  const quick = await pluginCdp.send("Runtime.evaluate", {
    expression: "JSON.stringify({badges: document.querySelectorAll('.quick-key-badge').length, layer: !!document.querySelector('.quick-key-layer'), focused: document.hasFocus()})",
    returnByValue: true,
  });
  console.log("quick after Alt to plugin:", quick.result.value);
  await pluginCdp.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Alt", code: "AltLeft", windowsVirtualKeyCode: 18, nativeVirtualKeyCode: 18 });
  await sleep(600);
  await pluginCdp.send("Page.stopScreencast");
  console.log("plugin frames:", pf, "size:", pfirst && jpegSize(pfirst));
  if (pfirst) fs.writeFileSync("out/probe/plugin-scaled.jpg", pfirst);

  // 主窗口 screencast
  const mainTarget = (await listTargets()).find((t) => t.url.includes("out/renderer/index.html"));
  const hostCdp = await Cdp.connect(mainTarget.webSocketDebuggerUrl);
  let hf = 0, hfirst = null;
  hostCdp.on("Page.screencastFrame", (p) => {
    hf++;
    if (!hfirst) hfirst = Buffer.from(p.data, "base64");
    hostCdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
  });
  await hostCdp.send("Page.enable");
  await hostCdp.send("Page.startScreencast", { format: "jpeg", quality: 85, maxWidth: 2000, maxHeight: 2000, everyNthFrame: 1 });
  await sleep(600);
  await hostCdp.send("Page.stopScreencast");
  console.log("host frames:", hf, "size:", hfirst && jpegSize(hfirst));
  if (hfirst) fs.writeFileSync("out/probe/host-scaled.jpg", hfirst);

  await app.close();
  process.exit(0);
}

main().catch((e) => {
  console.error("FATAL:", e?.stack || e);
  process.exit(1);
});
