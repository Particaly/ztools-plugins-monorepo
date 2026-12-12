import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import React from "react";
import { FONT_UI } from "../tokens";

/** 通用淡入淡出容器 */
export const Fade: React.FC<{
  children: React.ReactNode;
  inFrames?: number;
  outFrames?: number;
  outStart?: number; // 绝对帧；不传则不淡出
  style?: React.CSSProperties;
}> = ({ children, inFrames = 12, outFrames = 12, outStart, style }) => {
  const frame = useCurrentFrame();
  const opacity = interpolate(
    frame,
    [0, inFrames, ...(outStart !== undefined ? [outStart, outStart + outFrames] : [])],
    [0, 1, ...(outStart !== undefined ? [1, 0] : [])],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return <div style={{ opacity, ...style }}>{children}</div>;
};

/** 弹性上浮进入 */
export const Rise: React.FC<{
  children: React.ReactNode;
  delay?: number;
  distance?: number;
  style?: React.CSSProperties;
}> = ({ children, delay = 0, distance = 30, style }) => {
  const frame = useCurrentFrame() - delay;
  const { fps } = useVideoConfig();
  const progress = spring({ frame: Math.max(0, frame), fps, config: { damping: 200, mass: 0.8 } });
  return (
    <div
      style={{
        opacity: progress,
        transform: `translateY(${(1 - progress) * distance}px)`,
        ...style,
      }}
    >
      {children}
    </div>
  );
};

/** 键帽（快捷键提示） */
export const Keycap: React.FC<{
  children: React.ReactNode;
  size?: number;
  dark?: boolean;
  active?: boolean;
  style?: React.CSSProperties;
}> = ({ children, size = 20, dark = true, active = false, style }) => {
  const bg = active ? "#4b5563" : dark ? "#3a3f4a" : "#e8eaee";
  const fg = dark ? "#e8eaf0" : "#1f2430";
  const border = dark ? "#565d6b" : "#b9bec8";
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        minWidth: size * 1.7,
        height: size * 1.3,
        padding: `0 ${size * 0.4}px`,
        borderRadius: size * 0.25,
        background: bg,
        color: fg,
        border: `1px solid ${border}`,
        borderBottomWidth: Math.max(2, size * 0.14),
        fontFamily: FONT_UI,
        fontSize: size,
        fontWeight: 600,
        lineHeight: 1,
        boxShadow: active ? "none" : undefined,
        transform: active ? "translateY(1px)" : undefined,
        ...style,
      }}
    >
      {children}
    </span>
  );
};

/** 打字机文字进度 hook：返回当前应显示的子串与光标闪烁 */
export const useTypewriter = (
  text: string,
  startFrame: number,
  charsPerFrame = 0.35,
): { visible: string; done: boolean } => {
  const frame = useCurrentFrame();
  const count = Math.floor(Math.max(0, frame - startFrame) * charsPerFrame);
  const visible = text.slice(0, Math.min(text.length, count));
  return { visible, done: count >= text.length };
};

/** 搜索命中高亮（ZTools 橙 / snap-memo 黄按主题传入） */
export const Marked: React.FC<{ text: string; hlColor: string; textColor: string }> = ({
  text,
  hlColor,
  textColor,
}) => <span style={{ background: hlColor, color: textColor, borderRadius: 3 }}>{text}</span>;
