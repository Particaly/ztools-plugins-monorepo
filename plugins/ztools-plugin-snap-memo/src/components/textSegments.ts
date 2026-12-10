/**
 * 列表展示层的文本切片（纯文本 RichText 与富文本 RichHtml 共用，保证两处的观感与行为一致）：
 * - highlightPieces：搜索命中高亮切片；
 * - createSmartSplitter：智能快捷复制识别切片（规则层 → 忽略名单过滤 → 可选 LLM 辅助合并 → 按命中切分）。
 * 识别只作用于普通文本：行内代码、链接文字、图片各自有自己的取用方式，不参与。
 */
import { detectSmart, resolveMatches, splitTextByMatches } from '../core/smartCopy/detect'
import { SMART_LLM_MAX_CHUNKS, uncoveredChunks } from '../core/smartCopy/llm'
import { fnv1aHash } from '../core/image'
import { highlightRanges } from '../core/search'
import type { SmartCopyType, SmartMatch } from '../core/smartCopy/types'

export interface Piece {
  text: string
  hit: boolean
}

export interface TextSegment {
  text: string
  /** 命中智能识别时交给 SmartCopySpan 渲染。 */
  smart?: SmartMatch
}

/** 搜索命中高亮切片：没有命中时整段一片。 */
export function highlightPieces(text: string, query: string): Piece[] {
  const ranges = highlightRanges(text, query)
  if (ranges.length === 0) return [{ text, hit: false }]
  const pieces: Piece[] = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start > cursor) pieces.push({ text: text.slice(cursor, start), hit: false })
    pieces.push({ text: text.slice(start, end), hit: true })
    cursor = end
  }
  if (cursor < text.length) pieces.push({ text: text.slice(cursor), hit: false })
  return pieces
}

/** 智能识别的运行条件（由组件从 store 取好传入，本模块不依赖 store）。 */
export interface SmartContext {
  /** 当前启用的识别类型；总开关关闭或全部禁用时为 null（整段跳过识别）。 */
  enabled: ReadonlySet<SmartCopyType> | null
  llmEnabled: boolean
  /** 「忽略这条」名单（内容 FNV 哈希）。 */
  ignored: string[]
  /** 请求对未覆盖片段做 LLM 辅助识别（store 内防抖 / 去重）。 */
  requestLlm(chunk: string): void
  /** LLM 识别结果缓存（片段哈希 → 命中；空数组表示已完成无命中）。 */
  llmCache: Record<string, SmartMatch[]>
}

/**
 * 建一个「文本 → 智能识别切片」的函数。同一次渲染的各个文本段共用它：LLM 辅助的送审片段数
 * 按整次渲染计（上限 SMART_LLM_MAX_CHUNKS），富文本节点再多也不会放大请求量。
 * LLM 结果异步到达后缓存变化，调用方的 computed 重算时自动合并显示。
 */
export function createSmartSplitter(ctx: SmartContext): (text: string) => TextSegment[] {
  let llmBudget = SMART_LLM_MAX_CHUNKS
  return (text: string): TextSegment[] => {
    if (!ctx.enabled) return [{ text }]
    const matches = detectSmart(text, ctx.enabled).filter((m) => !ctx.ignored.includes(fnv1aHash(m.text)))
    if (matches.length === 0 && !ctx.llmEnabled) return [{ text }]
    // LLM 辅助：只对规则未覆盖的片段请求；缓存命中为片段内坐标，按偏移平移回段坐标
    const llmMatches: SmartMatch[] = []
    if (ctx.llmEnabled && llmBudget > 0) {
      const chunks = uncoveredChunks(text, matches, llmBudget)
      llmBudget -= chunks.length
      for (const chunk of chunks) {
        ctx.requestLlm(chunk.text)
        for (const m of ctx.llmCache[fnv1aHash(chunk.text)] ?? []) {
          llmMatches.push({ ...m, start: m.start + chunk.start, end: m.end + chunk.start })
        }
      }
    }
    const merged = llmMatches.length > 0 ? resolveMatches([...matches, ...llmMatches]) : matches
    if (merged.length === 0) return [{ text }]
    return splitTextByMatches(text, merged).map((part) => ({
      text: part.text,
      smart: part.match ?? undefined
    }))
  }
}
