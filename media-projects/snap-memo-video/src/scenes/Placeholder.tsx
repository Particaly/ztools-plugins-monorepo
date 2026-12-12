import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { WindowChrome, Desktop } from "../components/host";
import { HintBar, MemoCard, SmPanel, SmTitlebar, type MemoCardSpec } from "../components/smpanel";
import { FONT_MONO, FONT_UI, HOST, SCENES, SM } from "../tokens";

/** 占位符演示用的一行编辑器卡片（真实浅色样式） */
const PlaceholderCard: React.FC<{
  label: string;
  template: string;
  result: string;
  active: boolean;
  delay: number;
}> = ({ label, template, result, active, delay }) => {
  const frame = useCurrentFrame();
  const shownChars = active ? Math.min(template.length, Math.max(0, Math.floor((frame - delay) * 0.5))) : 0;
  const resultOn = active && frame >= delay + template.length / 0.5 + 8;
  return (
    <div
      style={{
        display: "flex",
        alignItems: "center",
        gap: 12,
        margin: "0 12px 10px",
        padding: "12px 16px",
        borderRadius: 12,
        background: active ? SM.selectBg : SM.bg,
        border: `1.5px solid ${active ? SM.selectBorder : SM.border}`,
        opacity: interpolate(frame, [delay - 8, delay], [0, 1], {
          extrapolateLeft: "clamp",
          extrapolateRight: "clamp",
        }),
      }}
    >
      <span
        style={{
          fontSize: 14,
          fontWeight: 700,
          color: SM.text,
          fontFamily: FONT_UI,
          width: 96,
          flexShrink: 0,
        }}
      >
        {label}
      </span>
      <span
        style={{
          fontFamily: FONT_MONO,
          fontSize: 14,
          color: "#8a6d00",
          background: SM.highlight,
          borderRadius: 4,
          padding: "3px 8px",
        }}
      >
        {template.slice(0, shownChars)}
      </span>
      <span style={{ color: SM.text3, fontSize: 15 }}>→</span>
      <span
        style={{
          fontFamily: FONT_MONO,
          fontSize: 14,
          color: resultOn ? SM.success : SM.text3,
          opacity: resultOn ? 1 : 0.5,
        }}
      >
        {resultOn ? result : "…"}
      </span>
    </div>
  );
};

const BASE_CARD: MemoCardSpec = {
  title: "发货通知模板",
  trigger: "fh/",
  lines: [<span key="a">您好，{"{input:姓名=张三}"}，您的订单已发货</span>],
  selected: true,
};

/**
 * 场景 6（真实样式版）：占位符动态求值。
 */
