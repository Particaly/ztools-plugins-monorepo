/**
 * 探针 4：验证插件 WebContentsView 的 CDP target 与 Page.startScreencast 录屏；
 * 并验证真实 Alt 按键（宿主转发）能触发插件序号快贴且不会退出插件。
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

/** 极简 CDP 客户端（基于 Node 全局 WebSocket） */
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
  close() {
    this.ws.close();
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
    if (marker >= 0xc0 && marker <= 0xc3) {
      return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
    }
    const len = buf.readUInt16BE(i + 2);
    i += 2 + len;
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

  // 安装
  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, "snap-memo");
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", "snap-memo"), targetDir, { recursive: true });

  await win.evaluate(() => window.ztools?.openSettings?.());
  await sleep(2500);
  const adopted = await app.evaluate(async ({ webContents }, dir) => {
    const c = webContents.getAllWebContents().find((w) => (w.getURL().includes("internal-plugins/setting") || w.getURL().includes("5177")));
    if (!c) return "no settings wc: " + webContents.getAllWebContents().map((w) => w.getURL()).join("|");
    return c.executeJavaScript(`window.ztools.internal.adoptPluginEntity(${JSON.stringify(dir)})`);
  }, targetDir);
  console.log("adopt:", JSON.stringify(adopted));
  await app.evaluate(async ({ webContents }) => {
    const c = webContents.getAllWebContents().find((w) => (w.getURL().includes("internal-plugins/setting") || w.getURL().includes("5177")));
    return c.executeJavaScript("window.ztools.internal.notifyPluginsChanged?.(); true");
  });

  await win.keyboard.press("Escape");
  await sleep(1000);
  const input = win.locator(".search-input").first();
  await input.click();
  await input.pressSequentially("备忘", { delay: 150 });
  await sleep(800);
  await input.press("Enter");
  await sleep(3500);

  const targets = await listTargets();
  console.log("targets:", JSON.stringify(targets.map((t) => ({ type: t.type, url: t.url, title: t.title })), null, 2));

  const pluginTarget = targets.find((t) => t.type === "page" && t.url.includes("snap-memo"));
  const mainTarget = targets.find((t) => t.type === "page" && t.url.includes("out/renderer/index.html"));
  if (!pluginTarget) throw new Error("plugin target not found");

  // 插件页状态
  const pluginInfo = await app.evaluate(async ({ webContents }) => {
    const c = webContents.getAllWebContents().find((w) => w.getURL().includes("snap-memo"));
    if (!c) return { err: "no wc" };
    return c.executeJavaScript(`JSON.stringify({ rows: document.querySelectorAll('.row').length, appLen: document.querySelector('#app')?.innerHTML.length, text: document.body.innerText.slice(0,100) })`);
  });
  console.log("plugin info:", pluginInfo);

  // 录屏：插件视图 2x
  const pluginCdp = await Cdp.connect(pluginTarget.webSocketDebuggerUrl);
  let pluginFrames = 0;
  let pluginFirst = null;
  pluginCdp.on("Page.screencastFrame", (p) => {
    pluginFrames++;
    if (!pluginFirst) pluginFirst = Buffer.from(p.data, "base64");
    pluginCdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
  });
  await pluginCdp.send("Page.enable");
  await pluginCdp.send("Emulation.setDeviceMetricsOverride", {
    width: 800, height: 580, deviceScaleFactor: 2, mobile: false,
  });
  await pluginCdp.send("Page.startScreencast", {
    format: "jpeg", quality: 80, maxWidth: 1600, maxHeight: 1200, everyNthFrame: 1,
  });
  await sleep(1500);

  // 真实 Alt（宿主转发）
  await win.keyboard.down("Alt");
  await sleep(1200);
  const quick = await app.evaluate(async ({ webContents }) => {
    const c = webContents.getAllWebContents().find((w) => w.getURL().includes("snap-memo"));
    return c.executeJavaScript(`JSON.stringify({ badges: document.querySelectorAll('.quick-key-badge').length, layer: !!document.querySelector('.quick-key-layer') })`);
  });
  console.log("quick keys while Alt held:", quick);
  await sleep(800);
  await win.keyboard.up("Alt");
  await sleep(800);

  await pluginCdp.send("Page.stopScreencast");
  const hostCdp = await Cdp.connect(mainTarget.webSocketDebuggerUrl);
  let hostFrames = 0;
  let hostFirst = null;
  hostCdp.on("Page.screencastFrame", (p) => {
    hostFrames++;
    if (!hostFirst) hostFirst = Buffer.from(p.data, "base64");
    hostCdp.send("Page.screencastFrameAck", { sessionId: p.sessionId }).catch(() => {});
  });
  await hostCdp.send("Page.enable");
  await hostCdp.send("Emulation.setDeviceMetricsOverride", {
    width: 800, height: 638, deviceScaleFactor: 2, mobile: false,
  });
  await hostCdp.send("Page.startScreencast", {
    format: "jpeg", quality: 80, maxWidth: 1600, maxHeight: 1400, everyNthFrame: 1,
  });
  await sleep(1200);
  await hostCdp.send("Page.stopScreencast");

  console.log("plugin frames:", pluginFrames, "size:", pluginFirst && jpegSize(pluginFirst));
  console.log("host frames:", hostFrames, "size:", hostFirst && jpegSize(hostFirst));
  if (pluginFirst) fs.writeFileSync("out/probe/plugin.jpg", pluginFirst);
  if (hostFirst) fs.writeFileSync("out/probe/host.jpg", hostFirst);

  await app.close();
  process.exit(0);
}

main().catch((e) => {
  console.error("FATAL:", e?.stack || e);
  process.exit(1);
});
