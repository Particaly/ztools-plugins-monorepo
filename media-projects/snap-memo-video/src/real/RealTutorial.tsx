/**
 * 真机录制版教程：片头 → 5 个章节 → 片尾。
 * 章节长度由录屏时长决定，粘贴类章节额外留出目标窗口的展示时间。
 */
import React from "react";
import { Sequence, interpolate, useCurrentFrame, useVideoConfig } from "remotion";
import { CHAPTERS, chapterSeconds, takeOf } from "./chapters";
import { IntroReal } from "./IntroReal";
import { OutroReal } from "./OutroReal";
import { TakeScene } from "./TakeScene";
import { R } from "./theme";

const INTRO_SECONDS = 4;
const OUTRO_SECONDS = 5;

/**
 * 段落之间做一次「压黑」转场：尾部 7 帧淡出、头部 9 帧淡入。
 * 章节之间是硬切，不加这层会显得突兀。
 */
const SceneFade: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const frame = useCurrentFrame();
  const { durationInFrames } = useVideoConfig();
  const opacity = interpolate(
    frame,
    [0, 9, Math.max(10, durationInFrames - 7), durationInFrames - 1],
    [0, 1, 1, 0],
    { extrapolateLeft: "clamp", extrapolateRight: "clamp" },
  );
  return <div style={{ position: "absolute", inset: 0, opacity }}>{children}</div>;
};

/** 时间轴：返回每段的起始帧与长度，供渲染与 Root 共用。 */
function buildTimeline() {
  const items: { from: number; frames: number; node: React.ReactNode }[] = [];
  let cursor = 0;
  const introFrames = INTRO_SECONDS * R.fps;
  items.push({ from: cursor, frames: introFrames, node: <IntroReal /> });
  cursor += introFrames;

  const total =
    introFrames +
    OUTRO_SECONDS * R.fps +
    CHAPTERS.reduce((sum, c) => sum + Math.round(chapterSeconds(c) * R.fps), 0);

  for (const chapter of CHAPTERS) {
    const frames = Math.round(chapterSeconds(chapter) * R.fps);
    const take = takeOf(chapter.takeId);
    items.push({
      from: cursor,
      frames,
      node: <TakeScene chapter={chapter} take={take} globalStart={cursor} totalFrames={total} />,
    });
    cursor += frames;
  }

  const outroFrames = OUTRO_SECONDS * R.fps;
  items.push({ from: cursor, frames: outroFrames, node: <OutroReal /> });
  cursor += outroFrames;

  return { items, total: cursor };
}

export const REAL_TIMELINE = buildTimeline();

export const SnapMemoRealTutorial: React.FC = () => {
  return (
    <>
      {REAL_TIMELINE.items.map((item, i) => (
        <Sequence key={i} from={item.from} durationInFrames={item.frames}>
          <SceneFade>{item.node}</SceneFade>
        </Sequence>
      ))}
    </>
  );
};

/** 供 Root 注册使用的总帧数。 */
export const REAL_TOTAL_FRAMES = REAL_TIMELINE.total;
