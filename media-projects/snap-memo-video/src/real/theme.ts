/**
 * 真机录制版的视觉常量：1920x1080 画布、右侧 1080 宽的宿主窗口、左侧章节栏。
 * 窗口内容来自 CDP 录制的 1200x957 视频，按 0.9 缩放到 1080x861。
 */

export const R = {
  width: 1920,
  height: 1080,
  fps: 30,
  accent: "#34d399",
  accentDeep: "#2f9e68",
  accentSoft: "rgba(52,211,153,0.14)",
  text: "#e8edf5",
  text2: "#a9b6c8",
  text3: "#6b7a8f",
  bg: "linear-gradient(135deg, #060a11 0%, #0b1422 48%, #071519 100%)",
  font: '"Microsoft YaHei", "PingFang SC", "Segoe UI", sans-serif',
  mono: '"Cascadia Code", "JetBrains Mono", Consolas, monospace',
  window: {
    x: 430,
    y: 96,
    width: 1080,
    height: 860,
    scale: 1080 / 1200,
  },
  panel: { x: 84, width: 300 },
  captionY: 1032,
} as const;
