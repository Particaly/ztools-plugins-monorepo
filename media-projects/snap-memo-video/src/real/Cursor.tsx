/**
 * 录制画面里的光标与点击波纹。
 * 坐标来自 meta.json 的 actions（录制视频像素空间），这里负责：
 *  1. 按 take.width/height → containerWidth/Height 换算到容器空间（OffthreadVideo 被缩放进容器）；
 *  2. 按时间插值；窗口缩放与位移由父级容器统一处理。
 */
import React from "react";
import { interpolate } from "remotion";
import type { TakeAction } from "./chapters";

const easeOut = (t: number) => 1 - Math.pow(1 - t, 3);

interface Props {
  actions: TakeAction[];
  /** 当前时间（秒，相对 take 开始） */
  t: number;
  /** 录制视频的像素宽高（actions 坐标所在空间，如 1200x957） */
  videoWidth: number;
  videoHeight: number;
  /** 容器（显示录制视频的元素）的实际像素宽高（如 Remotion 布局里的 1080x860） */
  containerWidth: number;
  containerHeight: number;
}

/**
 * 把录制空间坐标换算到容器空间。
 * actions 坐标是录制视频的像素（1200x957），而 OffthreadVideo 在布局里被缩放进容器
 * （1080x860）；不换算的话光标会整体向右下漂移约 11%，悬停片段时压不住目标。
 */
const toContainer = (
  a: { x?: number; y?: number },
  vw: number,
  vh: number,
  cw: number,
  ch: number,
) => ({
  x: ((a.x ?? 0) / vw) * cw,
  y: ((a.y ?? 0) / vh) * ch,
});

/** 光标箭头 + 点击波纹。 */
export const Cursor: React.FC<Props> = ({ actions, t, videoWidth, videoHeight, containerWidth, containerHeight }) => {
  const moves = actions.filter((a) => a.type === "move" && typeof a.x === "number");
  if (!moves.length) return null;

  let cur = moves[0];
  let next: TakeAction | undefined;
  for (let i = 0; i < moves.length; i++) {
    if (moves[i].at <= t) {
      cur = moves[i];
      next = moves[i + 1];
    }
  }

  const curP = toContainer(cur, videoWidth, videoHeight, containerWidth, containerHeight);
  const nextP = next ? toContainer(next, videoWidth, videoHeight, containerWidth, containerHeight) : null;
  let x = curP.x;
  let y = curP.y;
  if (nextP && next && next.at > cur.at) {
    const p = easeOut(Math.min(1, Math.max(0, (t - cur.at) / (next.at - cur.at))));
    x += (nextP.x - x) * p;
    y += (nextP.y - y) * p;
  }

  const opacity = interpolate(t, [0, 0.35], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  const clicks = actions.filter((a) => a.type === "click" && a.at <= t && t - a.at < 0.45);

  return (
    <>
      {clicks.map((c, i) => {
        const p = (t - c.at) / 0.45;
        const cp = toContainer(c, videoWidth, videoHeight, containerWidth, containerHeight);
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: cp.x - 6,
              top: cp.y - 6,
              width: 12 + 54 * p,
              height: 12 + 54 * p,
              marginLeft: -(12 + 54 * p) / 2 + 6,
              marginTop: -(12 + 54 * p) / 2 + 6,
              borderRadius: "50%",
              border: "2px solid rgba(52,211,153,0.9)",
              opacity: 0.7 * (1 - p),
            }}
          />
        );
      })}
      <svg
        width={26}
        height={30}
        viewBox="0 0 26 30"
        style={{
          position: "absolute",
          left: x - 4,
          top: y - 3,
          opacity,
          filter: "drop-shadow(0 3px 6px rgba(0,0,0,0.45))",
          pointerEvents: "none",
        }}
      >
        <path
          d="M3 2 L3 23.5 L9.2 18 L13.1 27 L17.6 25 L13.8 16.2 L21.6 16.2 Z"
          fill="#ffffff"
          stroke="#0b1220"
          strokeWidth={1.6}
          strokeLinejoin="round"
        />
      </svg>
    </>
  );
};
