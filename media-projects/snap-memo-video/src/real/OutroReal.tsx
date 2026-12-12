/**
 * 片尾：三步上手 + 安装入口。
 * 与片头同构，收束整支视频。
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
import { R } from "./theme";

const STEPS = [
  { k: "1", t: "安装", d: "ZTools 插件市场搜索「速贴备忘」" },
  { k: "2", t: "呼出", d: "Alt + Z 呼出，回车直达备忘" },
  { k: "3", t: "使用", d: "搜索即筛选 · 回车即贴 · Alt 快贴" },
];

export const OutroReal: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps, durationInFrames } = useVideoConfig();

  const head = spring({ frame, fps, config: { damping: 200, mass: 0.9 } });
  const fadeOut = interpolate(frame, [durationInFrames - 18, durationInFrames], [1, 0], {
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
          maskImage: "radial-gradient(ellipse at 50% 40%, #000 18%, transparent 74%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: "radial-gradient(circle at 50% 36%, rgba(52,211,153,0.16) 0%, transparent 58%)",
        }}
      />

      <div
        style={{
          position: "absolute",
          inset: 0,
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          gap: 40,
        }}
      >
        <div
          style={{
            display: "flex",
            alignItems: "center",
            gap: 20,
            opacity: head,
            transform: `translateY(${(1 - head) * 20}px)`,
          }}
        >
          <Img src={staticFile("logo.png")} style={{ width: 92, height: 92, borderRadius: 22 }} />
          <div>
            <div style={{ fontSize: 44, fontWeight: 700, color: R.text, letterSpacing: 1 }}>速贴备忘</div>
            <div style={{ fontSize: 17, color: R.text3, fontFamily: R.mono, marginTop: 4 }}>
              snap-memo · for ZTools
            </div>
          </div>
        </div>

        <div style={{ display: "flex", gap: 22, marginTop: 6 }}>
          {STEPS.map((s, i) => {
            const p = spring({ frame: frame - 18 - i * 12, fps, config: { damping: 200, mass: 0.9 } });
            return (
              <div
                key={s.k}
                style={{
                  width: 366,
                  minHeight: 214,
                  padding: "28px 28px 30px",
                  borderRadius: 18,
                  background: "rgba(255,255,255,0.035)",
                  border: "1px solid rgba(255,255,255,0.09)",
                  opacity: p,
                  transform: `translateY(${(1 - p) * 26}px)`,
                }}
              >
                <div
                  style={{
                    width: 34,
                    height: 34,
                    borderRadius: 10,
                    background: "rgba(52,211,153,0.14)",
                    border: "1px solid rgba(52,211,153,0.4)",
                    color: R.accent,
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "center",
                    fontFamily: R.mono,
                    fontWeight: 700,
                    fontSize: 17,
                    marginBottom: 18,
                  }}
                >
                  {s.k}
                </div>
                <div style={{ fontSize: 23, fontWeight: 700, color: R.text }}>{s.t}</div>
                <div style={{ fontSize: 16, color: R.text2, lineHeight: 1.65, marginTop: 8 }}>{s.d}</div>
              </div>
            );
          })}
        </div>

        <div
          style={{
            marginTop: 12,
            fontSize: 19,
            color: R.text2,
            opacity: interpolate(frame, [60, 80], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" }),
          }}
        >
          在 ZTools 插件市场搜索 <span style={{ color: R.accent, fontWeight: 600 }}>「速贴备忘」</span> 即可安装
        </div>
      </div>
    </AbsoluteFill>
  );
};
