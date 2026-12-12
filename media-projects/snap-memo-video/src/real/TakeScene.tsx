/**
 * 单个章节：左侧章节说明 + 右侧真机录屏窗口 + 底部字幕。
 * 粘贴类章节在结尾让窗口下沉淡出，露出后面的目标窗口（聊天 / 终端）。
 */
import React from "react";
import {
  AbsoluteFill,
  OffthreadVideo,
  interpolate,
  staticFile,
  useCurrentFrame,
  useVideoConfig,
} from "remotion";
import { Cursor } from "./Cursor";
import { TargetApp } from "./MockApps";
import type { Chapter, Take } from "./chapters";

import { R } from "./theme";

interface Props {
  chapter: Chapter;
  take: Take;
  /** 本章在整支视频里的起始帧 */
  globalStart: number;
  /** 整支视频总帧数 */
  totalFrames: number;
}

/** 章节内的时间轴（秒）。 */
const useSceneTime = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  return frame / fps;
};

export const TakeScene: React.FC<Props> = ({ chapter, take, globalStart, totalFrames }) => {
  const frame = useCurrentFrame();
  const t = useSceneTime();
  const progress = (globalStart + frame) / totalFrames;
  const pasteAt = take.duration - 0.3;
  const hasTarget = Boolean(chapter.target);
  const revealAt = pasteAt + 0.6;

  // 宿主窗口：粘贴后下沉淡出，把目标窗口让出来
  const winOpacity = hasTarget
    ? interpolate(t, [pasteAt, pasteAt + 0.5], [1, 0], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 1;
  const winY = hasTarget
    ? interpolate(t, [pasteAt, pasteAt + 0.5], [0, 36], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 0;
  const winScale = hasTarget
    ? interpolate(t, [pasteAt, pasteAt + 0.5], [1, 0.986], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 1;

  // 镜头推近：缩放整扇窗口（而不是窗口里的画面），这样圆角与标题栏始终完整。
  // 目标倍率会被安全框收敛：底边不压字幕、顶边不越界；
  // 横向再由 shiftX 把窗口推回左侧章节栏之外。
  const originXPx = chapter.zoom ? (chapter.zoom.cx / 1200) * R.window.width : R.window.width / 2;
  const originYPx = chapter.zoom ? (chapter.zoom.cy / 957) * R.window.height : R.window.height / 2;
  const maxZoomY = chapter.zoom
    ? Math.min(
        (R.captionY - 30 - R.window.y - originYPx) / (R.window.height - originYPx),
        (R.window.y + originYPx - 40) / originYPx,
      )
    : 1;
  const zoomTarget = chapter.zoom ? Math.min(chapter.zoom.scale, maxZoomY) : 1;
  const z = chapter.zoom
    ? interpolate(
        t,
        [chapter.zoom.from, chapter.zoom.from + 0.7, chapter.zoom.to - 0.7, chapter.zoom.to],
        [1, zoomTarget, zoomTarget, 1],
        { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
      )
    : 1;
  const zoomLeft = R.window.x + originXPx * (1 - z);
  const zoomTop = R.window.y + originYPx * (1 - z);
  // 左侧安全线：章节栏右缘 384 再留 16px 呼吸
  const shiftX = Math.max(0, 400 - zoomLeft);
  const shiftY = Math.max(0, 40 - zoomTop);

  const caption = chapter.captions.find((c) => t >= c.from && t < c.to);
  const captionOpacity = caption
    ? interpolate(t, [caption.from, caption.from + 0.25, caption.to - 0.25, caption.to], [0, 1, 1, 0], {
        extrapolateLeft: "clamp",
        extrapolateRight: "clamp",
      })
    : 0;

  const targetLabelOpacity = hasTarget
    ? interpolate(t, [pasteAt + 0.35, pasteAt + 0.7], [0, 1], { extrapolateLeft: "clamp", extrapolateRight: "clamp" })
    : 0;

  return (
    <AbsoluteFill style={{ background: R.bg, fontFamily: R.font }}>
      {/* 背景：网格 + 绿色辉光 + 暗角 */}
      <AbsoluteFill
        style={{
          backgroundImage:
            "linear-gradient(rgba(255,255,255,0.028) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.028) 1px, transparent 1px)",
          backgroundSize: "72px 72px",
          maskImage: "radial-gradient(ellipse at 65% 45%, #000 20%, transparent 78%)",
        }}
      />
      <AbsoluteFill
        style={{
          background: "radial-gradient(circle at 68% 38%, rgba(52,211,153,0.13) 0%, transparent 55%)",
        }}
      />

      {/* 目标窗口（先画，宿主窗口盖在上面） */}
      {hasTarget && chapter.target && (
        <>
          <TargetApp
            kind={chapter.target}
            title={chapter.targetTitle}
            text={chapter.targetText ?? ""}
            revealAt={revealAt}
            t={t}
          />
          <div
            style={{
              position: "absolute",
              left: R.window.x + R.window.width / 2,
              top: 34,
              transform: "translateX(-50%)",
              display: "flex",
              alignItems: "center",
              gap: 10,
              padding: "8px 16px",
              borderRadius: 999,
              background: "rgba(52,211,153,0.12)",
              border: "1px solid rgba(52,211,153,0.35)",
              color: R.accent,
              fontSize: 15,
              letterSpacing: 0.6,
              whiteSpace: "nowrap",
              opacity: targetLabelOpacity,
            }}
          >
            <span style={{ width: 7, height: 7, borderRadius: 4, background: R.accent }} />
            粘贴目标 · {chapter.target === "chat" ? "聊天窗口" : "终端"}
          </div>
        </>
      )}

      {/* 宿主窗口 */}
      <div
        style={{
          position: "absolute",
          left: R.window.x,
          top: R.window.y,
          width: R.window.width,
          height: R.window.height,
          borderRadius: 18,
          overflow: "hidden",
          opacity: winOpacity,
          transform: `translate(${shiftX}px, ${winY + shiftY}px) scale(${winScale * z})`,
          transformOrigin: `${(originXPx / R.window.width) * 100}% ${(originYPx / R.window.height) * 100}%`,
          boxShadow: "0 40px 110px rgba(0,0,0,0.62), 0 0 0 1px rgba(255,255,255,0.09)",
          background: "#f7f8fa",
        }}
      >
        <div style={{ width: "100%", height: "100%" }}>
          <OffthreadVideo
            src={staticFile(`rec/${take.id}.mp4`)}
            muted
            style={{ width: "100%", height: "100%", display: "block" }}
          />
          {(t <= pasteAt || !hasTarget) && (
            <Cursor
              actions={take.actions}
              t={t}
              videoWidth={take.width}
              videoHeight={take.height}
              containerWidth={R.window.width}
              containerHeight={R.window.height}
            />
          )}
        </div>
        {/* 顶部高光，避免窗口边缘发死 */}
        <div
          style={{
            position: "absolute",
            inset: 0,
            pointerEvents: "none",
            borderRadius: 18,
            boxShadow: "inset 0 1px 0 rgba(255,255,255,0.55)",
          }}
        />
      </div>

      {/* 左侧章节栏 */}
      <div style={{ position: "absolute", left: R.panel.x, top: 150, width: R.panel.width }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 26 }}>
          <div style={{ width: 26, height: 2, background: R.accent }} />
          <span style={{ fontSize: 15, letterSpacing: 2.6, color: R.text3, fontWeight: 600 }}>
            SNAP MEMO
          </span>
        </div>

        <div
          style={{
            fontFamily: R.mono,
            fontSize: 88,
            lineHeight: 1,
            fontWeight: 700,
            color: "rgba(52,211,153,0.22)",
            letterSpacing: -3,
            marginBottom: 6,
          }}
        >
          {chapter.index}
        </div>

        <div style={{ fontSize: 40, fontWeight: 700, color: R.text, letterSpacing: 0.5 }}>
          {chapter.title}
        </div>
        <div style={{ fontSize: 19, color: R.accent, marginTop: 10, fontWeight: 500 }}>{chapter.lead}</div>

        <div style={{ marginTop: 34, display: "flex", flexDirection: "column", gap: 15 }}>
          {chapter.bullets.map((b) => (
            <div key={b} style={{ display: "flex", gap: 11, alignItems: "flex-start" }}>
              <div
                style={{
                  width: 6,
                  height: 6,
                  borderRadius: 3,
                  background: R.accent,
                  marginTop: 9,
                  flexShrink: 0,
                }}
              />
              <div style={{ fontSize: 17, lineHeight: 1.55, color: R.text2 }}>{b}</div>
            </div>
          ))}
        </div>

        {/* 章节进度点 */}
        <div style={{ display: "flex", gap: 8, marginTop: 46 }}>
          {["01", "02", "03", "04", "05"].map((n) => (
            <div
              key={n}
              style={{
                width: n === chapter.index ? 26 : 8,
                height: 8,
                borderRadius: 4,
                background: n === chapter.index ? R.accent : "rgba(255,255,255,0.16)",
              }}
            />
          ))}
        </div>
      </div>

      {/* 底部字幕 */}
      <div
        style={{
          position: "absolute",
          left: R.window.x,
          top: R.captionY - 26,
          width: R.window.width,
          display: "flex",
          justifyContent: "center",
          opacity: captionOpacity,
        }}
      >
        <div
          style={{
            padding: "13px 26px",
            borderRadius: 999,
            background: "rgba(8,14,22,0.72)",
            border: "1px solid rgba(255,255,255,0.08)",
            color: "#e6eef8",
            fontSize: 25,
            lineHeight: 1.2,
            backdropFilter: "blur(8px)",
            whiteSpace: "nowrap",
          }}
        >
          {caption?.text ?? ""}
        </div>
      </div>

      {/* 全局进度线 */}
      <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 3, background: "rgba(255,255,255,0.08)" }}>
        <div style={{ width: `${Math.min(1, Math.max(0, progress)) * 100}%`, height: "100%", background: R.accent }} />
      </div>

      {/* 左下角水印 */}
      <div
        style={{
          position: "absolute",
          left: 84,
          bottom: 46,
          fontSize: 13,
          letterSpacing: 1.6,
          color: "rgba(255,255,255,0.28)",
          fontFamily: R.mono,
        }}
      >
        ZTOOLS · SNAP MEMO
      </div>

      {/* 目标窗口停留的尾部提示：贴在目标窗口右下角的轻量角标 */}
      {hasTarget && (
        <div
          style={{
            position: "absolute",
            left: R.window.x + R.window.width - 24,
            top: R.window.y + 76,
            transform: "translateX(-100%)",
            display: "flex",
            alignItems: "center",
            gap: 8,
            padding: "8px 14px",
            borderRadius: 8,
            background: "rgba(8,14,22,0.78)",
            border: "1px solid rgba(52,211,153,0.35)",
            color: R.accent,
            fontSize: 14,
            fontFamily: R.mono,
            opacity: interpolate(t, [pasteAt + 0.8, pasteAt + 1.1], [0, 1], {
              extrapolateLeft: "clamp",
              extrapolateRight: "clamp",
            }),
          }}
        >
          <span style={{ fontSize: 15 }}>✓</span>
          {chapter.target === "chat" ? "已粘贴到聊天窗口" : "已粘贴到终端"}
        </div>
      )}
    </AbsoluteFill>
  );
};
