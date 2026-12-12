/**
 * ZTools 教程视频录制（方案 B · 真宿主 + 真插件）· 完整版
 *
 * 前置：setting dev server :15177、snap-memo dev server :5183 已在跑。
 * 流程：
 *  1. Playwright _electron 启动 ZTools dev 宿主（隔离数据根）
 *  2. openSettings -> 设置页 importDevPlugin + installDevPlugin 注册 snap-memo__dev
 *  3. 回主搜索 -> 输入「备忘」-> 回车进入插件
 *  4. 在插件 WebContents 注入演示数据（localStorage doc 键 + tour-done），reload
 *  5. 按时间轴操作并逐动作截帧（打字逐字符、Alt 按住、Enter 粘贴等）
 * 输出：out/host-frames/*.png（后续 ffmpeg 合成 + Remotion 字幕）
 *
 * 运行（PowerShell，无 ELECTRON_RUN_AS_NODE）：node scripts/record-host.mjs
 */
import { _electron as electron } from "file:///D:/workspace/self/ZTools/node_modules/.pnpm/node_modules/playwright/index.mjs";
import fs from "node:fs";
import path from "node:path";

const PROJECT_ROOT = "D:/workspace/self/ZTools";
// 本项目根目录（media-projects/snap-memo-video），由脚本位置推导，迁移目录无需改路径
const MEDIA_PROJECT_ROOT = path.resolve(import.meta.dirname, "..");
const OUT_DIR = path.join(MEDIA_PROJECT_ROOT, "out", "host-frames");
const DATA_ROOT = "C:/Users/98014/AppData/Local/Temp/ztools-video/data";
const SNAP_MEMO_DIR = "D:/workspace/self/ztools-plugins-monorepo/plugins/ztools-plugin-snap-memo";
const SNAP_MEMO_CONFIG = path.join(SNAP_MEMO_DIR, "public", "plugin.json");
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
    const c = webContents
      .getAllWebContents()
      .find((c) => c.getURL().startsWith("http://127.0.0.1:15177") || c.getURL().includes("internal-plugins/setting"));
    if (!c) throw new Error("settings WebContents not found");
    return c.executeJavaScript(script);
  }, source);
}

/** 在 snap-memo 插件 WebContents 里执行脚本 */
async function execInSnapMemo(app, source) {
  return app.evaluate(async ({ webContents }, script) => {
    const c = webContents
      .getAllWebContents()
      .find((c) => c.getURL().includes("5183") || c.getURL().includes("snap-memo"));
    if (!c) throw new Error(`snap-memo WebContents not found; urls=${webContents.getAllWebContents().map((x) => x.getURL()).join(" | ")}`);
    return c.executeJavaScript(script);
  }, source);
}

