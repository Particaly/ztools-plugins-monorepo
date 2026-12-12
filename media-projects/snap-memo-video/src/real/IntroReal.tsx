/**
 * 片头：真机实录标记 + logo + 一句话定位 + 呼出快捷键。
 * 与正片共用同一套深色网格背景，避免章节切换时跳色。
 */
import React from "react";
import {
  AbsoluteFill,
  Img,
  interpolate,
  spring,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Keycap } from "../components/primitives";
import { R } from "./theme";

export const IntroReal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const logo = spring({ frame, fps, config: { damping: 13, mass: 1.1 } });
  const title = spring({ frame: frame - 12, fps, config: { damping: 200, mass: 0.9 } });
  const sub = spring({ frame: frame - 22, fps, config: { damping: 200, mass: 0.9 } });
  const keys = spring({ frame: frame - 34, fps, config: { damping: 12, mass: 0.8 } });
  const pill = spring({ frame: frame - 6, fps, config: { damping: 200 } });

  const fadeOut = interpolate(frame, [durationInFrames - 16, durationInFrames], [1, 0], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const glow = interpolate(frame, [0, 45, durationInFrames], [0.1, 0.55, 0.4], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill style={{ background: R.bg, fontFamily: R.font, opacity: fadeOut }}>
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(ellipse at 50% 45%, #000 15%, transparent 72%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: `radial-gradient(circle at 50% 42%, rgba(52,211,153,${glow}) 0%, transparent 58%)`,
        }}
      />

      <div
        style={{
          position: "absolute",
          top: 86,
          left: 0,
          right: 0,
          display: "flex",
          justifyContent: "center",
          opacity: pill,
          transform: `translateY(${(1 - pill) * -12}px)`,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 10,
            padding: "9px 18px",
            borderRadius: 999,
            border: "1px solid rgba(52,211,153,0.35)",
            background: "rgba(52,211,153,0.08)",
            color: R.accent,
            fontSize: 16,
            letterSpacing: 1.2,
          }}
        >
          <span style={{ width: 8, height: 8, borderRadius: 4, background: R.accent }} />
          真机实录 · ZTools 宿主 + 速贴备忘
        </div>
      </div>

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 30,
        }}
      >
        <Img
          src={staticFile("logo.png")}
          style={{
            width: 168,
            height: 168,
            borderRadius: 38,
            transform: `scale(${interpolate(logo, [0, 1], [0.55, 1])}) rotate(${interpolate(logo, [0, 1], [-14, 0])}deg)`,
            boxShadow: "0 30px 90px rgba(52,211,153,0.28)",
          }}
        />

        <div style={{ textAlign: "center" }}>
          <div
            style={{
              fontSize: 76,
              fontWeight: 700,
              color: R.text,
              letterSpacing: 2,
              opacity: title,
              transform: `translateY(${(1 - title) * 26}px)`,
            }}
          >
            速贴备忘
          </div>
          <div
            style={{
              marginTop: 14,
              fontSize: 27,
              color: R.text2,
              letterSpacing: 1.5,
              opacity: sub,
              transform: `translateY(${(1 - sub) * 18}px)`,
            }}
          >
            毫秒级检索，回车即贴
          </div>
        </div>

        <div
          style={{
            marginTop: 18,
            display: "flex",
            alignItems: "center",
            gap: 14,
            opacity: keys,
            transform: `translateY(${(1 - keys) * 22}px)`,
          }}
        >
          <Keycap size={26}>Alt</Keycap>
          <span style={{ color: R.text3, fontSize: 22 }}>+</span>
          <Keycap size={26}>Z</Keycap>
          <span style={{ color: R.text2, fontSize: 19, marginLeft: 8 }}>呼出 ZTools</span>
        </div>
      </div>
    </AbsoluteFill>
  );
};
