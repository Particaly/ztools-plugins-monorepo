/**
 * 第二层 LLM 辅助识别（可选，默认关闭）：把规则层未覆盖、看起来像"待复制信息"的片段
 * 交给宿主 AI 模型。本模块只做纯函数——未覆盖片段提取、prompt 构造、严格 JSON 解析与
 * 原文精确回位；调用时机、防抖与缓存在 store（requestSmartLlm），失败一律静默降级为仅规则层。
 *
 * 隐私约定：调用方只送片段文本（非整条便签），且含 sensitive 命中（密码/密钥）的片段
 * 在 uncoveredChunks 阶段就已被挖掉，不会出本地。
 */
import type { SmartMatch } from './types'
import type { SmartCopyType } from './types'
import { SMART_COPY_TYPES } from './types'

/** 送 LLM 的片段长度范围：过短没有信息量，过长浪费且易幻觉。 */
export const SMART_LLM_MIN_CHARS = 8
export const SMART_LLM_MAX_CHARS = 300
/** 单次渲染最多送出的片段数（RichText 每个实例一段正文）。 */
export const SMART_LLM_MAX_CHUNKS = 2
/** 单个片段最多采纳的 LLM 命中。 */
export const SMART_LLM_MAX_MATCHES = 5
/** LLM 命中的置信度：恒低于规则层，重叠时规则层优先。 */
export const SMART_LLM_CONFIDENCE = 0.6
/** 宿主 AI 调用超时（超时由 platform 层竞速并 abort）。 */
export const SMART_LLM_TIMEOUT_MS = 8000

/** system 提示词：严格 JSON 约定 + 宁缺毋滥。 */
export const SMART_LLM_SYSTEM_PROMPT = [
  '你是便签应用中的"可复制内容识别器"。用户会给你一段便签文本，找出其中值得一键复制的信息，',
  '例如：链接、邮箱、手机号、IP 地址、主机端口、文件路径、命令行、密钥/令牌、验证码、快递或订单编号、键值对的值。',
  '只输出 JSON 数组，不要输出任何其他文字，格式：',
  '[{"text":"原文中逐字符连续出现的子串","type":"url|email|phone|ip|hostPort|filePath|command|token|otp|tracking|keyValue"}]',
  '要求：text 必须是原文中连续出现的精确子串；宁缺毋滥，不确定就不要输出；没有可识别内容时输出 []。'
].join('')

/**
 * 构造 user 提示内容：片段文本原样给出（不含额外说明，说明全部在 system）。
 */
export function buildLlmUserPrompt(chunk: string): string {
  return chunk
}

/**
 * 从段文本中提取适合送 LLM 的未覆盖片段：挖掉规则命中区间后的剩余部分，
 * 去掉首尾空白后长度适中、且至少含 4 个 ASCII 字母数字（排除纯中文叙述句，降低幻觉面）。
 * sensitive 命中（密码/密钥）所在区间同样被挖掉，因此片段天然不含敏感命中内容。
 * @returns 按 start 升序、最多 maxCount 个片段
 */
export function uncoveredChunks(
  text: string,
  matches: SmartMatch[],
  maxCount = SMART_LLM_MAX_CHUNKS
): Array<{ start: number; end: number; text: string }> {
  if (!text || text.length > SMART_LLM_MAX_CHARS * 4) return []
  const sorted = [...matches].sort((a, b) => a.start - b.start)
  const chunks: Array<{ start: number; end: number; text: string }> = []
  let cursor = 0
  const pushChunk = (start: number, end: number): void => {
    let s = start
    let e = end
    while (s < e && /\s/.test(text[s])) s++
    while (e > s && /\s/.test(text[e - 1])) e--
    const value = text.slice(s, e)
    if (value.length < SMART_LLM_MIN_CHARS || value.length > SMART_LLM_MAX_CHARS) return
    if ((value.match(/[A-Za-z0-9]/g) || []).length < 4) return
    chunks.push({ start: s, end: e, text: value })
  }
  for (const m of sorted) {
    if (m.start > cursor) pushChunk(cursor, m.start)
    cursor = Math.max(cursor, m.end)
  }
  if (cursor < text.length) pushChunk(cursor, text.length)
  return chunks.slice(0, maxCount)
}

/**
 * 解析 LLM 响应并精确回位：剥掉可能的代码围栏后按严格 JSON 解析，
 * 每项的 text 必须能在片段原文中逐字符找到（indexOf 唯一回位）、类型必须在白名单内、
 * 且与已有占用区间（规则层命中 + 已采纳项）互不重叠才采纳。
 * 任何一步不满足即丢弃该项；整体解析失败返回 []（调用方静默降级）。
 * @param raw 模型原始输出
 * @param chunk 送出的片段原文
 * @param offset 片段在完整段文本中的起始偏移（回位到完整段坐标）
 * @param taken 完整段坐标下已被占用的区间（规则层命中）
 */
export function parseLlmResponse(
  raw: string,
  chunk: string,
  offset: number,
  taken: Array<{ start: number; end: number }>
): SmartMatch[] {
  if (!raw) return []
  const json = stripCodeFence(raw)
  let data: unknown
  try {
    data = JSON.parse(json)
  } catch {
    return []
  }
  if (!Array.isArray(data)) return []
  const out: SmartMatch[] = []
  const occupied = [...taken]
  for (const item of data) {
    if (out.length >= SMART_LLM_MAX_MATCHES) break
    if (!item || typeof item !== 'object') continue
    const text = (item as { text?: unknown }).text
    const type = (item as { type?: unknown }).type
    if (typeof text !== 'string' || typeof type !== 'string') continue
    if (!SMART_COPY_TYPES.includes(type as SmartCopyType)) continue
    if (text.length < 3 || text.length > chunk.length) continue
    const rel = chunk.indexOf(text)
    if (rel === -1) continue
    const start = offset + rel
    const end = start + text.length
    if (occupied.some((p) => start < p.end && p.start < end)) continue
    occupied.push({ start, end })
    out.push({
      type: type as SmartCopyType,
      start,
      end,
      text,
      confidence: SMART_LLM_CONFIDENCE,
      // token 类由模型给出时同样视为敏感（只在本地处理）
      sensitive: type === 'token' || undefined
    })
  }
  return out
}

/**
 * 剥掉模型输出中常见的 ``` / ```json 围栏，取围栏内主体；无围栏原样返回。
 */
function stripCodeFence(raw: string): string {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)\s*```/i)
  return fenced ? fenced[1] : raw
}
