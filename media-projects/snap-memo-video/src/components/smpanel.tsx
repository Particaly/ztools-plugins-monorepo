import React from "react";
import { interpolate, useCurrentFrame } from "remotion";
import { FONT_MONO, FONT_UI, HOST, SM } from "../tokens";
import { staticFile, Img } from "remotion";

/** 键帽（浅色主题：白底细边框小方块，与真实截图一致） */
export const LightKeycap: React.FC<{ children: React.ReactNode; size?: number }> = ({
  children,
  size = 12,
}) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: size * 1.8,
      height: size * 1.5,
      padding: `0 ${size * 0.35}px`,
      borderRadius: 4,
      background: "#ffffff",
      border: "1px solid #d8d9e0",
      borderBottomWidth: 2,
      color: "#5f6368",
      fontFamily: FONT_UI,
      fontSize: size,
      fontWeight: 500,
      lineHeight: 1,
    }}
  >
    {children}
  </span>
);

/**
 * 插件模式下的宿主标题栏（真实样式）：插件 logo + 名称 + 「备忘 ×」胶囊 + 大字搜索框 + 右侧 logo 角标。
 * 这正是 ZTools 插件接管顶栏（subInput）后的样子。
 */
export const SmTitlebar: React.FC<{
  search: string;
  caretOn?: boolean;
  placeholder?: string;
  tag?: string;
}> = ({ search, caretOn, placeholder = "搜索备忘", tag = "备忘" }) => {
  const frame = useCurrentFrame();
  const on = caretOn && Math.floor(frame / 8) % 2 === 0;
  return (
    <div
      style={{
        height: HOST.headerHeight,
        display: "flex",
        alignItems: "center",
        gap: 10,
        padding: "0 14px",
        background: SM.bg,
        borderBottom: `1px solid ${SM.border}`,
        flexShrink: 0,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
        <Img
          src={staticFile("logo.png")}
          style={{ width: 26, height: 26, borderRadius: 6, objectFit: "contain" }}
        />
        <span
          style={{
            fontSize: 17,
            fontWeight: 700,
            color: SM.text,
            fontFamily: FONT_UI,
            whiteSpace: "nowrap",
          }}
        >
          速贴备忘
        </span>
        <span
          style={{
            display: "inline-flex",
            alignItems: "center",
            gap: 6,
            fontSize: 13,
            color: SM.text2,
            background: SM.surface2,
            borderRadius: 13,
            padding: "4px 10px",
            fontFamily: FONT_UI,
          }}
        >
          {tag}
          <span style={{ color: SM.text3, fontSize: 14 }}>×</span>
        </span>
      </div>
      {/* 大字搜索框（无边框，直接是标题栏一部分） */}
      <div style={{ flex: 1, display: "flex", alignItems: "center", marginLeft: 12, minWidth: 0 }}>
        {!search && (
          <span
            style={{
              fontSize: 24,
              fontWeight: 400,
              color: "#b9bdc4",
              fontFamily: FONT_UI,
              whiteSpace: "nowrap",
            }}
          >
            {placeholder}
          </span>
        )}
        <span
          style={{
            fontSize: 24,
            color: SM.text,
            fontFamily: FONT_UI,
            whiteSpace: "pre",
            overflow: "hidden",
          }}
        >
          {search}
        </span>
        {caretOn && (
          <span
            style={{
              width: 2,
              height: 26,
              background: SM.accent,
              opacity: on ? 1 : 0,
              marginLeft: 1,
              borderRadius: 1,
              display: "inline-block",
            }}
          />
        )}
      </div>
      <Img
        src={staticFile("logo.png")}
        style={{ width: 30, height: 30, borderRadius: 8, objectFit: "contain", flexShrink: 0 }}
      />
    </div>
  );
};

export interface GroupChip {
  name: string;
  count: number;
  color: string; // 圆点颜色；"none" 表示无圆点
}

/** 分组行（真实样式：白底、圆点 + 名称 + 灰色计数，右侧黑色圆形 + 与 ⋯） */
export const GroupBar: React.FC<{ groups: GroupChip[]; active: string }> = ({ groups, active }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 22,
      padding: "10px 16px",
      background: SM.bg,
      flexShrink: 0,
    }}
  >
    {groups.map((g) => {
      const isActive = g.name === active;
      return (
        <div key={g.name} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {g.color !== "none" && (
            <span style={{ width: 8, height: 8, borderRadius: "50%", background: g.color }} />
          )}
          <span
            style={{
              fontSize: 14,
              fontFamily: FONT_UI,
              fontWeight: isActive ? 700 : 400,
              color: isActive ? SM.text : SM.text2,
            }}
          >
            {g.name}
          </span>
          <span style={{ fontSize: 13, color: SM.text3, fontFamily: FONT_UI }}>{g.count}</span>
        </div>
      );
    })}
    <div style={{ flex: 1 }} />
    <div
      style={{
        width: 26,
        height: 26,
        borderRadius: "50%",
        background: "#1f1f23",
        color: "#fff",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        fontSize: 16,
        fontWeight: 600,
      }}
    >
      +
    </div>
    <span style={{ color: SM.text3, fontSize: 16, letterSpacing: 2 }}>⋯</span>
  </div>
);

