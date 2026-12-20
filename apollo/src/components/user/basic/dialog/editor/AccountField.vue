<script setup lang="ts">
withDefaults(defineProps<{
  modelValue: string
  label: string
  type?: string
  autocomplete?: string
  required?: boolean
  maxlength?: number
}>(), { type: 'text', autocomplete: 'off', required: false, maxlength: 128 })
const emit = defineEmits<{ 'update:modelValue': [value: string] }>()
</script>

<template>
  <label class="account-field" :class="{ filled: modelValue }">
    <input :value="modelValue" :type="type" :autocomplete="autocomplete"
           :required="required" :maxlength="maxlength" placeholder=" "
           @input="emit('update:modelValue', ($event.target as HTMLInputElement).value)" />
    <span>{{ label }}</span>
  </label>
</template>

<style scoped>
.account-field { display: block; position: relative; width: 100%; }
input { box-sizing: border-box; width: 100%; height: max(44px, 3.5rem); padding: 1.3rem 1rem .3rem; border: 1px solid var(--jus-color-global-neutrals-text-placeholder); border-radius: .75rem; background: var(--jus-color-icarus-surface); color: var(--jus-color-global-neutrals-text-primary); font: inherit; font-size: 1.0625rem; }
span { position: absolute; left: 1rem; top: 50%; transform: translateY(-50%); color: var(--jus-color-global-neutrals-text-secondary); font-size: 1.0625rem; pointer-events: none; transition: all .15s; }
/* 聚焦只有一层：边框变强调蓝 + 外圈 3px 浅蓝光晕（不再是边框外再隔 2px 套一圈描边的双层框，也只外扩 3px，不会被弹窗的 6px 内衬裁掉） */
input:focus, input:focus-visible { outline: none; border-color: var(--jus-color-global-icon-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 25%, transparent); }
[data-theme="dark"] input:focus { box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 40%, transparent); }
input:focus + span, input:not(:placeholder-shown) + span { top: .4rem; transform: none; font-size: max(11px, .75rem); }
@media (prefers-reduced-motion: reduce) { span { transition: none; } }
</style>
