<script setup lang="ts" generic="T extends string">
// 分段控件：选中的底块滑过去。选项多到放不下时自己横向滚动，选中的始终露出来。

import { nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'

const props = defineProps<{ modelValue: T; options: { value: T; label: string }[]; label: string }>()
const emit = defineEmits<{ 'update:modelValue': [T] }>()

const box = ref<HTMLElement | null>(null)
const thumb = ref({ x: 0, w: 0 })
function place(smooth = false) {
  const b = box.value
  const on = b?.querySelector<HTMLElement>('[aria-checked="true"]')
  if (!b || !on) return
  thumb.value = { x: on.offsetLeft, w: on.offsetWidth }
  const left = on.offsetLeft - (b.clientWidth - on.offsetWidth) / 2
  if (b.scrollWidth > b.clientWidth) b.scrollTo({ left, behavior: smooth ? 'smooth' : 'auto' })
}
watch(() => props.modelValue, () => nextTick(() => place(true)))
watch(() => props.options.map((o) => o.label).join('|'), () => nextTick(place))
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => place())
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

function step(e: KeyboardEvent, by: number) {
  const i = props.options.findIndex((o) => o.value === props.modelValue)
  const next = props.options[(i + by + props.options.length) % props.options.length]
  emit('update:modelValue', next.value)
  nextTick(() => box.value?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus())
  e.preventDefault()
}
</script>

<template>
  <div ref="box" class="seg" role="radiogroup" :aria-label="label" @keydown.left="step($event, -1)" @keydown.right="step($event, 1)">
    <span class="thumb" :style="{ transform: `translateX(${thumb.x}px)`, width: `${thumb.w}px` }" aria-hidden="true" />
    <button v-for="o in options" :key="o.value" type="button" role="radio" :aria-checked="o.value === modelValue"
            :tabindex="o.value === modelValue ? 0 : -1" @click="emit('update:modelValue', o.value)">{{ o.label }}</button>
  </div>
</template>

<style scoped>
.seg {
  position: relative;
  display: inline-flex;
  max-width: 100%;
  min-width: 0;
  box-sizing: border-box;
  padding: 2px;
  border-radius: .5625rem;
  overflow-x: auto;
  scrollbar-width: none;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 14%, transparent);
}
.seg::-webkit-scrollbar { display: none; }
.thumb {
  position: absolute;
  left: 0;
  top: 2px;
  bottom: 2px;
  border-radius: .4375rem;
  background: var(--jus-color-icarus-background);
  box-shadow: 0 1px 3px rgb(0 0 0 / 14%), 0 0 0 .5px rgb(0 0 0 / 5%);
  transition: transform .25s cubic-bezier(.2, .75, .25, 1), width .25s cubic-bezier(.2, .75, .25, 1);
}
[data-theme="dark"] .thumb { background: #4a4a4e; }
button {
  position: relative;
  border: 0;
  background: none;
  color: var(--jus-text-on-backdrop-secondary);
  font: inherit;
  font-size: max(11px, .8125rem);
  height: calc(2.25rem - 4px);
  padding: 0 .875rem;
  border-radius: .4375rem;
  white-space: nowrap;
  cursor: pointer;
}
button[aria-checked="true"] { color: var(--jus-color-global-neutrals-text-primary); font-weight: 600; }
button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
@media (prefers-reduced-motion: reduce) { .thumb { transition: none; } }
/* 第一项的文字与下面卡片里的文字对齐 */
@media (min-width: 980px) { button { padding: 0 calc(1.25rem - 2px); } }
@media (max-width: 479px) { button { padding: 0 .6875rem; } }
</style>