export const PlaceholderScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const D = SCENES.placeholder;

  const winSpring = spring({ frame: frame - 6, fps, config: { damping: 200, mass: 0.9 } });
  const winY = interpolate(winSpring, [0, 1], [110, 0]);

  const phase1 = 20;
  const phase2 = 70;
  const phase3 = 120;
  const dialogAt = 128;

  return (
    <AbsoluteFill>
      <Desktop>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 90 }}>
          <div style={{ transform: `translateY(${winY}px)` }}>
            <WindowChrome width={HOST.width} height={HOST.defaultHeight}>
              <SmTitlebar search="" placeholder="搜索备忘" />
              <div style={{ height: HOST.defaultHeight - HOST.headerHeight, position: "relative" }}>
                <SmPanel width="100%" height="100%">
                  {/* 面板内小标题 */}
                  <div
                    style={{
                      padding: "14px 16px 10px",
                      fontSize: 17,
                      fontWeight: 700,
                      color: SM.text,
                      fontFamily: FONT_UI,
                    }}
                  >
                    占位符 —— 粘贴那一刻才求值
                  </div>
                  <div style={{ flex: 1, paddingTop: 2 }}>
                    <PlaceholderCard
                      label="偏移日期"
                      template="明天 {date+1} 要交"
                      result="明天 2026-12-12 要交"
                      active={frame >= phase1}
                      delay={phase1 + 6}
                    />
                    <PlaceholderCard
                      label="随机数"
                      template="抽查学号 {random:1-100}"
                      result="抽查学号 87"
                      active={frame >= phase2}
                      delay={phase2 + 6}
                    />
                    <PlaceholderCard
                      label="弹框填写"
                      template="您好，{input:姓名}"
                      result="您好，李雷"
                      active={frame >= phase3}
                      delay={phase3 + 6}
                    />
                    <div style={{ margin: "10px 12px 0" }}>
                      <MemoCard spec={BASE_CARD} />
                    </div>
                    <div
                      style={{
                        margin: "2px 12px 0",
                        padding: "10px 14px",
                        borderRadius: 8,
                        background: SM.surface2,
                        fontSize: 12,
                        color: SM.text2,
                        fontFamily: FONT_UI,
                        lineHeight: 1.7,
                        opacity: interpolate(frame, [phase3 + 40, phase3 + 54], [0, 1], {
                          extrapolateLeft: "clamp",
                          extrapolateRight: "clamp",
                        }),
                      }}
                    >
                      还有 <b style={{ color: SM.text }}>{`{clipboard}`}、{`{uuid}`}、{`{time:HH点mm分}`}</b>
                      等；未知花括号（如代码里的 <code style={{ fontFamily: FONT_MONO }}>{` ${"{x}"}` }</code>）原样保留
                    </div>
                  </div>
                  <HintBar />
                </SmPanel>

                {/* input 弹框（浮在面板上） */}
                {frame >= dialogAt && (
                  <div
                    style={{
                      position: "absolute",
                      inset: 0,
                      background: "rgba(38,38,43,0.35)",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                    }}
                  >
                    <div
                      style={{
                        width: 380,
                        background: "#ffffff",
                        border: "1px solid #e2e4ea",
                        borderRadius: 14,
                        padding: 20,
                        boxShadow: "0 24px 70px rgba(0,0,0,0.35)",
                      }}
                    >
                      <div style={{ fontSize: 15, fontWeight: 700, color: SM.text, fontFamily: FONT_UI, marginBottom: 14 }}>
                        填写「姓名」
                      </div>
                      <div
                        style={{
                          height: 38,
                          borderRadius: 8,
                          background: SM.surface2,
                          border: `1.5px solid ${SM.accent}`,
                          display: "flex",
                          alignItems: "center",
                          padding: "0 10px",
                          gap: 2,
                        }}
                      >
                        <span style={{ fontSize: 14, color: SM.text, fontFamily: FONT_UI }}>
                          {(() => {
                            const p = interpolate(frame, [dialogAt + 6, dialogAt + 30], [0, 2], {
                              extrapolateLeft: "clamp",
                              extrapolateRight: "clamp",
                            });
                            return "李雷".slice(0, Math.floor(p));
                          })()}
                        </span>
                        {frame < dialogAt + 30 && (
                          <span style={{ width: 1.5, height: 16, background: SM.accent, display: "inline-block" }} />
                        )}
                      </div>
                      <div style={{ display: "flex", justifyContent: "flex-end", gap: 12, marginTop: 16 }}>
                        <span style={{ fontSize: 13, color: SM.text3, fontFamily: FONT_UI, padding: "6px 14px" }}>取消</span>
                        <span
                          style={{
                            fontSize: 13,
                            color: "#fff",
                            fontFamily: FONT_UI,
                            background: SM.accentFill,
                            borderRadius: 8,
                            padding: "6px 18px",
                            fontWeight: 600,
                          }}
                        >
                          确定
                        </span>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </WindowChrome>
          </div>

          <Explain frame={frame} phase1={phase1} phase2={phase2} phase3={phase3} />
        </AbsoluteFill>
      </Desktop>
    </AbsoluteFill>
  );
};

const Explain: React.FC<{ frame: number; phase1: number; phase2: number; phase3: number }> = ({
  frame,
  phase1,
  phase2,
  phase3,
}) => {
  let text = "";
  if (frame >= phase1 && frame < phase2) text = "日期偏移 {date+1}：粘贴时才计算「明天」";
  else if (frame >= phase2 && frame < phase3) text = "随机数 {random:1-100}：每次粘贴都不同";
  else if (frame >= phase3) text = "{input:姓名}：粘贴前弹框填写，支持默认值";
  return (
    <div style={{ position: "absolute", bottom: 86, left: 0, right: 0, textAlign: "center" }}>
      <span
        style={{
          fontSize: 24,
          color: "#eef1f6",
          fontFamily: FONT_UI,
          fontWeight: 600,
          background: "rgba(12,16,26,0.74)",
          borderRadius: 12,
          padding: "10px 26px",
          display: text ? "inline-block" : "none",
        }}
      >
        {text}
      </span>
    </div>
  );
};
