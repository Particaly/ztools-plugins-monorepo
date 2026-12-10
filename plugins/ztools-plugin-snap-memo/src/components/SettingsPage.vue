<script setup lang="ts">
/**
 * 设置页：每项一句话说明，修改即时生效（store 内直接持久化）。
 * 外观：明暗模式（跟随系统/亮色/暗色）+ 界面风格（五套皮肤，与明暗正交）+ 密度 + 展示模式。
 * 皮肤选择器是缩略预览：每个小样用自身的 data-skin / data-theme 渲染，直接看到该皮肤的
 * 纸色、边框粗细、圆角与选中态，不靠文字猜。
 * 图片 OCR：开关。识别走 ZTools「提供商」中设为默认的 OCR 提供商（宿主 ztools.ocr）。
 * 智能快捷复制：总开关 + 各识别类型开关 + AI 辅助识别（宿主 ztools.ai 缺失时禁用）。
 * 序号快贴修饰键：Alt / Ctrl / Shift / Win(⌘)，切换后键帽触发与提示文案同步变化。
 */
import { platform } from '../platform'
import type { AppStore } from '../store/appStore'
import { QUICK_KEY_MODIFIERS, SKINS, type SkinId } from '../core/types'
import { quickModifierKeyLabel } from '../core/quickKeys'
import { SMART_COPY_TYPES, SMART_COPY_TYPE_LABEL_KEY } from '../core/smartCopy/types'
import { t } from '../i18n/zh-CN'

defineProps<{ store: AppStore }>()

const ocrAvailable = platform.ocr !== null
const aiAvailable = platform.ai !== null

/** 皮肤 id → 文案键：设置页与预览小样共用。 */
const SKIN_LABEL_KEY: Record<SkinId, string> = {
  graphite: 'settingsPage.skinGraphite',
  wabi: 'settingsPage.skinWabi',
  retro: 'settingsPage.skinRetro',
  brutal: 'settingsPage.skinBrutal',
  sketch: 'settingsPage.skinSketch'
}
</script>

