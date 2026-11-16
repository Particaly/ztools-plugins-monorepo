import { describe, expect, it } from 'vitest'
import { buildLlmUserPrompt, parseLlmResponse, uncoveredChunks } from '../src/core/smartCopy/llm'
import { detectSmart } from '../src/core/smartCopy/detect'

describe('buildLlmUserPrompt', () => {
  it('片段原样作为 user 内容（说明全部在 system）', () => {
    expect(buildLlmUserPrompt('明天下午三点开会')).toBe('明天下午三点开会')
  })
})

describe('uncoveredChunks 未覆盖片段提取', () => {
  it('挖掉规则命中后剩余片段，去首尾空白', () => {
    const s = '前缀 ab12 与 https://a.com/x 尾部 xy89 说明'
    const chunks = uncoveredChunks(s, detectSmart(s))
    expect(chunks.map((c) => c.text)).toEqual(['前缀 ab12 与', '尾部 xy89 说明'])
  })

  it('过短片段与无 ASCII 字母数字的纯中文片段不送（降低幻觉面）', () => {
    const s = 'https://a.com/x 明天下午三点在国贸见面别迟到'
    expect(uncoveredChunks(s, detectSmart(s))).toEqual([])
  })

  it('maxCount 限制返回数量', () => {
    const s = 'aaa bbb ccc ddd https://a.com/x eee fff ggg hhh https://b.com/y iii jjj kkk lll'
    const chunks = uncoveredChunks(s, detectSmart(s), 1)
    expect(chunks).toHaveLength(1)
  })
})

describe('parseLlmResponse 严格解析与精确回位', () => {
  const chunk = '会议地址是人民公园南门，备用链接 https://bak.example.com'

  it('裸 JSON 与代码围栏均解析成功并回位', () => {
    const raw = JSON.stringify([{ text: '人民公园南门', type: 'keyValue', reason: '地点' }])
    const matches = parseLlmResponse(raw, chunk, 0, [])
    expect(matches).toHaveLength(1)
    expect(matches[0]).toMatchObject({ type: 'keyValue', start: 5, end: 11, text: '人民公园南门' })
    const fenced = '```json\n' + raw + '\n```'
    expect(parseLlmResponse(fenced, chunk, 0, [])).toEqual(matches)
  })

  it('offset 把回位坐标映射到完整段文本', () => {
    const raw = JSON.stringify([{ text: '人民公园南门', type: 'keyValue' }])
    const matches = parseLlmResponse(raw, chunk, 100, [])
    expect(matches[0].start).toBe(105)
    expect(matches[0].end).toBe(111)
  })

  it('幻觉文本（原文中不存在）与越界类型拒收', () => {
    expect(parseLlmResponse(JSON.stringify([{ text: '不存在的文本片段哦', type: 'keyValue' }]), chunk, 0, [])).toEqual([])
    expect(parseLlmResponse(JSON.stringify([{ text: '人民公园南门', type: 'magic' }]), chunk, 0, [])).toEqual([])
  })

  it('过短命中拒收；非法 JSON 与非数组输出静默降级', () => {
    expect(parseLlmResponse(JSON.stringify([{ text: '南门', type: 'keyValue' }]), chunk, 0, [])).toEqual([])
    expect(parseLlmResponse('不是 JSON', chunk, 0, [])).toEqual([])
    expect(parseLlmResponse('{"text":"人民公园南门"}', chunk, 0, [])).toEqual([])
    expect(parseLlmResponse('', chunk, 0, [])).toEqual([])
  })

  it('与规则层命中重叠的项拒收', () => {
    const raw = JSON.stringify([{ text: '备用链接', type: 'keyValue' }])
    const taken = [{ start: chunk.indexOf('备用链接'), end: chunk.indexOf('备用链接') + 4 }]
    expect(parseLlmResponse(raw, chunk, 0, taken)).toEqual([])
  })

  it('已采纳项之间不重叠；token 类型自动标记敏感', () => {
    const c = 'AAAABBBB CCCCDDDD EEEEFFFF'
    const raw = JSON.stringify([
      { text: 'AAAABBBB CCCCDDDD EEEEFFFF', type: 'otp' },
      { text: 'AAAABBBB', type: 'otp' }
    ])
    const matches = parseLlmResponse(raw, c, 0, [])
    expect(matches).toHaveLength(1)
    const tokenRaw = JSON.stringify([{ text: 'CCCCDDDD', type: 'token' }])
    expect(parseLlmResponse(tokenRaw, c, 0, [])[0].sensitive).toBe(true)
  })

  it('命中数上限 5 条', () => {
    const c = '1111 2222 3333 4444 5555 6666 7777'
    const raw = JSON.stringify(
      ['1111', '2222', '3333', '4444', '5555', '6666', '7777'].map((t) => ({ text: t, type: 'otp' }))
    )
    expect(parseLlmResponse(raw, c, 0, [])).toHaveLength(5)
  })
})
