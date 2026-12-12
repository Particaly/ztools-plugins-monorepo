/**
 * 粘贴目标窗口（聊天 / 终端）。
 * 尺寸与宿主窗口完全一致（1080x860，同一位置），宿主窗口下沉淡出后
 * 露出的就是这扇窗，读起来像「插件窗口收起，看见背后的应用」。
 */
import React from "react";
import { interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { R } from "./theme";

interface TargetProps {
  kind: "chat" | "terminal";
  title?: string;
  text: string;
  /** 内容出现的相对时间（秒） */
  revealAt: number;
  /** 当前时间（秒） */
  t: number;
}

/** 单条聊天气泡。 */
const ChatBubble: React.FC<{ side: "in" | "out"; text: string; highlight?: boolean }> = ({
  side,
  text,
  highlight,
}) => {
  const isIn = side === "in";
  return (
    <div style={{ display: "flex", justifyContent: isIn ? "flex-start" : "flex-end", gap: 12 }}>
      {isIn && (
        <div
          style={{
            width: 40,
            height: 40,
            borderRadius: 8,
            background: "#2f9e68",
            color: "#fff",
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            fontSize: 17,
            fontWeight: 700,
            flexShrink: 0,
          }}
        >
          助
        </div>
      )}
      <div
        style={{
          maxWidth: 620,
          background: isIn ? "#ffffff" : highlight ? "#95ec69" : "#d9f2c8",
          borderRadius: isIn ? "4px 12px 12px 12px" : "12px 4px 12px 12px",
          padding: "12px 16px",
          fontSize: 19,
          lineHeight: 1.62,
          color: isIn ? "#1f2329" : "#12331f",
          whiteSpace: "pre-wrap",
          boxShadow: highlight ? "0 6px 18px rgba(47,158,104,0.22)" : "none",
        }}
      >
        {text}
      </div>
    </div>
  );
};

/** 聊天窗口：微信风格的浅色会话窗。 */
const ChatWindow: React.FC<TargetProps> = ({ title, text, revealAt, t }) => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const pop = spring({
    frame: frame - Math.round(revealAt * fps),
    fps,
    config: { damping: 14, mass: 0.7 },
  });
  const show = t >= revealAt;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        borderRadius: 14,
        background: "#f2f3f5",
        boxShadow: "0 40px 100px rgba(0,0,0,0.55)",
        border: "1px solid rgba(255,255,255,0.12)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        fontFamily: R.font,
      }}
    >
      <div
        style={{
          height: 62,
          background: "#ededed",
          borderBottom: "1px solid #dedede",
          display: "flex",
          alignItems: "center",
          padding: "0 22px",
          gap: 10,
          fontSize: 18,
          color: "#1f2329",
          fontWeight: 600,
        }}
      >
        <div style={{ width: 8, height: 8, borderRadius: 4, background: "#2f9e68" }} />
        {title ?? "小助手"}
        <div style={{ marginLeft: "auto", fontSize: 13, color: "#8a8f99", fontWeight: 400 }}>在线</div>
      </div>

      <div
        style={{
          flex: 1,
          padding: "24px 30px",
          display: "flex",
          flexDirection: "column",
          justifyContent: "flex-end",
          gap: 16,
        }}
      >
        <div style={{ textAlign: "center", fontSize: 12, color: "#a5abb5", marginBottom: 2 }}>今天 14:32</div>
        <ChatBubble side="in" text="样品今天下午寄出～" />
        <ChatBubble side="out" text="好，地址发你" />
        <ChatBubble side="in" text="把收货地址发我一下，下午寄样品～" />
        <ChatBubble side="in" text="收到就安排，今天发顺丰" />

        {show && (
          <div
            style={{
              display: "flex",
              justifyContent: "flex-end",
              transform: `scale(${interpolate(pop, [0, 1], [0.72, 1])})`,
              transformOrigin: "right top",
              opacity: pop,
            }}
          >
            <ChatBubble side="out" text={text} highlight />
          </div>
        )}
      </div>

      <div
        style={{
          height: 66,
          background: "#f7f7f7",
          borderTop: "1px solid #e3e3e3",
          display: "flex",
          alignItems: "center",
          padding: "0 20px",
          gap: 12,
          color: "#9aa0a6",
          fontSize: 16,
        }}
      >
        <div style={{ flex: 1, height: 38, borderRadius: 8, background: "#fff", border: "1px solid #e5e5e5" }} />
        <div style={{ color: "#2f9e68", fontWeight: 600 }}>发送</div>
      </div>
    </div>
  );
};

