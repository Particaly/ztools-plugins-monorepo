<script setup lang="ts">
/**
 * 智能复制命中片段：淡色虚线下划线标记，点击即复制（Toast 反馈），
 * 右键弹出操作菜单（复制 / 忽略这条 / 此类型不再识别，走全局 ContextMenu）。
 * 纯展示层叠加——不修改便签原文；忽略/关类型经 store 持久化。
 */
import { computed } from 'vue'
import { platform } from '../platform'
import type { AppStore } from '../store/appStore'
import type { SmartMatch } from '../core/smartCopy/types'
import { SMART_COPY_TYPE_LABEL_KEY } from '../core/smartCopy/types'
import { highlightRanges } from '../core/search'
import { t } from '../i18n/zh-CN'

const props = defineProps<{
  store: AppStore
  match: SmartMatch
  query: string
}>()

interface Piece {
  text: string
  hit: boolean
}

/** 类型标签（悬浮提示与右键菜单用）。 */
const typeLabel = computed(() => t(SMART_COPY_TYPE_LABEL_KEY[props.match.type]))

/** 搜索命中也参与高亮（复制时仍是原文）。 */
const pieces = computed<Piece[]>(() => {
  const text = props.match.text
  const ranges = highlightRanges(text, props.query)
  if (ranges.length === 0) return [{ text, hit: false }]
  const out: Piece[] = []
  let cursor = 0
  for (const [start, end] of ranges) {
    if (start > cursor) out.push({ text: text.slice(cursor, start), hit: false })
    out.push({ text: text.slice(start, end), hit: true })
    cursor = end
  }
  if (cursor < text.length) out.push({ text: text.slice(cursor), hit: false })
  return out
})

/** 点击复制：与代码片一致的轻提示（1.4s）。 */
async function copy(): Promise<void> {
  const ok = await platform.copyText(props.match.text)
  props.store.actions.toast(
    ok ? t('smartCopy.copied', { type: typeLabel.value }) : t('toasts.pasteFailed'),
    { kind: ok ? 'success' : 'error', duration: 1400 }
  )
}

/** 右键片段：打开片段操作菜单（复制 / 忽略这条 / 此类型不再识别）。 */
function onContextMenu(e: MouseEvent): void {
  props.store.actions.openSmartMatchMenu(e.clientX, e.clientY, props.match)
}
</script>

<template>
  <span
    class="smart-text"
    :title="t('smartCopy.copyHint', { type: typeLabel })"
    role="button"
    tabindex="0"
    @click.stop="copy"
    @keydown.enter.prevent="copy"
    @keydown.space.prevent="copy"
    @contextmenu.prevent.stop="onContextMenu"
  >
    <span v-for="(p, i) in pieces" :key="i" :class="{ hl: p.hit }">{{ p.text }}</span>
  </span>
</template>

<style scoped>
/* 淡色虚线下划线：与代码 chip 区分（chip 有底色边框，这里只走下划线，不干扰正文阅读）；
   悬浮只做轻微底色反馈，不再弹操作条 */
.smart-text {
  cursor: copy;
  text-decoration: underline;
  text-decoration-style: dashed;
  text-decoration-color: color-mix(in srgb, var(--sm-accent) 45%, transparent);
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  word-break: break-all;
  border-radius: 3px;
  transition: background var(--sm-dur-fast) var(--sm-ease-out);
}

.smart-text:hover,
.smart-text:focus-visible {
  background: var(--sm-hover);
  outline: none;
}
</style>
