<script setup lang="ts">
// 多选的下拉：按钮上写着条件的名字与选了什么；点开是一列勾选框，多了可以搜。

import { computed, nextTick, onBeforeUnmount, ref } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ modelValue: string[]; label: string; options: { value: string; label: string; sub?: string }[] }>()
const emit = defineEmits<{ 'update:modelValue': [string[]] }>()
const { t } = useI18n()

const root = ref<HTMLElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const open = ref(false)
const find = ref('')
const shift = ref(0)
const shown = computed(() => {
  const q = find.value.trim().toLowerCase()
  return props.options.filter((o) => !q || `${o.label} ${o.sub ?? ''}`.toLowerCase().includes(q))
})
const said = computed(() => {
  const [first] = props.modelValue
  if (!first) return props.label
  return props.modelValue.length === 1 ? (props.options.find((o) => o.value === first)?.label ?? first) : `${props.label} · ${props.modelValue.length}`
})
const flip = (v: string) => emit('update:modelValue', props.modelValue.includes(v) ? props.modelValue.filter((x) => x !== v) : [...props.modelValue, v])

function away(e: Event) {
  if (!root.value?.contains(e.target as Node)) shut()
}
async function toggle() {
  if (open.value) return shut()
  open.value = true
  find.value = ''
  shift.value = 0
  document.addEventListener('pointerdown', away, true)
  await nextTick()
  // 靠右边的按钮，面板别伸出屏幕
  const r = panel.value!.getBoundingClientRect()
  shift.value = Math.min(0, document.documentElement.clientWidth - 12 - r.right)
  panel.value!.querySelector('input')?.focus({ preventScroll: true })
}
function shut() {
  open.value = false
  document.removeEventListener('pointerdown', away, true)
}
function escape() {
  shut()
  root.value?.querySelector('button')?.focus()
}
onBeforeUnmount(shut)
</script>

<template>
  <div ref="root" class="pick" @keydown.esc="escape">
    <button type="button" class="face" :class="{ on: modelValue.length }" :aria-expanded="open" aria-haspopup="true" @click="toggle">
      <span v-if="modelValue.length" class="visually-hidden">{{ label }}: </span><span class="said">{{ said }}</span>
      <svg viewBox="0 0 10 6" aria-hidden="true"><path d="m1 1 4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </button>
    <div v-if="open" ref="panel" class="panel" role="group" :aria-label="label" :style="{ transform: `translateX(${shift}px)` }">
      <input v-if="options.length > 8" v-model="find" class="find" type="search" :placeholder="t('traffic.find')" :aria-label="t('traffic.find')" />
      <div class="h-scroll options">
        <label v-for="o in shown" :key="o.value" class="option">
          <input type="checkbox" :checked="modelValue.includes(o.value)" @change="flip(o.value)" />
          <span class="text"><span>{{ o.label }}</span><small v-if="o.sub">{{ o.sub }}</small></span>
        </label>
        <p v-if="!shown.length" class="nothing">{{ t('traffic.no_match') }}</p>
      </div>
    </div>
  </div>
</template>

<style scoped>
.pick { position: relative; min-width: 0; }
.face {
  display: inline-flex; align-items: center; gap: .4375rem; max-width: 13rem; height: 2.25rem; padding: 0 .75rem; border: 0; border-radius: .5rem; cursor: pointer;
  font: inherit; font-size: max(11px, .875rem); color: var(--jus-color-global-neutrals-text-primary);
  background: color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent); box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers);
}
.face.on { color: var(--jus-color-global-text-blue); font-weight: 600; background: color-mix(in srgb, var(--jus-color-global-icon-blue) 12%, var(--jus-color-icarus-surface)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--jus-color-global-icon-blue) 45%, transparent); }
.said { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.face svg { flex: none; width: .5625rem; opacity: .6; }
.face:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.panel {
  position: absolute; z-index: 20; top: calc(100% + .375rem); left: 0; width: max-content; min-width: 12rem; max-width: min(20rem, calc(100vw - 1.5rem)); box-sizing: border-box; padding: .375rem;
  border-radius: .875rem; background: var(--jus-color-icarus-surface); box-shadow: 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers), 0 12px 32px rgb(0 0 0 / 18%);
}
.find { width: 100%; box-sizing: border-box; height: max(2rem, 32px); margin-bottom: .25rem; padding: 0 .625rem; border: 0; border-radius: .5rem; font: inherit; font-size: max(16px, .8125rem); color: inherit; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 12%, transparent); }
.find:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -1px; }
.options { max-height: 17rem; overflow-y: auto; }
.option { display: flex; align-items: center; gap: .625rem; min-height: 36px; padding: .125rem .625rem; border-radius: .5rem; cursor: pointer; font-size: max(12px, .875rem); }
.option:hover { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 10%, transparent); }
.option input { flex: none; width: 16px; height: 16px; margin: 0; accent-color: var(--jus-color-global-icon-blue); }
.text { min-width: 0; display: flex; flex-direction: column; line-height: 1.25; }
.text > * { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.text small { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.nothing { margin: 0; padding: .625rem; font-size: max(12px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); }
@media (pointer: coarse) { .option { min-height: 44px; } }
@media (min-width: 768px) { .find { font-size: max(12px, .8125rem); } }
</style>
