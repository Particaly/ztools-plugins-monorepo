<script setup lang="ts">
/**
 * 应用内确认对话框（替代原生 window.confirm——宿主 WebView 可能禁用原生对话框）。
 * 两种形态：单动作（确定/取消）与多动作（按 store 下发的 actions 顺序渲染动作按钮，
 * 点任意动作即执行并关闭，多动作形态没有独立的「确定」按钮）。
 * 状态在 store（confirm），键盘路由在 App（Esc 取消 / Enter 确认）；打开时自动聚焦首个动作按钮。
 * 危险操作（danger: true）聚焦「取消」而非确认钮：回车是最顺手的按键，焦点落在危险动作上
 * 会把「顺手回车」变成不可逆的破坏性操作；非危险操作仍聚焦主按钮保持录入节奏。
 */
import { nextTick, onMounted, ref, watch } from 'vue'
import type { AppStore } from '../store/appStore'
import { t } from '../i18n/zh-CN'

const props = defineProps<{ store: AppStore }>()
const primaryRef = ref<HTMLButtonElement | null>(null)
const cancelRef = ref<HTMLButtonElement | null>(null)

async function focusFirst(): Promise<void> {
  await nextTick()
  const c = props.store.state.confirm
  // 多动作形态没有「危险确认」概念（动作本身即确认），仍聚焦首个动作；
  // 单动作形态 danger 时焦点落取消钮，回车/空格都只会安全地关掉弹窗
  const target = c?.actions?.length || !c?.danger ? primaryRef.value : cancelRef.value
  target?.focus()
}

onMounted(() => {
  void focusFirst()
})

watch(
  () => props.store.state.confirm,
  (c) => {
    if (c) void focusFirst()
  }
)
</script>

<template>
  <Transition name="pop">
    <div v-if="store.state.confirm" class="modal-mask" @click.self="store.actions.resolveConfirm(false)">
      <div class="modal" role="alertdialog" aria-modal="true" :aria-label="t('confirm.title')">
        <p class="confirm-text">{{ store.state.confirm.text }}</p>
        <!-- 多动作形态：actions 存在时按序渲染动作按钮（无确定/取消），点动作即执行并关闭 -->
        <div v-if="store.state.confirm.actions?.length" class="modal-foot">
          <button
            v-for="(a, i) in store.state.confirm.actions"
            :key="a.label"
            :ref="i === 0 ? (el) => (primaryRef = el as HTMLButtonElement) : undefined"
            class="sm-btn"
            :class="a.danger ? 'danger' : 'primary'"
            @click="store.actions.runConfirmAction(i)"
          >
            {{ a.label }}
          </button>
          <span class="spacer" />
          <button :ref="(el) => (cancelRef = el as HTMLButtonElement)" class="sm-btn" @click="store.actions.resolveConfirm(false)">{{ t('confirm.cancel') }}</button>
        </div>
        <!-- 单动作形态：取消 + 确定（确定按 danger 决定主/危险样式；danger 时初始焦点在取消钮） -->
        <div v-else class="modal-foot">
          <span class="spacer" />
          <button :ref="(el) => (cancelRef = el as HTMLButtonElement)" class="sm-btn" @click="store.actions.resolveConfirm(false)">{{ t('confirm.cancel') }}</button>
          <button
            ref="primaryRef"
            class="sm-btn"
            :class="store.state.confirm.danger ? 'danger' : 'primary'"
            @click="store.actions.resolveConfirm(true)"
          >
            {{ t('confirm.ok') }}
          </button>
        </div>
      </div>
    </div>
  </Transition>
</template>

<style scoped>
.modal-mask {
  position: absolute;
  inset: 0;
  background: var(--sm-mask);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 58; /* 高于分组管理(50)，低于填写框(55) */
}

.modal {
  width: 360px;
  background: var(--sm-surface);
  border: var(--sm-control-border-w) solid var(--sm-border);
  border-radius: var(--sm-radius-l);
  box-shadow: var(--sm-shadow-2);
  padding: 16px 20px;
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.confirm-text {
  font-size: var(--sm-font-m);
  line-height: 1.6;
  color: var(--sm-text);
  white-space: pre-wrap;
}

.modal-foot {
  display: flex;
  gap: 8px;
  flex-wrap: wrap;
}

.spacer {
  flex: 1;
}
</style>