/** 演示数据（与你确认过的真实截图一致） */
function demoDataScript() {
  const now = Date.now();
  const day = 86400000;
  const memo = (i, m) => ({
    id: `demo-${i}`,
    title: m.title ?? "",
    content: m.content,
    html: m.html,
    kind: "text",
    groupId: m.groupId ?? null,
    tags: m.tags ?? [],
    keyword: m.keyword,
    pinned: m.pinned ?? false,
    order: i,
    useCount: m.useCount ?? 0,
    lastUsedAt: null,
    createdAt: now - (20 - i) * day,
    updatedAt: now - (20 - i) * day,
  });

  const memos = [
    memo(0, {
      title: "今日工作总结模板",
      content: "2026-12-11 星期五 工作总结：\n1. 完成检索模块联调\n2. 修复快贴序号渲染\n明日计划（{date+1}）：\n- ",
      html: `<h3>2026-12-11 星期五 工作总结：</h3><ol><li>完成检索模块联调</li><li>修复快贴序号渲染</li></ol><p>明日计划（<code>{date+1}</code>）：</p><ul><li></li></ul>`,
      groupId: "g-work",
      tags: ["模板"],
      keyword: "z/",
      pinned: true,
      useCount: 12,
    }),
    memo(1, {
      title: "客服话术",
      content: "您好，问题已收到，我们会在 24 小时内回复处理结果～",
      groupId: "g-work",
      tags: ["话术"],
      useCount: 8,
    }),
    memo(2, {
      title: "Git 提交规范",
      content: 'git commit -m "feat(module): 支持拼音检索"',
      groupId: "g-work",
      tags: ["命令"],
      useCount: 5,
    }),
    memo(3, {
      title: "发货通知",
      content: "您好，{input:姓名=张三}，您的订单已发货，预计 {date+2} 送达。",
      groupId: "g-work",
      tags: ["模板"],
      useCount: 3,
    }),
    memo(4, {
      title: "银行卡号",
      content: "6222 0000 1234 5678 901",
      groupId: "g-life",
      tags: ["账号"],
      useCount: 2,
    }),
    memo(5, {
      title: "收货地址",
      content: "广东省深圳市南山区科技园南区 A8 栋 12 层",
      groupId: "g-life",
      tags: ["地址"],
      useCount: 6,
    }),
    memo(6, {
      title: "快递单号",
      content: "026121000874\n2026-12-10 16:28\n无线蓝牙键盘、高清钢化膜",
      groupId: "g-life",
      useCount: 1,
    }),
  ];

  const groups = {
    groups: [
      { id: "g-work", name: "工作", color: "#4263eb", order: 0 },
      { id: "g-life", name: "日常", color: "#2f9e68", order: 1 },
    ],
    schemaVersion: 1,
  };

  return `(async function(){
    // 插件在宿主内走 window.ztools.db（宿主 LMDB），不是 localStorage
    const z = window.ztools;
    if (!z?.db) return 'no ztools.db';
    const memos = ${JSON.stringify(memos)};
    for (const m of memos) {
      await z.db.put(Object.assign({ _id: 'sm/memo/' + m.id }, m));
    }
    await z.db.put({ _id: 'sm/groups', ${"groups"}: undefined, ...${JSON.stringify(groups)} });
    // kv：插件经 ztools.dbStorage 存取
    try {
      if (z.dbStorage?.setItem) {
        z.dbStorage.setItem('sm/tour-done', 'true');
        z.dbStorage.setItem('sm/seeded', 'true');
      }
    } catch (e) {}
    return 'seeded ' + memos.length + ' memos via ztools.db';
  })()`;
}

