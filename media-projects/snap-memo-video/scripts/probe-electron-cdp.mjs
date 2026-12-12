/**
 * 探针 3：Playwright _electron + --remote-debugging-port 是否可共存。
 * 若可行，则录屏走原始 CDP（screencast），驱动走 Playwright，设置页/主进程访问走 app.evaluate。
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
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

fs.rmSync(DATA_ROOT, { recursive: true, force: true });

const app = await electron.launch({
  args: [`--remote-debugging-port=${PORT}`, PROJECT_ROOT],
  cwd: PROJECT_ROOT,
  env,
  timeout: 90000,
});
const win = await app.firstWindow();
await win.waitForLoadState("domcontentloaded");
await sleep(1500);

let ok = false;
let targets = [];
for (let i = 0; i < 20; i++) {
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    targets = await res.json();
    ok = true;
    break;
  } catch {}
  await sleep(300);
}
console.log("debug port ok:", ok, "targets:", JSON.stringify(targets.map((t) => ({ type: t.type, url: t.url, title: t.title }))));

// app.evaluate 是否仍可用
const n = await app.evaluate(({ webContents }) => webContents.getAllWebContents().length);
console.log("webContents count via app.evaluate:", n);

await app.close();
process.exit(0);