<template>
  <section class="settings" :aria-label="t('settingsPage.title')">
    <h2 class="page-title">{{ t('settingsPage.title') }}</h2>

    <div class="section">
      <h3 class="section-title">{{ t('settingsPage.sectionAppearance') }}</h3>
      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.theme') }}</span>
        </div>
        <div class="sm-seg">
          <button
            v-for="opt in ['system', 'light', 'dark'] as const"
            :key="opt"
            :class="{ active: store.state.settings.themeMode === opt }"
            @click="store.actions.updateSetting('themeMode', opt)"
          >
            {{
              opt === 'system'
                ? t('settingsPage.themeSystem')
                : opt === 'light'
                  ? t('settingsPage.themeLight')
                  : t('settingsPage.themeDark')
            }}
          </button>
        </div>
      </div>

      <div class="skin-block">
        <div class="skin-head">
          <span class="row-label">{{ t('settingsPage.skin') }}</span>
          <span class="row-hint">{{ t('settingsPage.skinHint') }}</span>
        </div>
        <div class="skin-grid" role="radiogroup" :aria-label="t('settingsPage.skin')">
          <button
            v-for="skin in SKINS"
            :key="skin"
            class="skin-tile"
            :class="{ active: store.state.settings.skin === skin }"
            role="radio"
            :aria-checked="store.state.settings.skin === skin"
            @click="store.actions.updateSetting('skin', skin)"
          >
            <span
              class="skin-preview"
              :data-skin="skin"
              :data-theme="store.state.dark ? 'dark' : 'light'"
              aria-hidden="true"
            >
              <span class="sp-row"><i /></span>
              <span class="sp-row sel"><i /></span>
              <span class="sp-row"><i /></span>
              <span class="sp-row"><i /></span>
            </span>
            <span class="skin-name">{{ t(SKIN_LABEL_KEY[skin]) }}</span>
          </button>
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.density') }}</span>
        </div>
        <div class="sm-seg">
          <button
            :class="{ active: store.state.settings.density === 'comfortable' }"
            @click="store.actions.updateSetting('density', 'comfortable')"
          >
            {{ t('settingsPage.densityComfortable') }}
          </button>
          <button
            :class="{ active: store.state.settings.density === 'compact' }"
            @click="store.actions.updateSetting('density', 'compact')"
          >
            {{ t('settingsPage.densityCompact') }}
          </button>
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.listMode') }}</span>
          <span class="row-hint">{{ t('settingsPage.listModeHint') }}</span>
        </div>
        <div class="sm-seg">
          <button
            :class="{ active: store.state.settings.listMode === 'brief' }"
            @click="store.actions.updateSetting('listMode', 'brief')"
          >
            {{ t('settingsPage.listModeBrief') }}
          </button>
          <button
            :class="{ active: store.state.settings.listMode === 'full' }"
            @click="store.actions.updateSetting('listMode', 'full')"
          >
            {{ t('settingsPage.listModeFull') }}
          </button>
        </div>
      </div>
    </div>

    <div class="section">
      <h3 class="section-title">{{ t('settingsPage.sectionBehavior') }}</h3>
      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.enterAction') }}</span>
          <span class="row-hint">{{ t('hints.shiftEnter') }} 为反向动作</span>
        </div>
        <div class="sm-seg">
          <button
            :class="{ active: store.state.settings.enterAction === 'paste' }"
            @click="store.actions.updateSetting('enterAction', 'paste')"
          >
            {{ t('settingsPage.enterActionPaste') }}
          </button>
          <button
            :class="{ active: store.state.settings.enterAction === 'copy' }"
            @click="store.actions.updateSetting('enterAction', 'copy')"
          >
            {{ t('settingsPage.enterActionCopy') }}
          </button>
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.quickKeyModifier') }}</span>
          <span class="row-hint">{{ t('settingsPage.quickKeyModifierHint') }}</span>
        </div>
        <div class="sm-seg">
          <button
            v-for="opt in QUICK_KEY_MODIFIERS"
            :key="opt"
            :class="{ active: store.state.settings.quickKeyModifier === opt }"
            @click="store.actions.updateSetting('quickKeyModifier', opt)"
          >
            {{ quickModifierKeyLabel(opt, platform.isMac) }}
          </button>
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.sortBy') }}</span>
        </div>
        <div class="sm-seg">
          <button
            v-for="opt in ['smart', 'manual', 'updated', 'created'] as const"
            :key="opt"
            :class="{ active: store.state.settings.sortBy === opt }"
            @click="store.actions.updateSetting('sortBy', opt)"
          >
            {{
              opt === 'smart'
                ? t('settingsPage.sortBySmart')
                : opt === 'manual'
                  ? t('settingsPage.sortByManual')
                  : opt === 'updated'
                    ? t('settingsPage.sortByUpdated')
                    : t('settingsPage.sortByCreated')
            }}
          </button>
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.sensitiveCopyable') }}</span>
          <span class="row-hint">{{ t('settingsPage.sensitiveCopyableHint') }}</span>
        </div>
        <button
          class="sm-switch"
          :class="{ on: store.state.settings.sensitiveCopyable }"
          role="switch"
          :aria-checked="store.state.settings.sensitiveCopyable"
          :aria-label="t('settingsPage.sensitiveCopyable')"
          @click="store.actions.updateSetting('sensitiveCopyable', !store.state.settings.sensitiveCopyable)"
        />
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.restoreClipboard') }}</span>
          <span class="row-hint">{{ t('settingsPage.restoreClipboardHint') }}</span>
        </div>
        <button
          class="sm-switch"
          :class="{ on: store.state.settings.restoreClipboard }"
          role="switch"
          :aria-checked="store.state.settings.restoreClipboard"
          :aria-label="t('settingsPage.restoreClipboard')"
          @click="store.actions.updateSetting('restoreClipboard', !store.state.settings.restoreClipboard)"
        />
      </div>
    </div>

    <div class="section">
      <h3 class="section-title">{{ t('settingsPage.sectionData') }}</h3>
      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.recordUsage') }}</span>
          <span class="row-hint">{{ t('settingsPage.recordUsageHint') }}</span>
        </div>
        <div class="row-control">
          <button class="sm-btn small" :disabled="!store.state.memos.some((m) => m.useCount > 0)" @click="store.actions.clearUsage()">
            {{ t('settingsPage.clearUsage') }}
          </button>
          <button
            class="sm-switch"
            :class="{ on: store.state.settings.recordUsage }"
            role="switch"
            :aria-checked="store.state.settings.recordUsage"
            :aria-label="t('settingsPage.recordUsage')"
            @click="store.actions.updateSetting('recordUsage', !store.state.settings.recordUsage)"
          />
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('settingsPage.imageOcr') }}</span>
          <span class="row-hint">{{ ocrAvailable ? t('settingsPage.imageOcrHint') : t('settingsPage.ocrUnavailable') }}</span>
        </div>
        <button
          class="sm-switch"
          :class="{ on: store.state.settings.imageOcrEnabled }"
          role="switch"
          :aria-checked="store.state.settings.imageOcrEnabled"
          :aria-label="t('settingsPage.imageOcr')"
          :disabled="!ocrAvailable"
          @click="store.actions.updateSetting('imageOcrEnabled', !store.state.settings.imageOcrEnabled)"
        />
      </div>
    </div>

    <div class="section">
      <h3 class="section-title">{{ t('smartCopy.section') }}</h3>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('smartCopy.section') }}</span>
          <span class="row-hint">{{ t('smartCopy.masterHint') }}</span>
        </div>
        <button
          class="sm-switch"
          :class="{ on: store.state.settings.smartCopy.enabled }"
          role="switch"
          :aria-checked="store.state.settings.smartCopy.enabled"
          :aria-label="t('smartCopy.section')"
          @click="store.actions.patchSmartCopySettings({ enabled: !store.state.settings.smartCopy.enabled })"
        />
      </div>

      <div class="smart-type-grid" :class="{ dim: !store.state.settings.smartCopy.enabled }">
        <div v-for="type in SMART_COPY_TYPES" :key="type" class="type-row">
          <span class="type-label">{{ t(SMART_COPY_TYPE_LABEL_KEY[type]) }}</span>
          <button
            class="sm-switch"
            :class="{ on: store.state.settings.smartCopy.types[type] }"
            role="switch"
            :aria-checked="store.state.settings.smartCopy.types[type]"
            :aria-label="t(SMART_COPY_TYPE_LABEL_KEY[type])"
            :disabled="!store.state.settings.smartCopy.enabled"
            @click="store.actions.toggleSmartCopyType(type, !store.state.settings.smartCopy.types[type])"
          />
        </div>
      </div>

      <div class="row">
        <div class="row-text">
          <span class="row-label">{{ t('smartCopy.llmEnabled') }}</span>
          <span class="row-hint">{{ aiAvailable ? t('smartCopy.llmHint') : t('smartCopy.llmUnavailable') }}</span>
        </div>
        <button
          class="sm-switch"
          :class="{ on: store.state.settings.smartCopy.llmEnabled }"
          role="switch"
          :aria-checked="store.state.settings.smartCopy.llmEnabled"
          :aria-label="t('smartCopy.llmEnabled')"
          :disabled="!aiAvailable"
          @click="store.actions.patchSmartCopySettings({ llmEnabled: !store.state.settings.smartCopy.llmEnabled })"
        />
      </div>
    </div>
  </section>
