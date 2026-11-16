<script setup lang="ts">
/**
 * 设置页：每项一句话说明，修改即时生效（store 内直接持久化）。
 * 图片 OCR：开关。识别走 ZTools「提供商」中设为默认的 OCR 提供商（宿主 ztools.ocr）。
 * 智能快捷复制：总开关 + 各识别类型开关 + AI 辅助识别（宿主 ztools.ai 缺失时禁用）。
 */
import { platform } from '../platform'
import type { AppStore } from '../store/appStore'
import { SMART_COPY_TYPES, SMART_COPY_TYPE_LABEL_KEY } from '../core/smartCopy/types'
import { t } from '../i18n/zh-CN'

defineProps<{ store: AppStore }>()

const ocrAvailable = platform.ocr !== null
const aiAvailable = platform.ai !== null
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