/** 占位符/行号紫色小圆角标 (n) */
export const StepBadge: React.FC<{ n: number; offset?: [number, number] }> = ({ n, offset }) => (
  <span
    style={{
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 16,
      height: 16,
      borderRadius: 4,
      background: "#ece9fb",
      border: "1px solid #c9c1f0",
      color: SM.accent,
      fontSize: 10,
      fontWeight: 700,
      fontFamily: FONT_UI,
      padding: "0 3px",
      position: offset ? "absolute" : undefined,
      left: offset?.[0],
      top: offset?.[1],
    }}
  >
    {n}
  </span>
);

/** Alt 序号角标（真实截图：卡片右上角紫色圆角数字，按住 Alt 时出现） */
export const QuickBadge: React.FC<{ label: string }> = ({ label }) => (
  <span
    style={{
      position: "absolute",
      right: 10,
      top: 8,
      display: "inline-flex",
      alignItems: "center",
      justifyContent: "center",
      minWidth: 18,
      height: 18,
      borderRadius: 5,
      background: SM.quickBadge,
      color: "#fff",
      fontSize: 11,
      fontWeight: 700,
      fontFamily: FONT_UI,
    }}
  >
    {label}
  </span>
);

export interface MemoCardSpec {
  title?: string;
  titleIcon?: string; // 标题左侧小图标（如 🕐）
  trigger?: string; // 触发词徽章（如 "z/"）
  lines?: React.ReactNode[]; // 正文多行
  footerTags?: Array<{ icon?: string; text: string; kind: "group" | "tag" }>;
  arrow?: boolean;
  quickKey?: string; // Alt 序号
  selected?: boolean;
}

