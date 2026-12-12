import React from "react";
import { AbsoluteFill, Easing, interpolate, spring, useCurrentFrame, useVideoConfig } from "remotion";
import { HostHeader, WindowChrome, Desktop } from "../components/host";
import { GroupBar, HintBar, MemoCard, SmPanel, SmTitlebar, type GroupChip, type MemoCardSpec } from "../components/smpanel";
import { FONT_MONO, FONT_UI, HOST, SCENES, SM } from "../tokens";

const GROUPS: GroupChip[] = [
  { name: "全部", count: 7, color: "none" },
  { name: "工作", count: 3, color: "#4263eb" },
  { name: "账号", count: 1, color: "#e8590c" },
  { name: "日常", count: 1, color: "#2f9e68" },
];

const TEMPLATE_CARD: MemoCardSpec = {
  title: "今日工作总结模板",
  titleIcon: "🕐",
  trigger: "z/",
  selected: true,
  lines: [
    <span key="a">2026-12-11 星期五 工作总结：</span>,
    <span key="b">1.</span>,
    <span key="c">2.</span>,
    <span key="d">
      明日计划（<span style={{ background: SM.highlight, borderRadius: 3, color: SM.highlightText, padding: "0 4px" }}>2026-12-12</span>）：
    </span>,
    <span key="e">-</span>,
  ],
  footerTags: [
    { icon: "■", text: "工作", kind: "group" },
    { icon: "#", text: "模板", kind: "tag" },
  ],
};

const EXPRESS_CARD: MemoCardSpec = {
  lines: [<span key="a">026121000874</span>, <span key="b">2026-12-10 16:28</span>, <span key="c">无线蓝牙键盘、高清钢化膜</span>],
  arrow: true,
};

const PHONE_CARD: MemoCardSpec = {
  lines: [
    <span key="a">
      <span style={{ background: SM.highlight, borderRadius: 3, color: SM.highlightText, padding: "0 4px" }}>138XXXX6678</span>
    </span>,
    <span key="b" style={{ color: SM.text2 }}>
      谁不想去四川省成都市武侯区天府大道 123 号天府软件园 A 区 8 栋送外卖…
    </span>,
  ],
  arrow: true,
};

const CODE_CARD: MemoCardSpec = {
  lines: [
    <span key="lang" style={{ color: SM.text3, fontSize: 12 }}>
      JavaScript
    </span>,
    <span key="code" style={{ fontFamily: FONT_MONO, fontSize: 13 }}>
      <span style={{ color: "#7048e8" }}>function</span> <span style={{ color: "#1c7ed6" }}>init</span>
      <span style={{ color: SM.text }}>() {"{"}</span>
    </span>,
    <span key="code2" style={{ fontFamily: FONT_MONO, fontSize: 13 }}>
      <span style={{ color: "#7048e8" }}> state</span>.<span style={{ color: "#1c7ed6" }}>getData</span>();
    </span>,
  ],
  arrow: true,
};

/** 拼音过滤动画所用的卡片序列 */
const FILTERED_CARDS = [TEMPLATE_CARD, EXPRESS_CARD, PHONE_CARD, CODE_CARD];

/**
 * 场景 3（真实样式版）：宿主回车后进入插件 —— 标题栏被插件接管
 * （logo + 速贴备忘 + 「备忘×」胶囊 + 大字搜索框），下方是分组行与富内容卡片。
 * 输入 shouhuo / 账户 演示检索过滤与高亮。
 */
export const SearchScene: React.FC = () => {
  const frame = useCurrentFrame();
  const { fps } = useVideoConfig();
  const D = SCENES.search;

  const winSpring = spring({ frame: frame - 8, fps, config: { damping: 200, mass: 0.9 } });
  const winY = interpolate(winSpring, [0, 1], [120, 0]);

  // 阶段1：默认列表（全部 7 条，展示 4 条）0-70
  // 阶段2：点击搜索，输入 "zj"（总结首字母）-> 过滤出模板卡 70-150
  // 阶段3：清空，输入 "yinhang"-> 无结果回退演示按键提示 150-270
  const typingAt = 80;
  const query = "zj";
  const typedCount = Math.min(query.length, Math.max(0, Math.floor((frame - typingAt) * 0.3)));
  const typedText = query.slice(0, typedCount);
  const filtered = typedCount >= query.length && frame < typingAt + 90;

  const caretOn = (frame >= 60 && frame < typingAt) || (frame >= typingAt && typedCount < query.length);

  const visibleCards = filtered ? [TEMPLATE_CARD] : FILTERED_CARDS;

  const winScale = interpolate(frame, [D - 16, D], [1, 0.985], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

  return (
    <AbsoluteFill>
      <Desktop>
        <AbsoluteFill style={{ alignItems: "center", justifyContent: "center", paddingBottom: 90 }}>
          <div style={{ transform: `translateY(${winY}px) scale(${winScale})` }}>
            <WindowChrome width={HOST.width} height={HOST.defaultHeight}>
              <SmTitlebar search={typedText} caretOn={caretOn} />
              <div style={{ height: HOST.defaultHeight - HOST.headerHeight }}>
                <SmPanel width="100%" height="100%">
                  <GroupBar groups={GROUPS} active={filtered ? "工作" : "全部"} />
                  <div style={{ flex: 1, overflow: "hidden", paddingTop: 2 }}>
                    {visibleCards.map((c, i) => (
                      <MemoCard key={i} spec={{ ...c, selected: filtered ? true : c.selected }} />
                    ))}
                    {filtered && (
                      <div
                        style={{
                          textAlign: "center",
                          fontSize: 12,
                          color: SM.text3,
                          fontFamily: FONT_UI,
                          marginTop: 6,
                        }}
                      >
                        首字母「zj」命中「总结」 · 拼音 / OCR 文字均可检索
                      </div>
                    )}
                  </div>
                  <HintBar />
                </SmPanel>
              </div>
            </WindowChrome>
          </div>

          <Caption frame={frame} typingAt={typingAt} filteredAt={typingAt + 26} />
        </AbsoluteFill>
      </Desktop>
    </AbsoluteFill>
  );
};

const Caption: React.FC<{ frame: number; typingAt: number; filteredAt: number }> = ({ frame, typingAt, filteredAt }) => {
  let text = "";
  if (frame < 60) text = "已进入插件：标题栏切换为「速贴备忘」，搜索框直达";
  else if (frame < typingAt) text = "点击搜索框，直接输入即可检索";
  else if (frame < filteredAt) text = "输入 zj —— 全拼、首字母都能命中";
  else if (frame < typingAt + 96) text = "标题、正文、标签、OCR 文字全参与检索";
  return (
    <div style={{ position: "absolute", bottom: 96, left: 0, right: 0, textAlign: "center" }}>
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
