/**
 * 探针 2：启动宿主 -> 安装 snap-memo -> 进入插件 -> 列出 target 并检查插件视图渲染。
 * 同时验证：Playwright connectOverCDP 驱动是否可用、插件 WebContentsView 是否作为 page target 暴露。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { chromium } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";

const ELECTRON = "D:/workspace/self/ZTools/node_modules/electron/dist/electron.exe";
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

async function listTargets() {
  const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
  const targets = await res.json();
  return targets.map((t) => ({ type: t.type, title: t.title, url: t.url, id: t.id }));
}

async function main() {
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
  const child = spawn(ELECTRON, [`--remote-debugging-port=${PORT}`, PROJECT_ROOT], {
    cwd: PROJECT_ROOT,
    env,
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", () => {});
  child.stderr.on("data", (d) => {
    const s = String(d);
    if (/error|Error|failed|Failed/.test(s)) process.stderr.write("[electron:err] " + s.slice(0, 300));
  });

  // 等 CDP 端口
  for (let i = 0; i < 60; i++) {
    await sleep(400);
    try {
      await listTargets();
      break;
    } catch {}
  }

  const browser = await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`);
  const ctx = browser.contexts()[0];
  const page = ctx.pages().find((p) => p.url().includes("out/renderer/index.html")) || ctx.pages()[0];
  console.log("main page:", page.url());
  await page.waitForLoadState("domcontentloaded");
  await sleep(2000);

  // 正式安装
  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, "snap-memo");
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", "snap-memo"), targetDir, { recursive: true });

  await page.evaluate(() => window.ztools?.openSettings?.());
  for (let i = 0; i < 10; i++) {
    await sleep(1000);
    const ts = await listTargets();
    console.log(`t+${i + 1}s targets:`, JSON.stringify(ts.map((t) => `${t.type}|${t.url}|${t.title}`)));
  }
  console.log("targets after settings:", JSON.stringify(await listTargets(), null, 2));

  let settingsPage = ctx.pages().find((p) => p.url().includes("internal-plugins/setting") || p.url().includes("setting"));
  if (!settingsPage) {
    // 设置页是 WebContentsView：用 raw CDP 在空 URL target 里找 window.ztools.internal
    const targets = await listTargets();
    const blank = targets.find((t) => t.type === "page" && !t.url);
    if (blank) {
      const cdp = await ctx.newCDPSession(ctx.pages()[0]);
      const { sessionId } = await cdp.send("Target.attachToTarget", { targetId: blank.id, flatten: true });
      const probe = await cdp.send("Runtime.evaluate", {
        expression: "typeof window.ztools?.internal?.adoptPluginEntity",
        returnByValue: true,
      });
      console.log("blank target probe:", JSON.stringify(probe.result), "session", sessionId);
    }
  }
  if (!settingsPage) throw new Error("settings page not found");
  const adopted = await settingsPage.evaluate(
    (dir) => window.ztools.internal.adoptPluginEntity(dir),
    targetDir,
  );
  console.log("adopt:", JSON.stringify(adopted));
  const plugins = await settingsPage.evaluate(() => window.ztools.internal.getAllPlugins());
  const formal = (plugins || []).find((p) => p.name === "snap-memo");
  console.log("plugin:", formal ? `${formal.name} v${formal.version} dev=${formal.isDevelopment}` : "NOT FOUND");
  await settingsPage.evaluate(() => window.ztools.internal.notifyPluginsChanged?.());

  await page.keyboard.press("Escape");
  await sleep(1200);
  const input = page.locator(".search-input").first();
  await input.click();
  await sleep(300);
  await input.pressSequentially("备忘", { delay: 150 });
  await sleep(800);
  await input.press("Enter");
  await sleep(3500);

  console.log("targets after plugin:", JSON.stringify(await listTargets(), null, 2));

  // 插件 DOM 检查 + capturePage 存图
  const diag = await page.evaluate(async () => {
    const { webContents } = window.ztools.internal ?? {};
    return null;
  }).catch(() => null);

  const pluginPage = ctx.pages().find((p) => p.url().includes("snap-memo") || p.url().includes("localhost:5183"));
  console.log("playwright sees plugin page:", !!pluginPage, pluginPage?.url());
  if (pluginPage) {
    const info = await pluginPage.evaluate(() => ({
      url: location.href,
      rows: document.querySelectorAll(".row").length,
      appLen: document.querySelector("#app")?.innerHTML.length ?? 0,
      text: (document.body.innerText || "").slice(0, 120),
    }));
    console.log("plugin DOM:", JSON.stringify(info));
    await pluginPage.screenshot({ path: "out/probe-plugin-page.png" });
  }

  await page.screenshot({ path: "out/probe-host-page.png" });
  await browser.close();
  child.kill();
  await sleep(500);
  process.exit(0);
}

main().catch(async (e) => {
  console.error("FATAL:", e?.stack || e);
  process.exit(1);
});
