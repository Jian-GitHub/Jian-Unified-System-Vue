<script setup lang="ts">
// 数字滚动到新值（最初版仪表的动画）：进来时从 0 滚上去，换时段时从旧值滚到新值。
// 金额是分；text 把分格式化成要显示的样子。减少动态效果时直接显示终值。
import { onBeforeUnmount, ref, watch } from 'vue'

const props = withDefaults(defineProps<{ value: number; text: (v: number) => string; duration?: number }>(), { duration: 700 })
const shown = ref(0)
let frame = 0

watch(
  () => props.value,
  (to) => {
    cancelAnimationFrame(frame)
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      shown.value = to
      return
    }
    const from = shown.value
    const start = performance.now()
    const tick = (now: number) => {
      const p = Math.min(1, (now - start) / props.duration)
      shown.value = Math.round(from + (to - from) * (1 - Math.pow(1 - p, 3)))
      if (p < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
  },
  { immediate: true },
)
onBeforeUnmount(() => cancelAnimationFrame(frame))
</script>

<template>
  <span class="count" :aria-label="text(value)"><span aria-hidden="true">{{ text(shown) }}</span></span>
</template>

<style scoped>
.count { font-variant-numeric: tabular-nums; }
</style>
