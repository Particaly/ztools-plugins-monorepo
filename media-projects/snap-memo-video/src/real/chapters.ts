/**
 * 章节数据：把录制的 take 与文案、字幕、目标窗口绑定。
 * 文案按「一屏尽览 → 拼音检索 → 回车即贴 → 序号快贴 → 占位符」递进。
 */
import takesJson from "../data/takes.json";

export interface TakeAction {
  t: number;
  at: number;
  type: string;
  target?: string;
  x?: number;
  y?: number;
  key?: string;
  text?: string;
  mode?: string;
}

export interface Take {
  id: string;
  title: string;
  duration: number;
  width: number;
  height: number;
  header: number;
  fps: number;
  actions: TakeAction[];
}

export const TAKES = takesJson as Take[];

export interface Caption {
  from: number;
  to: number;
  text: string;
}

export interface Zoom {
  from: number;
  to: number;
  scale: number;
  cx: number;
  cy: number;
}

export interface Chapter {
  takeId: string;
  index: string;
  title: string;
  lead: string;
  bullets: string[];
  captions: Caption[];
  /** 粘贴后展示的目标窗口 */
  target?: "chat" | "terminal";
  targetTitle?: string;
  targetText?: string;
  zoom?: Zoom;
}

/** 粘贴后目标窗口的展示时长（秒）。 */
export const TAIL = 2.9;

export const CHAPTERS: Chapter[] = [
  {
    takeId: "01-home",
    index: "01",
    title: "一屏尽览",
    lead: "打开就是全部备忘",
    bullets: ["置顶、分组、标签、触发词", "代码片点击即复制", "敏感内容默认遮罩"],
    captions: [
      { from: 0.2, to: 2.6, text: "所有备忘，一屏尽览" },
      { from: 2.6, to: 4.9, text: "分组、标签、触发词，一眼定位" },
      { from: 4.9, to: 7.0, text: "点一下代码片就复制，不用先选中" },
    ],
    zoom: { from: 4.6, to: 6.9, scale: 1.1, cx: 600, cy: 760 },
  },
  {
    takeId: "02-search",
    index: "02",
    title: "拼音检索",
    lead: "两个字母，直达目标",
    bullets: ["首字母 / 全拼 / 汉字都行", "命中内容与占位符一起高亮", "回车选中第一条"],
    captions: [
      { from: 0.4, to: 1.7, text: "输入拼音首字母" },
      { from: 1.7, to: 3.3, text: "zj → 今日工作总结模板" },
      { from: 3.3, to: 4.4, text: "全拼、汉字、正文关键词都能搜" },
    ],
    zoom: { from: 2.0, to: 4.3, scale: 1.14, cx: 600, cy: 240 },
  },
  {
    takeId: "03-paste",
    index: "03",
    title: "回车即贴",
    lead: "不用复制，不用切窗",
    bullets: ["回车直接粘贴到当前应用", "窗口自动隐藏，焦点回到原处", "地址、话术、模板都适用"],
    captions: [
      { from: 0.2, to: 1.7, text: "输入「地址」，只剩一条结果" },
      { from: 1.7, to: 2.75, text: "选中后按回车" },
      { from: 2.75, to: 4.5, text: "窗口隐藏，内容直接贴进聊天框" },
      { from: 4.5, to: 6.0, text: "地址已粘贴，接着发消息就行" },
    ],
    target: "chat",
    targetTitle: "小助手",
    targetText: "张三，13800000000，浙江省杭州市西湖区示例路 1 号",
  },
  {
    takeId: "04-quick",
    index: "04",
    title: "序号快贴",
    lead: "按住 Alt，片段自动编号",
    bullets: ["每个可复制片段都有编号", "按数字键直接粘贴", "只贴需要的那一小段"],
    captions: [
      { from: 0.2, to: 1.9, text: "按住 Alt，可复制片段自动编号" },
      { from: 1.9, to: 3.5, text: "编号跟着片段走，看准了再按" },
      { from: 3.5, to: 4.35, text: "按 6 → 直接粘贴 git push" },
      { from: 4.35, to: 7.2, text: "片段已贴进终端，回车即可执行" },
    ],
    target: "terminal",
    targetTitle: "Terminal — snap-memo",
    targetText: "git push",
    zoom: { from: 1.0, to: 3.1, scale: 1.12, cx: 600, cy: 590 },
  },
  {
    takeId: "05-fill",
    index: "05",
    title: "占位符",
    lead: "模板自己会填空",
    bullets: ["{date} {time} 自动取当前时间", "{input:姓名} 弹框询问", "确认后按模板生成完整内容"],
    captions: [
      { from: 0.3, to: 1.6, text: "搜索「发货」，命中模板" },
      { from: 1.6, to: 2.7, text: "回车，模板里的占位符开始询问" },
      { from: 2.7, to: 4.8, text: "姓名要弹框输入，日期自动算" },
      { from: 4.8, to: 6.35, text: "输入李雷，回车确认" },
      { from: 6.35, to: 9.5, text: "姓名已替换，内容按模板生成并粘贴" },
    ],
    target: "chat",
    targetTitle: "小助手",
    targetText: "您好，李雷，您的订单已发货，预计 2026-12-13 送达。",
    zoom: { from: 3.6, to: 5.9, scale: 1.16, cx: 600, cy: 480 },
  },
];

/**
 * 取某个 take 的录制数据。
 * @param id take id
 * @returns take 数据；缺失时抛错，避免渲染出空白章节
 */
export function takeOf(id: string): Take {
  const take = TAKES.find((t) => t.id === id);
  if (!take) throw new Error(`缺少 take: ${id}`);
  return take;
}

/**
 * 章节总时长（秒）：录制长度 + 粘贴后目标窗口的停留。
 * @param chapter 章节
 * @returns 秒
 */
export function chapterSeconds(chapter: Chapter): number {
  return takeOf(chapter.takeId).duration + (chapter.target ? TAIL : 0);
}
