<script setup lang="ts">
// 对话框外壳：Apollo 账户编辑对话框的同一块厚磨砂面板、同一个位置的关闭 ×、同一对左右文字线（桌面距边 81px，窄屏 21px）。
// 点面板外、Esc、× 都会关闭。面板放得下就不滚动；放不下时只有 .h-scroll 标出的列表滚动（窄屏由 Apollo 的全局规则让正文滚动）。

import CloseIcon from '@apollo/assets/icon/close_bold_20x20.svg'

defineProps<{ modelValue: boolean; title: string; wide?: boolean; subtitle?: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; closed: [] }>()
</script>

<template>
  <el-dialog :model-value="modelValue" :close-icon="CloseIcon" append-to-body destroy-on-close align-center
             :class="['h-dialog', { wide }]" @update:model-value="emit('update:modelValue', $event)" @closed="emit('closed')">
    <template #header="{ titleId }">
      <div class="h-heading">
        <h2 :id="titleId">{{ title }}</h2>
        <p v-if="subtitle" class="h-subtitle">{{ subtitle }}</p>
      </div>
    </template>
    <slot />
    <template v-if="$slots.footer" #footer>
      <div class="h-actions"><slot name="footer" /></div>
    </template>
  </el-dialog>
</template>

<style>
.el-dialog.h-dialog {
  --el-dialog-bg-color: var(--glass-bg-strong);
  --el-text-color-primary: var(--jus-color-global-neutrals-text-primary);
  width: 43.125rem;
  max-width: calc(100vw - 2rem);
  max-height: calc(100dvh - 4rem);
  display: flex;
  flex-direction: column;
  padding: 3rem 5rem 2rem;
  border-radius: .75rem;
  color: var(--jus-color-global-neutrals-text-primary);
  box-sizing: border-box;
}
.el-dialog.h-dialog.wide { width: 56.25rem; }
.h-dialog .el-dialog__header { padding: 0; margin: 0 0 1.75rem; flex: none; }
.h-dialog .el-dialog__body { padding: 0; color: inherit; flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
.h-dialog .el-dialog__footer { padding: 0; flex: none; }
.h-dialog .el-dialog__headerbtn { left: .75rem; right: auto; top: .75rem; color: var(--jus-color-global-neutrals-text-secondary); }
.h-heading { text-align: center; }
.h-heading h2 { font-size: 1.5rem; font-weight: 600; line-height: 2rem; color: inherit; }
.h-subtitle { margin-top: .25rem; font-size: max(11px, .875rem); color: var(--jus-color-global-neutrals-text-secondary); overflow-wrap: anywhere; }
.h-actions { display: flex; justify-content: flex-end; align-items: center; flex-wrap: wrap; gap: .75rem; margin-top: 1.5rem; }
.h-actions .spacer { flex: 1; }

/* 表单网格：两列，宽的字段跨两列 */
.h-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .875rem; }
.h-grid .span { grid-column: 1 / -1; }
.h-group-title { font-size: 1.0625rem; font-weight: 600; margin: 1.5rem 0 .75rem; }
.h-group-title:first-child { margin-top: 0; }
/* 勾选框：与 Apollo 账户对话框同一规格（1rem、蓝色 accent），整行 44px 可点 */
:where(.h-dialog) .check { display: flex; align-items: center; gap: .75rem; min-height: 44px; cursor: pointer; font-size: max(11px, .9375rem); }
:where(.h-dialog) .check input { width: 1rem; height: 1rem; margin: 0; flex: none; accent-color: var(--jus-color-global-icon-blue); }
.h-hint { font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); line-height: 1.45; }
.h-error { font-size: max(11px, .875rem); color: var(--jus-color-global-functional-error-text); margin-top: 1rem; overflow-wrap: anywhere; }

/* 只有列表滚动：6px 内衬加同样的负外边距，聚焦的光晕不被裁掉 */
.h-scroll {
  overflow-y: auto;
  overscroll-behavior: contain;
  padding: 6px;
  margin: -6px;
  scrollbar-width: thin;
  scrollbar-color: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 45%, transparent) transparent;
}

/* 对话框里的小表格（发票行、条目、映射）：没有框，细分隔线，从文字线到文字线 */
.h-table { width: 100%; border-collapse: collapse; font-size: max(11px, .875rem); }
.h-table th { text-align: left; font-weight: 600; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); padding: .375rem .5rem .375rem 0; white-space: nowrap; }
.h-table td { padding: .5rem .5rem .5rem 0; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); vertical-align: middle; }
.h-table th:last-child, .h-table td:last-child { padding-right: 0; }
.h-table .r { text-align: right; }

@media (max-width: 979px) {
  .el-dialog.h-dialog { padding-top: 3rem !important; max-height: calc(100dvh - max(1.25rem, env(safe-area-inset-top)) - max(1.25rem, env(safe-area-inset-bottom))); }
  .el-dialog.h-dialog.wide { max-width: 32rem !important; }
  .h-dialog .el-dialog__header { margin-bottom: 1.25rem; }
  .h-heading h2 { font-size: 1.375rem; line-height: 1.75rem; }
  .h-actions { margin-top: 1.25rem; }
}
@media (max-width: 560px) {
  .h-grid { grid-template-columns: minmax(0, 1fr); }
  .h-actions .btn { flex: 1; }
  .h-actions .spacer { display: none; }
}
</style>