</template>

<style scoped>
.settings {
  flex: 1;
  overflow-y: auto;
  padding: 16px 20px 24px;
  display: flex;
  flex-direction: column;
  gap: 0;
}

.page-title {
  font-size: var(--sm-font-l);
  font-weight: 600;
  margin-bottom: 12px;
}

.section {
  display: flex;
  flex-direction: column;
}

/* 分组标题：比行标签更轻，只承担结构 */
.section-title {
  font-size: var(--sm-font-xs);
  font-weight: 600;
  color: var(--sm-text-3);
  margin: 16px 0 2px;
}

.section:first-of-type .section-title {
  margin-top: 4px;
}

.row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding: 10px 0;
  border-bottom: 1px solid var(--sm-border);
}

.row:last-child {
  border-bottom: none;
}

.row-text {
  display: flex;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.row-label {
  font-size: var(--sm-font-m);
}

.row-hint {
  font-size: var(--sm-font-xs);
  color: var(--sm-text-3);
  line-height: 1.45;
}

.row-control {
  display: flex;
  align-items: center;
  gap: 10px;
  flex: none;
}

/* ---- 界面风格选择器 ----
   五张小样等宽排开：每张是「窗口底 + 三条备忘行」，中间那条按该皮肤的选中态渲染。
   小样自身带 data-skin / data-theme，直接复用 skins.css 的令牌，因此预览与实际效果一致。 */
.skin-block {
  padding: 10px 0 12px;
  border-bottom: 1px solid var(--sm-border);
}

.skin-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
  margin-bottom: 8px;
}

