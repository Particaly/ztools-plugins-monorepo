import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { WindowChrome, Desktop } from "../components/host";
import { GroupBar, HintBar, MemoCard, SmPanel, SmTitlebar, type GroupChip, type MemoCardSpec } from "../components/smpanel";
import { LightKeycap } from "../components/smpanel";
import { FONT_UI, HOST, SCENES, SM } from "../tokens";

const GROUPS: GroupChip[] = [
  { name: "全部", count: 7, color: "none" },
  { name: "工作", count: 3, color: "#4263eb" },
  { name: "账号", count: 1, color: "#e8590c" },
  { name: "日常", count: 1, color: "#2f9e68" },
];

const ADDRESS = "广东省深圳市南山区科技园南区 A8 栋 12 层";

const ADDRESS_CARD: MemoCardSpec = {
  lines: [
    <span key="a" style={{ fontWeight: 600, fontSize: 15 }}>
      收货地址
    </span>,
    <span key="b">{ADDRESS}</span>,
  ],
  selected: true,
};

const GIT_CARD: MemoCardSpec = {
  lines: [
    <span key="a" style={{ fontWeight: 600, fontSize: 15 }}>
      Git 提交规范
    </span>,
    <span key="b" style={{ fontFamily: "Consolas, monospace", fontSize: 13 }}>
      git commit -m "feat(module): 支持拼音检索"
    </span>,
  ],
};

