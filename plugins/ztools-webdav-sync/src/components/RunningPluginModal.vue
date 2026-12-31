<script setup lang="ts">
import { computed, reactive } from 'vue'
import AppIcon from './AppIcon.vue'
import { AppButton, AppModal } from './ui'
import { useStore } from '../composables/store'

const store = useStore()
const prompt = computed(() => store.state.activePluginPrompt)

/**
 * 展示条目（按名称去重保序）：同一插件的多个文件命中时只展示一次；name 已是
 * 「title 优先」的展示名（引擎侧解析，无记录时为实体文件名）；logo 为可直接
 * 展示的图标地址（file:// / data: / http(s):），无图标回退通用插件图标。
 */
const plugins = computed(() => {
  const seen = new Set<string>()
  return (prompt.value?.items ?? []).filter((it) => {
    if (seen.has(it.name)) return false
    seen.add(it.name)
    return true
  })
})

/** 加载失败的图标地址集合（回退通用插件图标；reactive Set 驱动模板重渲染） */
const brokenLogos = reactive(new Set<string>())

const hasRemoval = computed(() => plugins.value.some(it => it.removal))
const hasUpdate = computed(() => plugins.value.some(it => !it.removal))

function confirmSync() {
  store.resolvePluginPrompt('uninstall')
}

/** 「暂不处理」：本轮跳过这些文件（两侧保持原样），下次同步再试 */
function skip() {
  store.resolvePluginPrompt('skip')
}
</script>

<template>
  <Transition name="modal-pop">
    <AppModal
      v-if="prompt"
      :title="hasRemoval ? (hasUpdate ? '确认卸载和更新插件' : '确认同步卸载') : '这些插件将被重新安装'"
      subtitle="这些插件正在运行，需要先关闭并卸载才能完成同步"
      :width="420"
      :show-close="false"
      :close-on-mask="false"
      :esc-close="false"
      footer-justify="start"
    >
      <template #icon>
        <AppIcon name="warn" :size="16" class="text-warning-icon" />
      </template>

      <div class="flex flex-col gap-3">
        <div class="flex flex-col gap-[6px] rounded-[5px] bg-fill-seg px-[10px] py-[8px]">
          <div v-for="it in plugins" :key="it.entityPath" class="flex items-center gap-[8px] text-[12px] text-ink-1" :title="it.rel">
            <img
              v-if="it.logo && !brokenLogos.has(it.entityPath)"
              :src="it.logo"
              alt=""
              draggable="false"
              class="h-[18px] w-[18px] shrink-0 rounded-[4px] object-contain"
              @error="brokenLogos.add(it.entityPath)"
            />
            <AppIcon v-else name="box" :size="14" class="shrink-0 text-ink-3" />
            <span class="truncate font-medium">{{ it.name }}</span>
            <span v-if="hasRemoval" class="ml-auto shrink-0 text-ink-2">{{ it.removal ? '卸载' : '重新安装' }}</span>
          </div>
        </div>
        <div class="text-[11px] leading-[1.5] text-ink-2">
          <template v-if="hasRemoval">其他设备已卸载的插件也会从本机移除。</template>
          <template v-if="hasUpdate">需要更新的插件会重新安装云端版本。</template>
          同步会<b>保留插件数据</b>。请先保存工作，避免丢失未保存的内容。
        </div>
        <div class="text-[11px] leading-[1.4] text-ink-4">
          选择「暂不处理」会跳过这些插件，其余文件照常同步。
        </div>
      </div>

      <template #footer>
        <AppButton title="本轮跳过这些插件，下次同步再试" @click="skip">暂不处理</AppButton>
        <span class="flex-spacer" />
        <AppButton variant="primary" pad="0 14px" @click="confirmSync">{{ hasRemoval ? (hasUpdate ? '确认并同步' : '确认卸载') : '重新安装并同步' }}</AppButton>
      </template>
    </AppModal>
  </Transition>
</template>