/** 富内容备忘卡片（真实样式：大圆角卡，选中时淡紫底 + 紫边框） */
export const MemoCard: React.FC<{ spec: MemoCardSpec }> = ({ spec }) => (
  <div
    style={{
      position: "relative",
      margin: "0 12px 10px",
      padding: "14px 16px",
      borderRadius: 12,
      background: spec.selected ? SM.selectBg : SM.bg,
      border: `1.5px solid ${spec.selected ? SM.selectBorder : SM.border}`,
      flexShrink: 0,
    }}
  >
    {spec.title && (
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        {spec.titleIcon && <span style={{ fontSize: 14, color: SM.text2 }}>{spec.titleIcon}</span>}
        <span
          style={{
            fontSize: 16,
            fontWeight: 700,
            color: SM.text,
            fontFamily: FONT_UI,
          }}
        >
          {spec.title}
        </span>
        {spec.trigger && (
          <span
            style={{
              fontSize: 11,
              color: SM.text2,
              background: SM.surface2,
              border: `1px solid ${SM.border}`,
              borderRadius: 5,
              padding: "1px 7px",
              fontFamily: FONT_MONO,
            }}
          >
            {spec.trigger}
          </span>
        )}
      </div>
    )}
    {spec.lines && spec.lines.map((l, i) => (
      <div
        key={i}
        style={{
          fontSize: 14,
          color: SM.text,
          fontFamily: FONT_UI,
          lineHeight: "24px",
          display: "flex",
          alignItems: "center",
          gap: 6,
          whiteSpace: "nowrap",
          overflow: "hidden",
        }}
      >
        {l}
      </div>
    ))}
    {spec.footerTags && (
      <div style={{ display: "flex", alignItems: "center", gap: 10, marginTop: 10 }}>
        {spec.footerTags.map((t, i) => (
          <span
            key={i}
            style={{
              display: "inline-flex",
              alignItems: "center",
              gap: 4,
              fontSize: 12,
              fontFamily: FONT_UI,
              color: t.kind === "group" ? "#4263eb" : SM.text2,
            }}
          >
            {t.icon}
            {t.text}
          </span>
        ))}
      </div>
    )}
    {spec.arrow && (
      <span
        style={{
          position: "absolute",
          right: 12,
          top: "50%",
          transform: "translateY(-50%)",
          color: SM.text3,
          fontSize: 16,
        }}
      >
        ›
      </span>
    )}
    {spec.quickKey && <QuickBadge label={spec.quickKey} />}
  </div>
);

/** 底部快捷键提示条（真实样式：↑↓选择 / ⏎粘贴 / Alt 序号快贴 / Ctrl+N 新建 / Ctrl+A 多选 / Ctrl+⇧+D 创建副本 / F1 快捷键） */
export const HintBar: React.FC = () => {
  const items: Array<[string[], string]> = [
    [["↑↓"], "选择"],
    [["⏎"], "粘贴"],
    [["Alt"], "序号快贴"],
    [["Ctrl+N"], "新建"],
    [["Ctrl+A"], "多选"],
    [["Ctrl+⇧+D"], "创建副本"],
    [["F1"], "快捷键"],
  ];
  return (
    <div
      style={{
        height: 40,
        borderTop: `1px solid ${SM.border}`,
        display: "flex",
        alignItems: "center",
        gap: 18,
        padding: "0 14px",
        background: SM.bg,
        flexShrink: 0,
      }}
    >
      {items.map(([keys, label]) => (
        <div key={label} style={{ display: "flex", alignItems: "center", gap: 6 }}>
          {keys.map((k, i) => (
            <React.Fragment key={i}>
              {i > 0 && <span style={{ fontSize: 11, color: SM.text3 }}>+</span>}
              <LightKeycap size={11}>{k}</LightKeycap>
            </React.Fragment>
          ))}
          <span style={{ fontSize: 12, color: SM.text2, fontFamily: FONT_UI }}>{label}</span>
        </div>
      ))}
    </div>
  );
};

/** 插件面板容器（浅色） */
export const SmPanel: React.FC<{
  width: number | string;
  height: number | string;
  children: React.ReactNode;
}> = ({ width, height, children }) => (
  <div
    style={{
      width,
      height,
      background: SM.bg,
      display: "flex",
      flexDirection: "column",
      overflow: "hidden",
    }}
  >
    {children}
  </div>
);

/** 代码块卡片内的「点击复制」紫色按钮 */
export const ClickCopyTag: React.FC = () => (
  <span
    style={{
      position: "absolute",
      right: 14,
      top: 34,
      fontSize: 12,
      color: SM.accent,
      fontFamily: FONT_UI,
      fontWeight: 600,
    }}
  >
    点击复制
  </span>
);
