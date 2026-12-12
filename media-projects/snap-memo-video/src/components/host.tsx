import React from "react";
import { Img, interpolate, staticFile, useCurrentFrame } from "remotion";
import { DESKTOP, FONT_UI, HOST, SM } from "../tokens";
import { Keycap } from "./primitives";

/** Windows 风格桌面壁纸 + 任务栏 */
export const Desktop: React.FC<{ children?: React.ReactNode; dim?: number }> = ({
  children,
  dim = 0,
}) => {
  const frame = useCurrentFrame();
  const now = new Date("2026-12-11T14:30:00");
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        background: DESKTOP.gradient,
        position: "relative",
        overflow: "hidden",
      }}
    >
      {/* 壁纸装饰光斑 */}
      <div
        style={{
          position: "absolute",
          width: 900,
          height: 900,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(79,110,247,0.18) 0%, transparent 65%)",
          top: -300,
          right: -200,
        }}
      />
      <div
        style={{
          position: "absolute",
          width: 700,
          height: 700,
          borderRadius: "50%",
          background: "radial-gradient(circle, rgba(52,211,153,0.10) 0%, transparent 65%)",
          bottom: -250,
          left: -150,
        }}
      />
      {children}
      {/* 压暗遮罩，突出前景窗口 */}
      <div
        style={{
          position: "absolute",
          inset: 0,
          background: "#000",
          opacity: dim,
          pointerEvents: "none",
        }}
      />
      {/* 任务栏 */}
      <div
        style={{
          position: "absolute",
          bottom: 0,
          left: 0,
          right: 0,
          height: 48,
          background: "rgba(20,24,32,0.72)",
          backdropFilter: "blur(12px)",
          borderTop: "1px solid rgba(255,255,255,0.06)",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          gap: 14,
          opacity: 1 - dim,
        }}
      >
        {["#", "◌", "📁", "🌐"].map((c, i) => (
          <div
            key={i}
            style={{
              width: 36,
              height: 36,
              borderRadius: 8,
              background: i === 1 ? "rgba(255,255,255,0.12)" : "transparent",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 17,
              color: "#cfd4dc",
            }}
          >
            {c}
          </div>
        ))}
        <div
          style={{
            position: "absolute",
            right: 18,
            color: "#cfd4dc",
            fontFamily: FONT_UI,
            fontSize: 13,
            textAlign: "right",
            lineHeight: 1.3,
          }}
        >
          14:30
          <div style={{ fontSize: 11, color: "#8a92a2" }}>2026/12/11</div>
        </div>
      </div>
    </div>
  );
};

/** 窗口外壳：阴影 + 圆角 + 可选边框 */
export const WindowChrome: React.FC<{
  width: number;
  height: number;
  children: React.ReactNode;
  style?: React.CSSProperties;
  shadow?: string;
}> = ({ width, height, children, style, shadow = HOST.shadow }) => (
  <div
    style={{
      width,
      height,
      borderRadius: HOST.radius,
      overflow: "hidden",
      boxShadow: shadow,
      border: "1px solid rgba(255,255,255,0.08)",
      background: HOST.dark.bg,
      ...style,
    }}
  >
    {children}
  </div>
);