/** 右侧目标应用窗口：聊天输入框（演示回车粘贴落点） */
const TargetApp: React.FC<{ pastedText?: string; pastedAt?: number; frame: number }> = ({
  pastedText,
  pastedAt,
  frame,
}) => {
  const appear = spring({ frame: frame - 20, fps: 30, config: { damping: 200, mass: 0.9 } });
  const flash = interpolate(frame, [pastedAt ?? 9999, (pastedAt ?? 9999) + 14], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  return (
    <div
      style={{
        position: "absolute",
        right: 100,
        top: 170,
        width: 560,
        transform: `translateY(${(1 - appear) * 60}px)`,
        opacity: appear,
      }}
    >
      <div
        style={{
          borderRadius: 10,
          overflow: "hidden",
          background: "#ffffff",
          border: "1px solid #e2e4ea",
          boxShadow: "0 24px 70px rgba(0,0,0,0.45)",
        }}
      >
        <div
          style={{
            height: 40,
            background: "#f5f6f8",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "0 14px",
            borderBottom: "1px solid #e2e4ea",
          }}
        >
          <span style={{ color: "#e5595f", fontSize: 12 }}>●</span>
          <span style={{ color: "#e5595f", fontSize: 12, marginLeft: -4 }}>●</span>
          <span style={{ color: "#f5c451", fontSize: 12, marginLeft: -4 }}>●</span>
          <span style={{ color: "#5f6368", fontSize: 13, fontFamily: FONT_UI, marginLeft: 10, fontWeight: 600 }}>
            与 张三 的聊天
          </span>
        </div>
        <div style={{ padding: 16, display: "flex", flexDirection: "column", gap: 12, minHeight: 150 }}>
          <div style={{ alignSelf: "flex-start", maxWidth: "80%" }}>
            <div
              style={{
                background: "#f1f3f6",
                color: "#26262b",
                borderRadius: "10px 10px 10px 2px",
                padding: "10px 14px",
                fontSize: 14,
                fontFamily: FONT_UI,
              }}
            >
              帮我把货寄到原来那个地址，谢谢！
            </div>
          </div>
          <div style={{ alignSelf: "flex-end", maxWidth: "85%" }}>
            <div
              style={{
                background: SM.accent,
                color: "#fff",
                borderRadius: "10px 10px 2px 10px",
                padding: "10px 14px",
                fontSize: 14,
                fontFamily: FONT_UI,
                boxShadow: flash > 0 ? `0 0 ${flash * 26}px rgba(108,92,231,0.9)` : undefined,
              }}
            >
              {pastedText ?? ""}
            </div>
          </div>
        </div>
        <div style={{ padding: "0 16px 16px" }}>
          <div
            style={{
              height: 42,
              borderRadius: 8,
              background: "#f5f6f8",
              border: `1px solid rgba(108,92,231,${0.15 + flash * 0.5})`,
              display: "flex",
              alignItems: "center",
              padding: "0 12px",
              color: "#9aa0a6",
              fontSize: 13,
              fontFamily: FONT_UI,
            }}
          >
            输入消息…
          </div>
        </div>
      </div>
      <Caption text="面板回车 → 内容直接粘贴进聊天输入框，没有「复制」这一步" />
    </div>
  );
};

const Caption: React.FC<{ text: string }> = ({ text }) => (
  <div style={{ textAlign: "center", marginTop: 18 }}>
    <span
      style={{
        fontSize: 19,
        color: "#26262b",
        fontFamily: FONT_UI,
        fontWeight: 600,
        background: "rgba(255,255,255,0.92)",
        borderRadius: 10,
        padding: "8px 20px",
        boxShadow: "0 8px 30px rgba(0,0,0,0.25)",
      }}
    >
      {text}
    </span>
  </div>
);

/**
 * 场景 4（真实样式版）：回车即贴。左 ZTools 插件窗口按 Enter，右侧聊天应用被直接粘贴。
 */
export const PasteScene: React.FC = () => {
  const frame = useCurrentFrame();
  const D = SCENES.paste;

  const slideIn = interpolate(frame, [0, 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.out(Easing.cubic),
  });

  const enterPressAt = 46;
  const pastedAt = enterPressAt + 8;
  const pasted = frame >= pastedAt;

  const panelExit = interpolate(frame, [D - 18, D], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });

  return (
    <AbsoluteFill>
      <Desktop>
        <AbsoluteFill style={{ alignItems: "flex-start", justifyContent: "center", paddingLeft: 150 }}>
          <div style={{ transform: `translateX(${(-1 + slideIn) * 220 - panelExit * 240}px)` }}>
            <WindowChrome width={HOST.width} height={430}>
              <SmTitlebar search="" placeholder="搜索备忘" />
              <div style={{ height: 430 - HOST.headerHeight }}>
                <SmPanel width="100%" height="100%">
                  <GroupBar groups={GROUPS} active="全部" />
                  <div style={{ flex: 1, paddingTop: 2, position: "relative" }}>
                    <MemoCard spec={ADDRESS_CARD} />
                    <MemoCard spec={GIT_CARD} />
                    {/* Enter 按下提示浮条 */}
                    <div style={{ textAlign: "center", marginTop: 8 }}>
                      <span
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 8,
                          fontSize: 15,
                          color: SM.text,
                          fontFamily: FONT_UI,
                          background: "rgba(255,255,255,0.95)",
                          border: `1px solid ${SM.borderStrong}`,
                          borderRadius: 10,
                          padding: "8px 16px",
                          boxShadow: "0 8px 26px rgba(0,0,0,0.18)",
                          opacity: frame >= enterPressAt - 22 && frame < pastedAt + 26 ? 1 : 0,
                        }}
                      >
                        <LightKeycap size={13}>⏎</LightKeycap>
                        粘贴到当前应用
                      </span>
                    </div>
                  </div>
                  <HintBar />
                </SmPanel>
              </div>
            </WindowChrome>
          </div>
        </AbsoluteFill>

        <TargetApp frame={frame} pastedText={pasted ? ADDRESS : ""} pastedAt={pastedAt} />

        <div
          style={{
            position: "absolute",
            left: 150,
            bottom: 74,
            opacity: interpolate(frame, [pastedAt + 30, pastedAt + 44], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <span
            style={{
              fontSize: 17,
              color: "#e8eaf0",
              fontFamily: FONT_UI,
              background: "rgba(12,16,26,0.66)",
              borderRadius: 8,
              padding: "7px 16px",
            }}
          >
            <b>Shift + Enter</b> 仅复制不粘贴 · 粘贴失败自动降级为复制
          </span>
        </div>
      </Desktop>
    </AbsoluteFill>
  );
};
