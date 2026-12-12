import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { WindowChrome, Desktop } from "../components/host";
import { GroupBar, HintBar, MemoCard, SmPanel, SmTitlebar, type GroupChip, type MemoCardSpec } from "../components/smpanel";
import { FONT_MONO, FONT_UI, HOST, SCENES, SM } from "../tokens";

const GROUPS: GroupChip[] = [
  { name: "全部", count: 7, color: "none" },
  { name: "工作", count: 3, color: "#4263eb" },
  { name: "账号", count: 1, color: "#e8590c" },
  { name: "日常", count: 1, color: "#2f9e68" },
];

/** 全量卡片（带 quickKey 传入时显示 Alt 角标） */
const CARDS: Array<(q?: string) => MemoCardSpec> = [
  (q) => ({
    title: "今日工作总结模板",
    titleIcon: "🕐",
    trigger: "z/",
    quickKey: q,
    lines: [<span key="a">2026-12-11 星期五 工作总结：</span>, <span key="b">1. 完成检索模块联调</span>],
    footerTags: [
      { icon: "■", text: "工作", kind: "group" },
      { icon: "#", text: "模板", kind: "tag" },
    ],
  }),
  (q) => ({
    lines: [<span key="a" style={{ fontWeight: 600, fontSize: 15 }}>收货地址</span>, <span key="b">广东省深圳市南山区科技园南区 A8 栋 12 层</span>],
    quickKey: q,
  }),
  (q) => ({
    lines: [<span key="a" style={{ fontWeight: 600, fontSize: 15 }}>客服话术</span>, <span key="b">您好，问题已收到，我们会在 24 小时内回复处理结果～</span>],
    quickKey: q,
  }),
  (q) => ({
    lines: [
      <span key="a" style={{ fontWeight: 600, fontSize: 15 }}>银行卡号</span>,
      <span key="b" style={{ filter: "blur(4px)", userSelect: "none" }}>6222 0000 1234 5678 901</span>,
    ],
    quickKey: q,
  }),
  (q) => ({
    lines: [
      <span key="lang" style={{ color: SM.text3, fontSize: 12 }}>JavaScript · init.js</span>,
      <span key="code" style={{ fontFamily: FONT_MONO, fontSize: 13 }}>
        <span style={{ color: "#7048e8" }}>function</span> <span style={{ color: "#1c7ed6" }}>init</span>() {"{"} … {"}"}
      </span>,
    ],
    arrow: true,
    quickKey: q,
  }),
];

/** 底部解释浮条 */
const ExplainBar: React.FC<{ text: React.ReactNode; visible: boolean }> = ({ text, visible }) => (
  <div
    style={{
      position: "absolute",
      bottom: 86,
      left: 0,
      right: 0,
      textAlign: "center",
      opacity: visible ? 1 : 0,
    }}
  >
    <span
      style={{
        fontSize: 23,
        color: "#eef1f6",
        fontFamily: FONT_UI,
        fontWeight: 600,
        background: "rgba(12,16,26,0.74)",
        borderRadius: 12,
        padding: "10px 26px",
        display: "inline-block",
      }}
    >
      {text}
    </span>
  </div>
);

/**
 * 场景 5（真实样式版）：序号快贴 + 智能片段。
 * Alt 按住 -> 角标出现 -> Alt+3 粘贴客服话术（toast）-> 单击复制演示（代码卡）。
 */
export const QuickPasteScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const D = SCENES.quickpaste;

  const winSpring = spring({ frame: frame - 6, fps, config: { damping: 200, mass: 0.9 } });
  const winY = interpolate(winSpring, [0, 1], [110, 0]);

  const altAt = 26;
  const altHeld = frame >= altAt && frame < altAt + 56;
  const pickAt = altAt + 56;
  const picked = frame >= pickAt;
  const pickedIdx = 2;

  const chipPhaseAt = pickAt + 58;
  const copyClickAt = chipPhaseAt + 50;

  const quickFor = (i: number) => (altHeld || picked ? String(i + 1) : undefined);

  return (
    <AbsoluteFill>
      <Desktop>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 90 }}>
          <div style={{ transform: `translateY(${winY}px)` }}>
            <WindowChrome width={HOST.width} height={HOST.defaultHeight}>
              <SmTitlebar search="" placeholder="搜索备忘" />
              <div style={{ height: HOST.defaultHeight - HOST.headerHeight, position: "relative" }}>
                <SmPanel width="100%" height="100%">
                  <GroupBar groups={GROUPS} active="全部" />
                  <div style={{ flex: 1, overflow: "hidden", paddingTop: 2 }}>
                    {CARDS.map((make, i) => (
                      <MemoCard key={i} spec={{ ...make(quickFor(i)), selected: picked && i === pickedIdx }} />
                    ))}
                  </div>
                  <HintBar />
                  {/* 粘贴成功 toast */}
                  {picked && frame < pickAt + 46 && (
                    <div
                      style={{
                        position: "absolute",
                        bottom: 56,
                        left: "50%",
                        transform: "translateX(-50%)",
                        background: "rgba(38,38,43,0.95)",
                        color: "#fff",
                        fontSize: 14,
                        fontFamily: FONT_UI,
                        borderRadius: 10,
                        padding: "9px 18px",
                        whiteSpace: "nowrap",
                        boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
                      }}
                    >
                      ✓ 已粘贴「客服话术」（Alt+3 快贴）
                    </div>
                  )}
                  {/* 单击复制 toast */}
                  {frame >= copyClickAt && frame < copyClickAt + 44 && (
                    <div
                      style={{
                        position: "absolute",
                        bottom: 56,
                        left: "50%",
                        transform: "translateX(-50%)",
                        background: "rgba(38,38,43,0.95)",
                        color: "#fff",
                        fontSize: 14,
                        fontFamily: FONT_UI,
                        borderRadius: 10,
                        padding: "9px 18px",
                        whiteSpace: "nowrap",
                        boxShadow: "0 10px 30px rgba(0,0,0,0.3)",
                      }}
                    >
                      ✓ 已复制代码片段（单击「点击复制」）
                    </div>
                  )}
                </SmPanel>
                {/* 指针：点击复制演示 */}
                {frame >= copyClickAt - 14 && frame < copyClickAt + 10 && (
                  <div
                    style={{
                      position: "absolute",
                      right: 26,
                      top: interpolate(frame, [copyClickAt - 14, copyClickAt], [360, 316], {
                        extrapolateLeft: "clamp",
                        extrapolateRight: "clamp",
                      }),
                      fontSize: 22,
                      filter: "drop-shadow(0 3px 8px rgba(0,0,0,0.4))",
                    }}
                  >
                    🖱
                  </div>
                )}
              </div>
            </WindowChrome>
          </div>

          <ExplainBar
            visible={frame >= altAt - 8 && frame < pickAt}
            text="按住 Alt（可换修饰键）：每张卡片亮出序号角标，Alt+数字 免选中直贴"
          />
          <ExplainBar visible={frame >= pickAt && frame < chipPhaseAt} text="Alt + 3 —— 第 3 条直接粘贴" />
          <ExplainBar
            visible={frame >= chipPhaseAt + 8 && frame < copyClickAt}
            text="链接 / 手机号 / 验证码自动识别为片段，敏感文字默认遮罩"
          />
          <ExplainBar visible={frame >= copyClickAt} text="代码块右上角「点击复制」——单击即复制" />
        </AbsoluteFill>
      </Desktop>
    </AbsoluteFill>
  );
};