.skin-grid {
  display: grid;
  grid-template-columns: repeat(5, 1fr);
  gap: 8px;
}

.skin-tile {
  display: flex;
  flex-direction: column;
  align-items: stretch;
  gap: 5px;
  padding: 3px;
  border: 1px solid transparent;
  border-radius: var(--sm-radius-s);
  background: transparent;
  cursor: pointer;
  transition:
    border-color var(--sm-dur-fast) var(--sm-ease-out),
    background var(--sm-dur-fast) var(--sm-ease-out);
}

.skin-tile:hover {
  background: var(--sm-hover);
}

.skin-tile.active {
  border-color: var(--sm-accent);
  background: var(--sm-accent-soft);
}

.skin-tile:focus-visible {
  outline: 2px solid var(--sm-accent);
  outline-offset: 1px;
}

/* 小样窗口：底色/圆角/边框都取该皮肤的令牌 */
.skin-preview {
  display: flex;
  flex-direction: column;
  gap: 3px;
  padding: 5px;
  border-radius: var(--sm-radius-s);
  background: var(--sm-bg);
  box-shadow: inset 0 0 0 1px var(--sm-border-strong);
}

.sp-row {
  display: flex;
  align-items: center;
  height: 10px;
  padding: 0 3px;
  border-radius: var(--sm-radius-xs);
  background: var(--sm-surface);
  box-shadow: inset 0 0 0 1px var(--sm-border);
}

.sp-row.sel {
  background: var(--sm-select-bg);
  box-shadow: inset 0 0 0 1px var(--sm-select-border);
}

.sp-row i {
  display: block;
  width: 58%;
  height: 2px;
  border-radius: 1px;
  background: var(--sm-text-3);
}

.sp-row.sel i {
  width: 78%;
  background: var(--sm-text);
}

.skin-name {
  font-size: var(--sm-font-xs);
  line-height: 1.2;
  color: var(--sm-text-2);
  text-align: center;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.skin-tile.active .skin-name {
  color: var(--sm-text);
}

/* 智能复制类型开关网格：两列排布，总开关关闭时整体置灰不可点 */
.smart-type-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  column-gap: 24px;
  padding: 4px 0 8px;
  transition: opacity var(--sm-dur-fast) var(--sm-ease-out);
}

.smart-type-grid.dim {
  opacity: 0.45;
}

.type-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding: 7px 0;
  border-bottom: 1px dashed var(--sm-border);
}

.type-label {
  font-size: var(--sm-font-xs);
}
</style>