/** 终端窗口：深色，展示 git push 被贴进命令行。 */
const TerminalWindow: React.FC<TargetProps> = ({ title, text, revealAt, t }) => {
  // 粘贴是瞬时的：整段命令一次出现，只留一个极短的「刚贴上」高亮
  const pasted = t >= revealAt;
  const flash = interpolate(t, [revealAt, revealAt + 0.45], [0.85, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const output = [
    "Enumerating objects: 12, done.",
    "Counting objects: 100% (12/12), done.",
    "Writing objects: 100% (7/7), 1.24 KiB | 1.24 MiB/s, done.",
    "To github.com:Particaly/ztools-plugins-monorepo.git",
    "   a5f48a3..aeeac8a  main -> main",
  ];
  // 贴完 0.5s 后开始刷输出，每 0.22s 一行
  const outCount = pasted ? Math.floor(Math.max(0, t - revealAt - 0.5) / 0.22) : 0;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        borderRadius: 12,
        background: "#0b0f16",
        boxShadow: "0 40px 100px rgba(0,0,0,0.6)",
        border: "1px solid rgba(255,255,255,0.14)",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        fontFamily: R.mono,
      }}
    >
      <div
        style={{
          height: 50,
          background: "#141a24",
          borderBottom: "1px solid rgba(255,255,255,0.08)",
          display: "flex",
          alignItems: "center",
          padding: "0 18px",
          gap: 8,
          fontSize: 14,
          color: "#8b97a8",
        }}
      >
        <span style={{ width: 11, height: 11, borderRadius: 6, background: "#ff5f57" }} />
        <span style={{ width: 11, height: 11, borderRadius: 6, background: "#febc2e" }} />
        <span style={{ width: 11, height: 11, borderRadius: 6, background: "#28c840" }} />
        <span style={{ marginLeft: 12 }}>{title ?? "Terminal"}</span>
      </div>

      <div style={{ flex: 1, padding: "34px 34px", fontSize: 24, lineHeight: 2, color: "#d7e0ec" }}>
        <div>
          <span style={{ color: "#34d399" }}>~/projects/snap-memo</span>
          <span style={{ color: "#7d8b9f" }}> $ </span>
          <span
            style={{
              background: `rgba(52,211,153,${flash * 0.35})`,
              borderRadius: 4,
              padding: pasted ? "2px 4px" : 0,
            }}
          >
            {pasted ? text : ""}
          </span>
          <span
            style={{
              display: "inline-block",
              width: 12,
              height: 24,
              marginLeft: 4,
              verticalAlign: "-4px",
              background: "#34d399",
              opacity: Math.floor(t * 2.2) % 2 === 0 ? 1 : 0.15,
            }}
          />
        </div>
        {output.slice(0, Math.max(0, outCount)).map((line) => (
          <div key={line} style={{ color: line.startsWith("To ") || line.startsWith("   ") ? "#8b97a8" : "#9fb0c4" }}>
            {line}
          </div>
        ))}
      </div>
    </div>
  );
};

/** 目标窗口外壳：与宿主窗口同位置同尺寸，被宿主窗口盖在下面。 */
export const TargetApp: React.FC<TargetProps> = (props) => {
  return (
    <div
      style={{
        position: "absolute",
        left: R.window.x,
        top: R.window.y,
        width: R.window.width,
        height: R.window.height,
      }}
    >
      {props.kind === "chat" ? <ChatWindow {...props} /> : <TerminalWindow {...props} />}
    </div>
  );
};
