import React from "react";
import { Composition, Sequence } from "remotion";
import { FPS, SCENES, TOTAL_FRAMES, VIDEO } from "./tokens";
import { IntroScene } from "./scenes/Intro";
import { HostScene } from "./scenes/HostFlow";
import { SearchScene } from "./scenes/SearchPanel";
import { PasteScene } from "./scenes/PasteFlow";
import { QuickPasteScene } from "./scenes/QuickPaste";
import { PlaceholderScene } from "./scenes/Placeholder";
import { OutroScene } from "./scenes/Outro";
import { SnapMemoRealTutorial, REAL_TOTAL_FRAMES } from "./real/RealTutorial";
import { R } from "./real/theme";

/**
 * 速贴备忘 snap-memo · 使用教程
 * 完整流程：片头 -> Alt+Z 呼出 ZTools 主窗口 -> 回车进入插件 -> 插件面板演示 ->
 * 回车即贴 / 序号快贴 / 智能片段 / 占位符 -> 片尾
 * 全程保留 ZTools 宿主窗口外框（800x600 无边框圆角 + 58px 顶栏）。
 */
export const SnapMemoTutorial: React.FC = () => {
  let cursor = 0;
  const seq = (name: keyof typeof SCENES, node: React.ReactNode) => {
    const start = cursor;
    cursor += SCENES[name];
    return <Sequence from={start} durationInFrames={SCENES[name]}>{node}</Sequence>;
  };

  return (
    <>
      {seq("intro", <IntroScene />)}
      {seq("host", <HostScene />)}
      {seq("search", <SearchScene />)}
      {seq("paste", <PasteScene />)}
      {seq("quickpaste", <QuickPasteScene />)}
      {seq("placeholder", <PlaceholderScene />)}
      {seq("outro", <OutroScene />)}
    </>
  );
};

export const RemotionRoot: React.FC = () => {
  return (
    <>
      <Composition
        id="SnapMemoTutorial"
        component={SnapMemoTutorial}
        durationInFrames={TOTAL_FRAMES}
        fps={FPS}
        width={VIDEO.width}
        height={VIDEO.height}
      />
      <Composition
        id="SnapMemoRealTutorial"
        component={SnapMemoRealTutorial}
        durationInFrames={REAL_TOTAL_FRAMES}
        fps={R.fps}
        width={R.width}
        height={R.height}
      />
    </>
  );
};
