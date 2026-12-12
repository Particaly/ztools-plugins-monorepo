import React from "react";
import { FONT_UI, HOST } from "../tokens";

/** 主搜索聚合页的一行结果（复刻 MainPushList.vue：20px 图标 + 13px 标题 + 11px 副标题） */
export const HostResultRow: React.FC<{
  icon: React.ReactNode;
  title: React.ReactNode;
  desc?: string;
  badge?: string;
  selected?: boolean;
}> = ({ icon, title, desc, badge, selected }) => (
  <div
    style={{
      display: "flex",
      alignItems: "center",
      gap: 10,
      padding: "5px 12px",
      borderRadius: 6,
      background: selected ? "rgba(52,211,153,0.13)" : "transparent",
    }}
  >
    <div style={{ width: 20, height: 20, display: "flex", alignItems: "center", justifyContent: "center", flexShrink: 0 }}>
      {icon}
    </div>
    <div style={{ flex: 1, minWidth: 0 }}>
      <div
        style={{
          fontSize: 13,
          fontWeight: 500,
          color: HOST.dark.text,
          fontFamily: FONT_UI,
          lineHeight: "20px",
          whiteSpace: "nowrap",
        }}
      >
        {title}
      </div>
      {desc && (
        <div
          style={{
            fontSize: 11,
            color: HOST.dark.textSecondary,
            fontFamily: FONT_UI,
            lineHeight: "16px",
            whiteSpace: "nowrap",
          }}
        >
          {desc}
        </div>
      )}
    </div>
    {badge && (
      <span
        style={{
          fontSize: 11,
          color: HOST.dark.textSecondary,
          fontFamily: FONT_UI,
          flexShrink: 0,
        }}
      >
        {badge}
      </span>
    )}
  </div>
);

/** 段落分节标题（复刻 section-title） */
export const SectionTitle: React.FC<{ text: string }> = ({ text }) => (
  <div
    style={{
      fontSize: 11,
      color: HOST.dark.textSecondary,
      fontFamily: FONT_UI,
      fontWeight: 600,
      padding: "8px 12px 4px",
      letterSpacing: 0.5,
    }}
  >
    {text}
  </div>
);
