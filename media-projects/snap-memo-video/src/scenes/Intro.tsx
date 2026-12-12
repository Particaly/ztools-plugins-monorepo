import React from "react";
import { AbsoluteFill, Img, interpolate, spring, staticFile, useCurrentFrame, useVideoConfig } from "remotion";
import { FONT_MONO, FONT_UI, SM } from "../tokens";

/** 片头：logo 落下 + 标题 + 特性标签 */
export const IntroScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();

  const logoSpring = spring({ frame, fps, config: { damping: 12, mass: 1.1 } });
  const logoRot = interpolate(logoSpring, [0, 1], [-30, 0]);
  const logoScale = interpolate(logoSpring, [0, 1], [0.4, 1]);

  const titleOpacity = interpolate(frame, [18, 34], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });
  const titleY = interpolate(frame, [18, 34], [24, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const tagOpacity = interpolate(frame, [36, 52], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const glow = interpolate(
    frame,
    [0, 40, 150],
    [0, 0.5, 0.35],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );

  const features = ["拼音搜索", "回车即贴", "序号快贴", "占位符", "OCR 检索"];

  return (
    <AbsoluteFill
      style={{
        background: "radial-gradient(ellipse at 50% 40%, #1a2030 0%, #0b0f18 70%)",
        alignItems: "center",
        justifyContent: "center",
      }}
    >
      {/* logo 辉光 */}
      <div
        style={{
          position: "absolute",
          width: 560,
          height: 560,
          borderRadius: "50%",
          background: `radial-gradient(circle, rgba(79,110,247,${glow}) 0%, transparent 60%)`,
          top: 60,
        }}
      />
      <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 36 }}>
        <Img
          src={staticFile("logo.png")}
          style={{
            width: 200,
            height: 200,
            borderRadius: 44,
            transform: `rotate(${logoRot}deg) scale(${logoScale})`,
            boxShadow: "0 30px 80px rgba(79,110,247,0.35)",
          }}
        />
        <div
          style={{
            opacity: titleOpacity,
            transform: `translateY(${titleY}px)`,
            textAlign: "center",
          }}
        >
          <div
            style={{
              fontSize: 72,
              fontWeight: 700,
              color: "#e8eaf0",
              fontFamily: FONT_UI,
              letterSpacing: 4,
            }}
          >
            速贴备忘
          </div>
          <div
            style={{
              fontSize: 26,
              color: SM.text3,
              fontFamily: FONT_MONO,
              marginTop: 14,
              letterSpacing: 2,
            }}
          >
            snap-memo · ZTools 插件
          </div>
          <div
            style={{
              fontSize: 20,
              color: SM.text2,
              fontFamily: FONT_UI,
              marginTop: 22,
            }}
          >
            毫秒级检索 · 回车直接粘贴到当前应用
          </div>
        </div>
        <div style={{ display: "flex", gap: 14, opacity: tagOpacity }}>
          {features.map((f, i) => (
            <span
              key={f}
              style={{
                fontSize: 16,
                color: SM.text2,
                fontFamily: FONT_UI,
                border: `1px solid ${SM.border}`,
                borderRadius: 18,
                padding: "7px 18px",
                background: "rgba(36,40,48,0.6)",
              }}
            >
              {f}
            </span>
          ))}
        </div>
      </div>
    </AbsoluteFill>
  );
};
