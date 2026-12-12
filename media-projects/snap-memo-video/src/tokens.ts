/**
 * 从 ZTools 与 snap-memo 源码提取的视觉 token，用于像素级复刻宿主外观。
 * 来源：
 *  - ZTools src/main/common/constants.ts        -> WINDOW_WIDTH 800 / WINDOW_DEFAULT_HEIGHT 600
 *  - ZTools src/shared/mainWindowLayout.ts      -> 顶栏 58px
 *  - ZTools src/renderer/src/style.css          -> 暗色 --bg-color #303133 等变量、8px 圆角
 *  - ZTools SearchBox.vue                       -> 输入框字号 25px / 高 48px、插件胶囊标签
 *  - ZTools MainPushList.vue                    -> 列表行 padding 5px 12px、图标 20px、13px 标题
 *  - ZTools DetachedTitlebar.vue                -> 独立窗口标题栏 52px / 插件名 13px
 *  - snap-memo src/styles/theme.css             -> 暗色插件面板配色、圆角 6/10/14
 */

// ---------- 画布 ----------
export const VIDEO = {
  width: 1920,
  height: 1080,
  fps: 30,
} as const;

// ---------- ZTools 宿主窗口 ----------
export const HOST = {
  width: 800,
  defaultHeight: 600, // 主窗口初始高度
  resultsHeight: 541, // SearchResults scrollable-content max-height
  headerHeight: 58, // STANDARD_MAIN_WINDOW_HEADER_HEIGHT
  radius: 8, // Windows 11 圆角
  shadow: "0 24px 80px rgba(0,0,0,0.55)",
  dark: {
    bg: "#303133",
    text: "#f3f4f6",
    textSecondary: "#bfc0c3",
    divider: "rgba(255,255,255,0.1)",
    hoverBg: "#374151",
    primary: "#34d399", // 默认 theme-green（暗色）
    highlight: "#fb923c", // 搜索命中高亮橙
    placeholder: "#7a7a7a",
    pluginTagBg: "rgba(255,255,255,0.08)", // 暗色下的胶囊底（亮色 0.06 同理微调）
  },
} as const;

// ---------- snap-memo 插件面板（浅色主题，按真实截图取样） ----------
export const SM = {
  accent: "#6c5ce7",
  accentSoft: "rgba(108,92,231,0.08)",
  accentFill: "#5b4bc4",
  bg: "#ffffff",
  surface: "#ffffff",
  surface2: "#f5f6f8",
  border: "#e8e8ee",
  borderStrong: "#d8d9e0",
  text: "#26262b",
  text2: "#5f6368",
  text3: "#9aa0a6",
  hover: "#f2f3f7",
  selectBg: "#f1effc",
  selectBorder: "#c5bdf2",
  highlight: "rgba(255,219,90,0.55)",
  highlightText: "#8a6d00",
  quickBadge: "#7b68ee",
  success: "#2f9e68",
  danger: "#d64541",
  radiusS: 6,
  radiusM: 10,
  radiusL: 14,
  radiusXs: 4,
} as const;

// ---------- 字体 ----------
export const FONT_UI =
  '"Alibaba PuHuiTi 3.0", "PingFang SC", "Microsoft YaHei", "Segoe UI", sans-serif';
export const FONT_MONO =
  '"Maple Mono", "Cascadia Code", Consolas, "Courier New", monospace';

// ---------- 演示用背景桌面 ----------
export const DESKTOP = {
  // 深蓝紫渐变，接近 Windows 11 默认壁纸氛围，低亮度保证前景窗口突出
  gradient: "linear-gradient(135deg, #0b1220 0%, #101a30 45%, #16213e 100%)",
} as const;

// ---------- 场景时间轴（帧，30fps） ----------
export const FPS = VIDEO.fps;
export const sec = (s: number) => Math.round(s * FPS);

export interface SceneMeta {
  name: string;
  durationInFrames: number;
}

export const SCENES = {
  intro: sec(5),
  host: sec(9),
  search: sec(9),
  paste: sec(8),
  quickpaste: sec(8),
  placeholder: sec(9),
  outro: sec(6),
} satisfies Record<string, SceneMeta["durationInFrames"]>;

export const TOTAL_FRAMES = Object.values(SCENES).reduce((a, b) => a + b, 0);
