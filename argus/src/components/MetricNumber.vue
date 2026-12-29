<script lang="ts">
import { ref } from 'vue'

// 所有读数共用一次系统设置监听，切换时丢弃尚未退出的字形。
const motion = window.matchMedia('(prefers-reduced-motion: reduce)')
const still = ref(motion.matches)
const syncMotion = () => { still.value = motion.matches }
motion.addEventListener('change', syncMotion)
import.meta.hot?.dispose(() => motion.removeEventListener('change', syncMotion))
</script>

<script setup lang="ts">
// 保留一个完整、可选择的真实读数。动效层只切换新旧字形，不生成中间读数。
import { computed, watch } from 'vue'

const props = defineProps<{ value: number; text?: string; subtle?: boolean }>()
const label = computed(() => props.text ?? String(props.value))
const parts = computed(() => props.subtle ? [label.value] : Array.from(label.value))
const falling = ref(false)
const batch = ref(0)
let lastChange = -Infinity
watch(() => props.value, (next, old) => { falling.value = next < old })
watch([label, still], ([, reduced], [, wasReduced]) => {
  if (reduced || wasReduced) {
    lastChange = -Infinity
    return
  }
  // 连续筛选或重连时若上次滚动尚未结束，直接显示最新值，避免叠加多层旧字。
  const now = performance.now()
  if (now - lastChange < 240) batch.value++
  lastChange = now
})
</script>

<template>
  <span class="metric-number" :class="{ subtle }">
    <span class="reading">{{ label }}</span>
    <span :key="still ? 'still' : batch" class="digits" aria-hidden="true">
      <span v-for="(glyph, i) in parts" :key="parts.length - i" class="place">
        <Transition :name="falling ? 'fall' : 'rise'"><span :key="glyph" class="glyph" :data-glyph="glyph" /></Transition>
      </span>
    </span>
  </span>
</template>

<style scoped>
.metric-number { position: relative; display: inline-block; white-space: nowrap; font-variant-numeric: tabular-nums; }
.metric-number, .metric-number span, .glyph::before { font-weight: inherit; }
.digits { display: none; }
@media (prefers-reduced-motion: no-preference) {
  .metric-number { --step: .8em; }
  .reading { opacity: 0; }
  .digits { display: flex; position: absolute; inset: 0; overflow: hidden; pointer-events: none; user-select: none; }
  .place { position: relative; flex: none; }
  .glyph { display: block; }
  .glyph::before { content: attr(data-glyph); }
  .rise-enter-active, .fall-enter-active { transition: transform .24s ease-out, opacity .2s ease-out; }
  .rise-leave-active, .fall-leave-active { position: absolute; inset: 0; transition: transform .24s ease-out, opacity .16s ease-out; }
  .rise-enter-from, .fall-leave-to { transform: translateY(var(--step)); opacity: 0; }
  .rise-leave-to, .fall-enter-from { transform: translateY(calc(-1 * var(--step))); opacity: 0; }
  .subtle .rise-leave-active, .subtle .fall-leave-active { display: none; }
  .subtle .rise-enter-from, .subtle .fall-enter-from { transform: none; opacity: .55; }
}
</style>
