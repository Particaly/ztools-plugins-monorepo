<script setup lang="ts">
/**
 * 底部精简提示栏：按当前视图给一组可发现的快捷键提示（键符按平台显示 ⌘/Ctrl）。
 * 空间不足时自动横向滚动而不是裁切；帮助浮层的「?」按钮入口在分组栏，键盘入口为 F1。
 */
import { computed } from 'vue'
import { platform } from '../platform'
import type { AppStore } from '../store/appStore'
import { quickModifierKeyLabel } from '../core/quickKeys'
import { t } from '../i18n/zh-CN'

const props = defineProps<{ store: AppStore }>()

const mod = platform.isMac ? '⌘' : 'Ctrl'

interface Hint {
  key: string
  label: string
}

const hints = computed<Hint[]>(() => {
  switch (props.store.state.view) {
    case 'list':
      return [
        { key: '↑↓', label: t('hints.nav') },
        {
          key: `${quickModifierKeyLabel(props.store.state.settings.quickKeyModifier, platform.isMac)}+/−`,
          label: t('hints.expand')
        },
        { key: '↵', label: t('hints.enter') },
        { key: 'Tab', label: t('hints.groups') },
        {
          key: quickModifierKeyLabel(props.store.state.settings.quickKeyModifier, platform.isMac),
          label: t('hints.quickPaste')
        },
        { key: `${mod}+N`, label: t('hints.new') },
        { key: `${mod}+A`, label: t('hints.batch') },
        { key: 'Del', label: t('hints.del') },
        { key: 'F1', label: t('hints.help') }
      ]
    case 'editor':
      return [
        { key: `${mod}+V`, label: t('editor.imageHintPaste') },
        { key: '', label: t('editor.imageHintDrop') },
        { key: 'Tab', label: t('editor.imageHintIndent') },
        { key: `${mod}+↵`, label: t('editor.save') },
        { key: 'Esc', label: t('hints.close') }
      ]
    default:
      return [{ key: 'Esc', label: t('hints.close') }]
  }
})
</script>

<template>
  <footer class="hint-bar" data-tour="hint" aria-hidden="true">
    <!-- 视图切换时提示项淡入淡出 + 平移补位（fade 预设含 move 规则） -->
    <TransitionGroup name="fade">
      <span v-for="hint in hints" :key="hint.key + hint.label" class="hint">
        <span v-if="hint.key" class="kbd">{{ hint.key }}</span>
        <span class="hint-label">{{ hint.label }}</span>
      </span>
    </TransitionGroup>
  </footer>
</template>

<style scoped>
.hint-bar {
  display: flex;
  align-items: center;
  gap: 12px;
  padding: 6px 12px;
  border-top: 1px solid var(--sm-border);
  background: var(--sm-surface);
  color: var(--sm-text-3);
  overflow-x: auto;
  overflow-y: hidden;
  flex: none;
  scrollbar-width: none;
  white-space: nowrap;
}

.hint-bar::-webkit-scrollbar {
  display: none;
}

.hint {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
  flex: none;
}

.hint-label {
  font-size: var(--sm-font-xs);
}

@media (max-width: 659px) {
  .hint-bar {
    gap: 9px;
    padding: 5px 10px;
  }
}
</style>
