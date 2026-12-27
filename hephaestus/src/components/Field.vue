<script setup lang="ts">
// 表单字段：Apollo AccountField 的浮动标签输入框（56px 高、12px 圆角、聚焦 = 强调色边框 + 3px 柔光），
// 加上本应用要的几种：多行、系统下拉、日期、金额（右侧对齐的数字键盘）。出错时边框变红，下面一行说明。

import { computed, useId } from 'vue'

const props = withDefaults(
  defineProps<{
    modelValue: string | number | null
    label: string
    type?: 'text' | 'textarea' | 'select' | 'date' | 'money' | 'number' | 'email' | 'tel' | 'url' | 'password'
    options?: { value: string; label: string }[]
    error?: string
    hint?: string
    maxlength?: number
    disabled?: boolean
    autocomplete?: string
    /** 原值（表格里的），显示在下面，可一键恢复。 */
    original?: string | null
    rows?: number
  }>(),
  { type: 'text', maxlength: 500, autocomplete: 'off', rows: 3 },
)
const emit = defineEmits<{ 'update:modelValue': [string]; revert: [] }>()
const id = useId()
const value = computed(() => (props.modelValue === null || props.modelValue === undefined ? '' : String(props.modelValue)))
const inputType = computed(() => (props.type === 'money' || props.type === 'number' ? 'text' : props.type))
const inputMode = computed(() => (props.type === 'money' ? 'decimal' : props.type === 'number' ? 'decimal' : undefined))
const set = (e: Event) => emit('update:modelValue', (e.target as HTMLInputElement).value)
</script>

<template>
  <div class="field" :class="{ invalid: !!error, filled: value !== '' || type === 'date' || type === 'select', disabled, area: type === 'textarea' }">
    <select v-if="type === 'select'" :id="id" :value="value" :disabled="disabled" @change="set">
      <option v-for="o in options" :key="o.value" :value="o.value">{{ o.label }}</option>
    </select>
    <textarea v-else-if="type === 'textarea'" :id="id" :value="value" :maxlength="maxlength" :rows="rows" :disabled="disabled"
              placeholder=" " :aria-invalid="!!error" @input="set" />
    <input v-else :id="id" :value="value" :type="inputType" :inputmode="inputMode" :maxlength="maxlength" :disabled="disabled"
           :autocomplete="autocomplete" placeholder=" " :aria-invalid="!!error" :class="{ num: type === 'money' || type === 'number' }"
           @input="set" />
    <label :for="id">{{ label }}</label>
    <p v-if="error" class="field-note error" role="alert">{{ error }}</p>
    <p v-else-if="original !== undefined && original !== null" class="field-note">
      <slot name="original" /><button type="button" class="link" @click="emit('revert')"><slot name="revert" /></button>
    </p>
    <p v-else-if="hint" class="field-note">{{ hint }}</p>
  </div>
</template>

<style scoped>
.field { position: relative; min-width: 0; }
input, select, textarea {
  box-sizing: border-box;
  width: 100%;
  height: max(44px, 3.5rem);
  padding: 1.3rem 1rem .3rem;
  border: 1px solid var(--jus-color-global-neutrals-text-placeholder);
  border-radius: .75rem;
  background: var(--jus-color-icarus-surface);
  color: var(--jus-color-global-neutrals-text-primary);
  font: inherit;
  font-size: 1.0625rem;
  -webkit-appearance: none;
  appearance: none;
}
textarea { height: auto; min-height: 5.5rem; resize: vertical; padding-top: 1.5rem; line-height: 1.4; }
select { cursor: pointer; padding-right: 2.25rem; }
.field:has(select)::after {
  content: "";
  position: absolute;
  right: 1.1rem;
  top: 1.75rem;
  width: .4375rem;
  height: .4375rem;
  border-right: 1.5px solid var(--jus-color-global-neutrals-text-secondary);
  border-bottom: 1.5px solid var(--jus-color-global-neutrals-text-secondary);
  transform: translateY(-70%) rotate(45deg);
  pointer-events: none;
}
input.num { font-variant-numeric: tabular-nums; }
input[type="date"] { min-height: max(44px, 3.5rem); }
input[type="date"]::-webkit-date-and-time-value { text-align: left; }
label {
  position: absolute;
  left: 1rem;
  top: 1.75rem;
  transform: translateY(-50%);
  max-width: calc(100% - 2rem);
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--jus-color-global-neutrals-text-secondary);
  font-size: 1.0625rem;
  pointer-events: none;
  transition: all .15s;
}
.field.filled label, .field:focus-within label { top: .4rem; transform: none; font-size: max(11px, .75rem); }
.field.area label { background: var(--jus-color-icarus-surface); }
input:focus, select:focus, textarea:focus {
  outline: none;
  border-color: var(--jus-color-global-icon-blue);
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 25%, transparent);
}
[data-theme="dark"] input:focus, [data-theme="dark"] select:focus, [data-theme="dark"] textarea:focus {
  box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 40%, transparent);
}
.invalid input, .invalid select, .invalid textarea { border-color: var(--jus-color-global-functional-error); }
.disabled { opacity: .6; }
.field-note { margin: .375rem 0 0 1rem; font-size: max(11px, .75rem); line-height: 1.35; color: var(--jus-color-global-neutrals-text-secondary); overflow-wrap: anywhere; }
.field-note.error { color: var(--jus-color-global-functional-error-text); }
.field-note .link { margin-left: .5rem; font-size: inherit; }
@media (prefers-reduced-motion: reduce) { label { transition: none; } }
/* 手机上两个字段并排时，日期这类定宽内容也放得下 */
@media (max-width: 560px) {
  input, select, textarea { padding-left: .75rem; padding-right: .75rem; }
  select { padding-right: 2rem; }
  label { left: .75rem; max-width: calc(100% - 1.5rem); }
  .field:has(select)::after { right: .875rem; }
  input[type="date"] { font-size: 1rem; }
}
</style>