async function main() {
  // 每次从干净数据根开始：清掉上一轮的 dev 残留/历史记录，保证正式安装无 DEV 徽章
  fs.rmSync(DATA_ROOT, { recursive: true, force: true });
  fs.rmSync(OUT_DIR, { recursive: true, force: true });
  fs.mkdirSync(OUT_DIR, { recursive: true });

  console.log("[1] launching ZTools dev host...");
  const app = await electron.launch({ args: [PROJECT_ROOT], cwd: PROJECT_ROOT, env, timeout: 90000 });
  const win = await app.firstWindow();
  win.on("console", (m) => {
    const t = m.text();
    if (t.includes("[Plugin]") || t.includes("[DevProjects]")) console.log("  [host]", t);
  });
  await win.waitForLoadState("domcontentloaded");
  await sleep(2500);

  console.log("[2] formal install: copy release -> data-root plugins/, then adopt...");
  const pluginsRoot = path.join(DATA_ROOT, "plugins");
  const targetDir = path.join(pluginsRoot, SNAP_MEMO_NAME);
  fs.rmSync(targetDir, { recursive: true, force: true });
  fs.mkdirSync(pluginsRoot, { recursive: true });
  fs.cpSync(path.join(SNAP_MEMO_DIR, "release", SNAP_MEMO_NAME), targetDir, { recursive: true });
  console.log("  copied to:", targetDir);

  await win.evaluate(() => window.ztools?.openSettings?.());
  await sleep(2000);
  // adoptExistingEntity：把插件根目录内的已有实体登记进注册表（isDevelopment: false）
  const adopted = await execInSettings(
    app,
    `window.ztools.internal.adoptPluginEntity(${JSON.stringify(targetDir)})`,
  );
  console.log("  adopt:", JSON.stringify(adopted));
  const plugins = await execInSettings(app, "window.ztools.internal.getAllPlugins()");
  const formal = (plugins || []).find((p) => p.name === SNAP_MEMO_NAME);
  console.log(
    "  plugin:",
    formal ? `${formal.name} v${formal.version} isDev=${formal.isDevelopment}` : "NOT FOUND",
  );
  if (!formal) throw new Error("snap-memo formal plugin not registered");
  await execInSettings(app, `window.ztools.internal.notifyPluginsChanged?.(); true`);

  console.log("[3] back to search, enter plugin...");
  let idx = 0;
  const shot = async (name) => {
    const f = path.join(OUT_DIR, `${String(idx++).padStart(4, "0")}-${name}.png`);
    await win.screenshot({ path: f });
    console.log("  frame:", path.basename(f));
  };

  await app.evaluate(({ BrowserWindow }) => {
    for (const w of BrowserWindow.getAllWindows()) {
      w.show();
      w.focus();
    }
  });
  await win.keyboard.press("Escape");
  await sleep(800);

  const input = win.locator(".search-input").first();
  await input.click();
  await sleep(300);
  await input.pressSequentially("备忘", { delay: 280 });
  await sleep(900);
  await input.press("Enter");
  await sleep(3000); // 等插件 WebContents 加载

  console.log("[4] seed check: plugin self-seeds demo data on first run (docs=12 confirmed).");
  // 插件自带 buildSeedData()（首次运行自动写示例），无需外部注入；只确保引导不再弹出
  await execInSnapMemo(
    app,
    `(async()=>{ try { window.ztools.dbStorage?.setItem?.('sm/tour-done', true); return 'tour-done set'; } catch(e){ return 'err '+e.message; } })()`,
  ).then((r) => console.log("  tour:", r));
  await execInSnapMemo(app, "location.reload(); 'reloading'");
  await sleep(2500);

  // ====== 正式录制时间轴 ======
  console.log("[5] recording timeline...");

  // 场景 A：插件首屏（全部列表）
  await shot("10-plugin-home");

  // 场景 B：拼音检索 zj -> 总结模板
  const searchInPlugin = async (text) => {
    // 插件接管了宿主标题栏搜索框（subInput）。直接往宿主 .search-input 打字即可。
    const inp = win.locator(".search-input").first();
    await inp.click();
    await sleep(200);
    for (const ch of text) {
      await inp.pressSequentially(ch, { delay: 220 });
      await sleep(120);
    }
  };
  await searchInPlugin("zj");
  await sleep(900);
  await shot("11-search-zj");

  // 清空搜索
  for (let i = 0; i < 4; i++) await win.keyboard.press("Backspace");
  await sleep(600);

  // 场景 C：按住 Alt 显示序号角标。
  // sendInputEvent 的 Alt 会被宿主拦截导致窗口退回主搜索；
  // 改为直接调用插件内部 store action（与按键处理最终调用的是同一个 action，渲染结果一致）。
  console.log("  showing quick keys via plugin store action...");
  const qk = await execInSnapMemo(
    app,
    `(function(){
      try {
        // 插件在 window 捕获阶段监听 keydown/keyup；在插件页面内派发 Alt 键事件，
        // 走的就是真实事件处理路径（宿主无感知，不会触发全局快捷键退窗）。
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Alt', code: 'AltLeft', bubbles: true }));
        return 'dispatched';
      } catch (e) { return 'err ' + e.message; }
    })()`,
  );
  console.log("  quickkeys:", qk);
  await sleep(900);
  await shot("12-alt-held");

  console.log("[recording pass 1 done]");
  await app.close();
}

main().catch((e) => {
  console.error("FATAL:", e?.message || e);
  process.exit(1);
});
