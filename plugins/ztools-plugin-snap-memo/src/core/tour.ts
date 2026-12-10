/**
 * 新手引导的步骤表与卡片定位（纯函数，不依赖 Vue）。
 *
 * 锚点一律用 `data-tour` 属性定位，不用类名或文案：类名会随样式重构漂移，文案会随 i18n 改，
 * 而 `data-tour` 是引导层与界面之间的显式契约（改界面时同步改这里即可，见 MANUAL-TEST「引导」节）。
 *
 * 卡片定位只做两件事：优先放在锚点下方，下方放不下翻到上方，横向以锚点中线对齐并夹进视口；
 * 无锚点的步骤（欢迎、序号快贴演示）居中。箭头偏移始终指向锚点中线，供卡片上那支小箭头使用。
 */

/** 可被引导高亮的界面锚点。 */
export type TourAnchor = 'item' | 'hint' | 'new' | 'more'

/** 步骤 id：同时是 i18n 键前缀（tour.<id>Title / tour.<id>Body / tour.<id>Note）。 */
export type TourStepId = 'welcome' | 'find' | 'paste' | 'quick' | 'new' | 'more'

export interface TourStep {
  id: TourStepId
  /** 高亮的元素；null 表示无锚点（卡片居中，遮罩均匀压暗）。 */
  anchor: TourAnchor | null
  /** 高亮框相对锚点外扩的内边距（px）：给描边留出呼吸空间，不贴死在元素边缘。 */
  pad: number
}

/**
 * 步骤顺序即教学顺序：是什么 → 找到并选中 → 回车粘贴 → 修饰键快贴 → 新建 → 其余入口。
 * 检索那一步锚在「第一条结果」而不是整块列表：列表本身几乎占满窗口，挖洞会把卡片挤到列表上，
 * 而「带描边的那条就是当前项」本来指的也正是这一条。
 */
export const TOUR_STEPS: readonly TourStep[] = [
  { id: 'welcome', anchor: null, pad: 0 },
  { id: 'find', anchor: 'item', pad: 4 },
  { id: 'paste', anchor: 'hint', pad: 4 },
  { id: 'quick', anchor: null, pad: 0 },
  { id: 'new', anchor: 'new', pad: 6 },
  { id: 'more', anchor: 'more', pad: 6 }
]

/** 锚点属性名（组件里写 :data-tour="'item'" 之类）。 */
export const TOUR_ANCHOR_ATTR = 'data-tour'

/** 锚点 → CSS 选择器。 */
export function tourAnchorSelector(anchor: TourAnchor): string {
  return `[${TOUR_ANCHOR_ATTR}="${anchor}"]`
}

/** 锚点矩形（getBoundingClientRect 的子集，测试里可以直接构造）。 */
export interface TourRect {
  left: number
  top: number
  width: number
  height: number
}

/** 卡片相对锚点的方位：center 仅用于无锚点步骤。 */
export type TourSide = 'below' | 'above' | 'center'

export interface TourPlacement {
  left: number
  top: number
  side: TourSide
  /** 箭头中心：below/above 时是距卡片左边的偏移；center 时无意义（0）。 */
  arrow: number
}

/** 卡片与锚点的间距（px）：容得下箭头与一点呼吸空间。 */
export const TOUR_GAP = 12
/** 卡片距视口边缘的安全边距（px）。 */
export const TOUR_MARGIN = 12
/** 箭头中心距卡片圆角的最小距离（px）：太靠边箭头会压在圆角上。 */
export const TOUR_ARROW_INSET = 24

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(value, max))
}

/**
 * 计算卡片的 fixed 坐标。
 * @param anchor 锚点矩形；null 表示居中
 * @param width 卡片实测宽度
 * @param height 卡片实测高度
 * @param viewportWidth 视口宽度（window.innerWidth）
 * @param viewportHeight 视口高度（window.innerHeight）
 */
export function computeTourPlacement(
  anchor: TourRect | null,
  width: number,
  height: number,
  viewportWidth: number,
  viewportHeight: number
): TourPlacement {
  const maxLeft = Math.max(TOUR_MARGIN, viewportWidth - width - TOUR_MARGIN)
  const maxTop = Math.max(TOUR_MARGIN, viewportHeight - height - TOUR_MARGIN)

  if (!anchor) {
    return {
      left: clamp((viewportWidth - width) / 2, TOUR_MARGIN, maxLeft),
      top: clamp((viewportHeight - height) / 2, TOUR_MARGIN, maxTop),
      side: 'center',
      arrow: 0
    }
  }

  const centerX = anchor.left + anchor.width / 2
  const left = clamp(centerX - width / 2, TOUR_MARGIN, maxLeft)
  const belowTop = anchor.top + anchor.height + TOUR_GAP
  const aboveTop = anchor.top - TOUR_GAP - height
  // 卡片极窄时箭头没有滑动空间：内缩量退化为一半，箭头恒在正中
  const inset = Math.min(TOUR_ARROW_INSET, Math.max(2, width / 2))
  const arrow = clamp(centerX - left, inset, width - inset)

  if (belowTop + height <= viewportHeight - TOUR_MARGIN) {
    return { left, top: belowTop, side: 'below', arrow }
  }
  if (aboveTop >= TOUR_MARGIN) {
    return { left, top: aboveTop, side: 'above', arrow }
  }
  // 上下都放不下（锚点几乎占满视口）：选空间更大的一侧，再把卡片夹进视口
  const spaceBelow = viewportHeight - TOUR_MARGIN - belowTop
  const spaceAbove = anchor.top - TOUR_GAP - TOUR_MARGIN
  return spaceBelow >= spaceAbove
    ? { left, top: clamp(belowTop, TOUR_MARGIN, maxTop), side: 'below', arrow }
    : { left, top: clamp(aboveTop, TOUR_MARGIN, maxTop), side: 'above', arrow }
}

/** 高亮框矩形：锚点矩形按 pad 外扩，并夹在视口内（贴边时不把描边画到窗口外）。 */
export function expandSpotlight(
  rect: TourRect,
  pad: number,
  viewportWidth: number,
  viewportHeight: number
): TourRect {
  const left = Math.max(0, rect.left - pad)
  const top = Math.max(0, rect.top - pad)
  const right = Math.min(viewportWidth, rect.left + rect.width + pad)
  const bottom = Math.min(viewportHeight, rect.top + rect.height + pad)
  return { left, top, width: Math.max(0, right - left), height: Math.max(0, bottom - top) }
}
