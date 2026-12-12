/**
 * 诊断：进入插件后检查插件页面 DOM / 控制台错误 / store 状态
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
const SNAP_MEMO_DIR = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
const SNAP_MEMO_NAME = "snap-memo";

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
  ZTOOLS_SETTING_DEV_SERVER_URL: "http://127.0.0.1:15177",
});

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function execInSettings(app, source) {
  return app.evaluate(async ({ webContents }, script) => {
    const c = webContents.getAllWebContents().find((c) => c.getURL().startsWith("http://127.0.0.1:15177"));
    if (!c) throw new Error("settings wc not found");
    return c.executeJavaScript(script);
  }, source);
}

async function execInSnapMemo(app, source) {
  return app.evaluate(async ({ webContents }, script) => {
    const all = webContents.getAllWebContents();
    const c = all.find((c) => c.getURL().includes("snap-memo") || c.getURL().includes("5183"));
    if (!c) throw new Error("snap wc not found; urls: " + all.map((x) => x.getURL()).join(" | "));
    return c.executeJavaScript(script);
  }, source);
}

async function main() {
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });

  const app = await electron.launch({ args: [PROJECT_ROOT], cwd: PROJECT_ROOT, env, timeout: 90000 });
  const win = await app.firstWindow();
  const logs = [];
  win.on("console", (m) => logs.push("[main] " + m.text()));
  await win.waitForLoadState("domcontentloaded");
  await sleep(2500);

  // 正式安装
  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, SNAP_MEMO_NAME);
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", SNAP_MEMO_NAME), targetDir, { recursive: true });

  await win.evaluate(() => window.ztools?.openSettings?.());
  await sleep(2000);
  await execInSettings(app, `window.ztools.internal.adoptPluginEntity(${JSON.stringify(targetDir)})`);
  await sleep(500);

  // 回搜索，进插件（openSettings 是幂等显示；主窗口视图此时是设置插件，
  // 需要先按宿主快捷键路径回搜索：直接调 notifyBackToSearch 的渲染层等价物）
  await sleep(500);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) { w.show(); w.focus(); }
  });
  await sleep(300);
  // 通过渲染层返回搜索视图（Esc 的渲染层等价动作是 backToSearch / escape）
  await win.evaluate(() => {
    const z = window.ztools;
    for (const fn of ["backToSearch", "escape", "backHome", "exitPlugin"]) {
      if (typeof z?.[fn] === "function") { z[fn](); return fn; }
    }
    return "none";
  });
  await sleep(700);
  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) { w.show(); w.focus(); }
  });
  await sleep(300);
  const input = win.locator(".search-input").first();
  await input.click({ timeout: 8000 });
  await input.pressSequentially("备忘", { delay: 200 });
  await sleep(700);
  await input.press("Enter");
  await sleep(3500);

  // 收集所有 webContents
  const urls = await app.evaluate(({ webContents }) => webContents.getAllWebContents().map((c) => c.getURL()));
  console.log("webContents:", JSON.stringify(urls, null, 2));

  // 检查插件页面状态
  try {
    const diag = await execInSnapMemo(
      app,
      `(function(){
        const r = {
          url: location.href,
          readyState: document.readyState,
          appHtmlLen: (document.querySelector('#app')?.innerHTML || '').length,
          bodyChildren: document.body.children.length,
          listEl: !!document.querySelector('.sm-list, [class*=list]'),
          firstCard: (document.querySelector('[class*=card], [class*=item], [class*=memo]')?.textContent || '').slice(0, 60),
        };
        return JSON.stringify(r);
      })()`,
    );
    console.log("plugin diag:", diag);
  } catch (e) {
    console.log("plugin diag FAIL:", e.message);
  }

  // 主进程日志里的插件相关行
  console.log("--- host console (plugin lines) ---");
  for (const l of logs) if (/Plugin|snap|error|Error/i.test(l)) console.log(" ", l.slice(0, 160));

  await app.close();
}

main().catch((e) => {
  console.error("FATAL:", e?.message || e);
  process.exit(1);
});