/** ZTools 主窗口顶栏（58px）：搜索输入 或 插件胶囊标签 */
export const HostHeader: React.FC<{
  mode: "input" | "plugin";
  typedText?: string;
  placeholder?: string;
  pluginName?: string;
  pluginCmd?: string;
  caretOn?: boolean;
}> = ({ mode, typedText = "", placeholder = "", pluginName, pluginCmd, caretOn = false }) => (
  <div
    style={{
      height: HOST.headerHeight,
      padding: "5px 12px",
      display: "flex",
      alignItems: "center",
      gap: 8,
      borderBottom: `1px solid ${HOST.dark.divider}`,
    }}
  >
    {mode === "input" ? (
      <>
        <div style={{ position: "relative", flex: 1, display: "flex", alignItems: "center" }}>
          {!typedText && (
            <span
              style={{
                position: "absolute",
                left: 15,
                color: HOST.dark.placeholder,
                fontSize: 25,
                fontWeight: 300,
                lineHeight: 1.3,
                fontFamily: FONT_UI,
              }}
            >
              {placeholder}
            </span>
          )}
          <span
            style={{
              height: 48,
              lineHeight: "48px",
              fontSize: 25,
              color: HOST.dark.text,
              fontFamily: FONT_UI,
              paddingLeft: 15,
              whiteSpace: "pre",
            }}
          >
            {typedText}
          </span>
          {caretOn && <Caret size={25} lineHeight={48} />}
        </div>
        <HostActions />
      </>
    ) : (
      <>
        <div
          style={{
            display: "inline-flex",
            alignItems: "center",
            borderRadius: 20,
            background: HOST.dark.pluginTagBg,
            height: 40,
            overflow: "hidden",
            flexShrink: 0,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 5, padding: "6px 7px" }}>
            <Img
              src={staticFile("logo.png")}
              style={{ width: 20, height: 20, borderRadius: 5, objectFit: "contain" }}
            />
            <span
              style={{
                fontSize: 16,
                color: HOST.dark.text,
                fontWeight: 600,
                fontFamily: FONT_UI,
                whiteSpace: "nowrap",
              }}
            >
              {pluginName}
            </span>
          </div>
          {pluginCmd && (
            <span
              style={{
                fontSize: 14,
                color: HOST.dark.textSecondary,
                fontWeight: 600,
                padding: "0 12px 0 4px",
                borderLeft: `1px solid ${HOST.dark.divider}`,
                lineHeight: "28px",
                whiteSpace: "nowrap",
              }}
            >
              {pluginCmd}
            </span>
          )}
        </div>
        <div style={{ flex: 1 }} />
        <HostActions />
      </>
    )}
  </div>
);

const Caret: React.FC<{ size: number; lineHeight: number }> = ({ size, lineHeight }) => {
  const frame = useCurrentFrame();
  const on = Math.floor(frame / 8) % 2 === 0;
  return (
    <span
      style={{
        width: 2,
        height: size * 1.05,
        marginLeft: 2,
        background: HOST.dark.primary,
        opacity: on ? 1 : 0,
        borderRadius: 1,
        display: "inline-block",
        verticalAlign: "middle",
      }}
    />
  );
};

/** 顶栏右侧操作区（简化：设置齿轮 + 头像圆点） */
const HostActions: React.FC = () => (
  <div style={{ display: "flex", alignItems: "center", gap: 10, flexShrink: 0 }}>
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke={HOST.dark.textSecondary} strokeWidth="2">
      <circle cx="12" cy="12" r="3" />
      <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />
    </svg>
    <div
      style={{
        width: 26,
        height: 26,
        borderRadius: "50%",
        background: "linear-gradient(135deg,#667eea,#764ba2)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        color: "#fff",
        fontSize: 12,
        fontWeight: 700,
        fontFamily: FONT_UI,
      }}
    >
      Z
    </div>
  </div>
);

/** 呼出快捷键提示浮层 */
export const HotkeyHint: React.FC<{ keys: string[]; label: string; x: number; y: number }> = ({
  keys,
  label,
  x,
  y,
}) => (
  <div
    style={{
      position: "absolute",
      left: x,
      top: y,
      display: "flex",
      alignItems: "center",
      gap: 8,
      background: "rgba(10,14,22,0.85)",
      border: "1px solid rgba(255,255,255,0.12)",
      borderRadius: 10,
      padding: "10px 16px",
      backdropFilter: "blur(8px)",
    }}
  >
    {keys.map((k, i) => (
      <React.Fragment key={i}>
        {i > 0 && <span style={{ color: SM.text2, fontSize: 16 }}>+</span>}
        <Keycap size={20} active={i === keys.length - 1}>
          {k}
        </Keycap>
      </React.Fragment>
    ))}
    <span
      style={{
        color: "#e8eaf0",
        fontSize: 17,
        fontFamily: FONT_UI,
        marginLeft: 6,
      }}
    >
      {label}
    </span>
  </div>
);
