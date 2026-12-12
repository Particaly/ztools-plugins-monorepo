import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { HostHeader, HotkeyHint, WindowChrome, Desktop } from "../components/host";
import { HostResultRow, SectionTitle } from "../components/hostresults";
import { FONT_UI, HOST, SCENES } from "../tokens";

const QUERY = "备忘";

/**
 * 场景 2：Alt+Z 呼出 ZTools 主窗口 -> 输入「备忘」-> 聚合结果出现速贴备忘 -> 回车进入插件
 * 完整宿主外框：800x600 圆角窗口、58px 顶栏、搜索结果列表。
 */
export const HostScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();


  // 窗口呼出：从中心下方弹入
  const winSpring = spring({ frame: frame - 14, fps, config: { damping: 200, mass: 0.9 } });
  const winY = interpolate(winSpring, [0, 1], [140, 0]);
  const winScale = interpolate(winSpring, [0, 1], [0.92, 1]);

  // 时间轴（相对本场景）
  const typingStart = 36;
  const typed = Math.min(
    QUERY.length,
    Math.max(0, Math.floor((frame - typingStart) * 0.32)),
  ).toString();
  const typedText = QUERY.slice(0, Number(typed) || 0);
  const caretOn = frame >= typingStart && frame < typingStart + 30;

  const resultsAt = typingStart + 32; // 输入完出现结果
  const enterAt = resultsAt + 60; // 回车进插件

  const resultsOpacity = interpolate(frame, [resultsAt, resultsAt + 10], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  // 回车后窗口向下收起（交接给插件窗口）
  const exitProgress = interpolate(frame, [enterAt, enterAt + 14], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
    easing: Easing.in(Easing.cubic),
  });

  return (
    <AbsoluteFill>
      <Desktop>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 90 }}>
        <div
          style={{
            transform: `translateY(${winY + exitProgress * 260}px) scale(${winScale - exitProgress * 0.04})`,
            opacity: 1 - exitProgress,
          }}
        >
          <WindowChrome width={HOST.width} height={HOST.defaultHeight}>
            <HostHeader
              mode="input"
              typedText={typedText}
              placeholder="搜索，或输入命令"
              caretOn={caretOn}
            />
            {/* 搜索结果区 */}
            <div style={{ height: HOST.resultsHeight, overflow: "hidden", opacity: resultsOpacity }}>
              {typedText.length > 0 && (
                <>
                  <SectionTitle text="最佳匹配" />
                  <HostResultRow
                    selected
                    icon={
                      <div
                        style={{
                          width: 20,
                          height: 20,
                          borderRadius: 5,
                          background: "#4f6ef7",
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          color: "#fff",
                          fontSize: 11,
                        }}
                      >
                        贴
                      </div>
                    }
                    title={
                      <>
                        <span style={{ color: HOST.dark.highlight, fontWeight: 600 }}>备忘</span>
                        —速贴备忘
                      </>
                    }
                    desc="打开速贴备忘，搜索后回车直接粘贴到当前应用"
                    badge="Enter"
                  />
                  <SectionTitle text="其他操作" />
                  <HostResultRow
                    icon={<span style={{ fontSize: 15 }}>➕</span>}
                    title="新建备忘（自动预填剪贴板）"
                    desc="速贴备忘"
                  />
                  <HostResultRow
                    icon={<span style={{ fontSize: 15 }}>📋</span>}
                    title="存为备忘"
                    desc="把选中的文本保存为备忘"
                  />
                </>
              )}
            </div>
            {/* 底部状态栏 */}
            <div
              style={{
                height: HOST.defaultHeight - HOST.headerHeight - HOST.resultsHeight,
                borderTop: `1px solid ${HOST.dark.divider}`,
                display: "flex",
                alignItems: "center",
                padding: "0 14px",
                gap: 14,
                flexShrink: 0,
              }}
            >
              <span style={{ fontSize: 12, color: HOST.dark.textSecondary, fontFamily: FONT_UI }}>
                ↑↓ 选择
              </span>
              <span style={{ fontSize: 12, color: HOST.dark.textSecondary, fontFamily: FONT_UI }}>
                Enter 打开
              </span>
              <span style={{ fontSize: 12, color: HOST.dark.textSecondary, fontFamily: FONT_UI }}>
                Esc 退出
              </span>
            </div>
          </WindowChrome>
        </div>

        {/* 呼出快捷键提示 */}
        {frame < 46 && (
          <HotkeyHint keys={["Alt", "Z"]} label="呼出 ZTools" x={810} y={190} />
        )}

        {/* 步骤字幕 */}
        <StepCaption
          frame={frame}
          enterAt={enterAt}
          typingStart={typingStart}
          resultsAt={resultsAt}
        />
        </AbsoluteFill>
      </Desktop>
    </AbsoluteFill>
  );
};

const StepCaption: React.FC<{ frame: number; enterAt: number; typingStart: number; resultsAt: number }> = ({
  frame,
  enterAt,
  typingStart,
  resultsAt,
}) => {
  let text = "";
  if (frame < typingStart) text = "在任意应用中按 Alt + Z 呼出 ZTools";
  else if (frame < resultsAt) text = "输入「备忘」";
  else if (frame < enterAt) text = "找到速贴备忘，按 Enter 打开";
  else text = "";
  return (
    <div
      style={{
        position: "absolute",
        bottom: 96,
        left: 0,
        right: 0,
        textAlign: "center",
      }}
    >
      <span
        style={{
          fontSize: 26,
          color: "#eef1f6",
          fontFamily: FONT_UI,
          fontWeight: 600,
          background: "rgba(12,16,26,0.72)",
          borderRadius: 12,
          padding: "10px 26px",
          backdropFilter: "blur(6px)",
          display: text ? "inline-block" : "none",
        }}
      >
        {text}
      </span>
    </div>
  );
};
