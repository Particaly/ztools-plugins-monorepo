/**
 * 探针：以 --remote-debugging-port 启动 ZTools，列出所有 CDP target。
 * 目的：确认主窗口与插件 WebContentsView 是否都以 page target 暴露，供录屏脚本 attach。
 */
import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";

const ELECTRON = "D:/workspace/self/ZTools/node_modules/electron/dist/electron.exe";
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

const child = spawn(ELECTRON, [`--remote-debugging-port=${PORT}`, PROJECT_ROOT], {
  cwd: PROJECT_ROOT,
  env,
  stdio: ["ignore", "pipe", "pipe"],
});
child.stdout.on("data", (d) => process.stdout.write("[electron] " + d));
child.stderr.on("data", (d) => process.stderr.write("[electron:err] " + d));

let targets = [];
for (let i = 0; i < 60; i++) {
  await sleep(500);
  try {
    const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
    targets = await res.json();
    if (targets.length) break;
  } catch {}
}
console.log("targets:", JSON.stringify(targets.map((t) => ({ type: t.type, title: t.title, url: t.url, id: t.id })), null, 2));
console.log("child pid:", child.pid);
child.kill();
await sleep(800);
process.exit(0);
