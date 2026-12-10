import { describe, expect, it } from 'vitest'
import {
  TOUR_GAP,
  TOUR_MARGIN,
  TOUR_STEPS,
  computeTourPlacement,
  expandSpotlight,
  tourAnchorSelector
} from '../src/core/tour'

/** 统一场景：380×580 的插件窗口（与宿主窗口一致）。 */
const VW = 380
const VH = 580
const CARD_W = 360
const CARD_H = 200

/** 首条备忘：满宽、贴顶。 */
const anchor = { left: 12, top: 60, width: 356, height: 120 }

describe('TOUR_STEPS', () => {
  it('步骤 id 唯一，顺序从欢迎页开始', () => {
    const ids = TOUR_STEPS.map((s) => s.id)
    expect(new Set(ids).size).toBe(ids.length)
    expect(ids[0]).toBe('welcome')
  })

  it('有锚点的步骤都能给出选择器，无锚点步骤用于居中卡片', () => {
    for (const step of TOUR_STEPS) {
      if (step.anchor) expect(tourAnchorSelector(step.anchor)).toBe(`[data-tour="${step.anchor}"]`)
      else expect(step.pad).toBe(0)
    }
    // 序号快贴是「讲特性」而不是「指某个控件」：居中卡片 + 自带演示
    expect(TOUR_STEPS.find((s) => s.id === 'quick')?.anchor).toBeNull()
    expect(TOUR_STEPS.find((s) => s.id === 'welcome')?.anchor).toBeNull()
  })
})

describe('computeTourPlacement', () => {
  it('下方放得下时贴在锚点下方，横向以锚点中线对齐', () => {
    const p = computeTourPlacement(anchor, CARD_W, CARD_H, VW, VH)
    expect(p.side).toBe('below')
    expect(p.top).toBe(anchor.top + anchor.height + TOUR_GAP)
    // 锚点中线 190 → 卡片左边 10，被夹到安全边距 12
    expect(p.left).toBe(TOUR_MARGIN)
    // 箭头指向锚点中线（相对卡片左边 190 - 12）
    expect(p.arrow).toBe(190 - TOUR_MARGIN)
  })

  it('下方放不下时翻到上方，底边与锚点隔开一个间距', () => {
    const low = { left: 12, top: 420, width: 356, height: 120 }
    const p = computeTourPlacement(low, CARD_W, CARD_H, VW, VH)
    expect(p.side).toBe('above')
    expect(p.top).toBe(low.top - TOUR_GAP - CARD_H)
  })

  it('锚点靠右时卡片被夹回视口内，箭头跟着滑到锚点中线', () => {
    const right = { left: 300, top: 60, width: 60, height: 120 }
    const p = computeTourPlacement(right, CARD_W, CARD_H, VW, VH)
    // 380 - 360 - 12 = 8，比安全边距还小：卡片贴左边距，箭头指向锚点中线 330
    expect(p.left).toBe(TOUR_MARGIN)
    expect(p.arrow).toBe(330 - TOUR_MARGIN)
  })

  it('无锚点时居中', () => {
    const p = computeTourPlacement(null, CARD_W, CARD_H, VW, VH)
    expect(p.side).toBe('center')
    expect(p.left).toBe(TOUR_MARGIN)
    expect(p.top).toBe((VH - CARD_H) / 2)
    expect(p.arrow).toBe(0)
  })

  it('上下都放不下时选空间更大的一侧，并把卡片夹进视口', () => {
    // 锚点几乎占满视口：上下剩余空间都不够放整张卡片
    const tall = { left: 12, top: 100, width: 356, height: 400 }
    const p = computeTourPlacement(tall, CARD_W, CARD_H, VW, VH)
    expect(p.side).toBe('above')
    expect(p.top).toBe(TOUR_MARGIN)
  })

  it('窗口极窄时箭头仍落在卡片内（不会压到圆角外）', () => {
    const p = computeTourPlacement(anchor, 120, CARD_H, VW, VH)
    expect(p.arrow).toBeGreaterThanOrEqual(2)
    expect(p.arrow).toBeLessThanOrEqual(118)
  })
})

describe('expandSpotlight', () => {
  it('按内边距外扩', () => {
    const s = expandSpotlight({ left: 20, top: 30, width: 100, height: 50 }, 6, VW, VH)
    expect(s).toEqual({ left: 14, top: 24, width: 112, height: 62 })
  })

  it('贴视口边缘时不把高亮框画到窗口外', () => {
    const s = expandSpotlight({ left: 0, top: 0, width: VW, height: 40 }, 6, VW, VH)
    expect(s.left).toBe(0)
    expect(s.top).toBe(0)
    expect(s.width).toBe(VW)
    expect(s.height).toBe(46)
  })
})
