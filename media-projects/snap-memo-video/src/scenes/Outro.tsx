import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { Keycap, Rise } from "../components/primitives";
import { FONT_MONO, FONT_UI, SM } from "../tokens";

/** 片尾：要点回顾 + 安装方式 + 仓库地址 */
export const OutroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoSpring = spring({ frame, fps, config: { damping: 14, mass: 1 } });

  const points = [
    "Alt + Z 呼出 ZTools，输入「备忘」回车进入",
    "搜索（拼音 / OCR）→ Enter 直接粘贴",
    "Alt + 数字 序号快贴 · {date} {random} {input} 占位符",
  ];

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse at 50% 30%, #1a2030 0%, #0b0f18 72%)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 30 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          <Img
            src={staticFile("logo.png")}
            style={{
              width: 84,
              height: 84,
              borderRadius: 20,
              transform: `scale(${interpolate(logoSpring, [0, 1], [0.5, 1])})`,
            }}
          />
          <div>
            <div style={{ fontSize: 40, fontWeight: 700, color: "#e8eaf0", fontFamily: FONT_UI }}>
              速贴备忘
            </div>
            <div style={{ fontSize: 17, color: SM.text3, fontFamily: FONT_MONO, marginTop: 4 }}>
              snap-memo · for ZTools
            </div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 12, alignItems: "flex-start" }}>
          {points.map((p, i) => (
            <Rise key={p} delay={12 + i * 10}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span
                  style={{
                    color: SM.success,
                    fontSize: 17,
                    fontWeight: 700,
                  }}
                >
                  ✓
                </span>
                <span style={{ fontSize: 19, color: "#dbe2ee", fontFamily: FONT_UI }}>{p}</span>
              </div>
            </Rise>
          ))}
        </div>

        <Rise delay={50}>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              background: "rgba(36,40,48,0.7)",
              border: `1px solid ${SM.border}`,
              borderRadius: 14,
              padding: "16px 26px",
            }}
          >
            <span style={{ fontSize: 16, color: SM.text2, fontFamily: FONT_UI }}>安装</span>
            <span style={{ fontSize: 16, color: "#eef1f6", fontFamily: FONT_UI }}>
              ZTools 插件市场搜索「速贴备忘」
            </span>
            <span style={{ color: SM.text3, fontSize: 16 }}>或</span>
            <span
              style={{
                fontSize: 15,
                color: SM.highlightText,
                fontFamily: FONT_MONO,
                background: "rgba(0,0,0,0.35)",
                borderRadius: 8,
                padding: "6px 14px",
              }}
            >
              github.com/Particaly/ztools-plugins-monorepo
            </span>
          </div>
        </Rise>

        <Rise delay={64}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 6 }}>
            <Keycap size={17}>Alt</Keycap>
            <span style={{ color: SM.text3, fontSize: 17 }}>+</span>
            <Keycap size={17}>Z</Keycap>
            <span style={{ color: SM.text2, fontSize: 17, fontFamily: FONT_UI, marginLeft: 6 }}>
              现在，把常用文字放在触手可及的地方
            </span>
          </div>
        </Rise>
      </div>
    </AbsoluteFill>
  );
};
