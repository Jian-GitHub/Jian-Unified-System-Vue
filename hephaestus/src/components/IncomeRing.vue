<script setup lang="ts">
// 钱去了哪里（最初版的收入环）：一圈是这段时间到手的全部（税后工资 + 预扣税 + 报销），
// 三段各一种颜色，段间留 2px 缝；圈中间是到手占税前的比例。进来与换时段时，各段从 0 长到位。
import { computed, onMounted, ref } from 'vue'

const props = defineProps<{ parts: { key: string; value: number; label: string }[]; center: string; caption: string; aria: string }>()
const R = 42
const C = 2 * Math.PI * R
const GAP = 2
const ready = ref(false)
onMounted(() => requestAnimationFrame(() => requestAnimationFrame(() => (ready.value = true))))
const total = computed(() => props.parts.reduce((a, p) => a + Math.max(0, p.value), 0))
const arcs = computed(() => {
  let at = 0
  const live = props.parts.filter((p) => p.value > 0)
  return live.map((p) => {
    const len = total.value ? (p.value / total.value) * C : 0
    const seg = { key: p.key, len: ready.value ? Math.max(0, len - (live.length > 1 ? GAP : 0)) : 0, at }
    at += len
    return seg
  })
})
</script>

<template>
  <div class="ring" role="img" :aria-label="aria">
    <svg viewBox="0 0 100 100" aria-hidden="true">
      <circle class="track" cx="50" cy="50" :r="R" />
      <circle v-for="a in arcs" :key="a.key" class="arc" :class="a.key" cx="50" cy="50" :r="R"
              :stroke-dasharray="`${a.len} ${C}`" :stroke-dashoffset="-a.at" transform="rotate(-90 50 50)" />
    </svg>
    <div class="ring-label" aria-hidden="true">
      <strong>{{ center }}</strong>
      <small>{{ caption }}</small>
    </div>
  </div>
</template>

<style scoped>
.ring { position: relative; width: 8.5rem; aspect-ratio: 1; flex: none; }
svg { display: block; width: 100%; height: 100%; }
.track { fill: none; stroke: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 12%, transparent); stroke-width: 11; }
.arc { fill: none; stroke-width: 11; transition: stroke-dasharray .9s cubic-bezier(.2, .7, .2, 1), stroke-dashoffset .9s cubic-bezier(.2, .7, .2, 1); }
.arc.net { stroke: var(--money-net); }
.arc.tax { stroke: var(--money-tax); }
.arc.exp { stroke: var(--money-exp); }
.ring-label { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: .125rem; text-align: center; }
.ring-label strong { font-size: 1.625rem; line-height: 1.1; font-weight: 600; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.ring-label small { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); max-width: 5.5rem; line-height: 1.25; }
@media (prefers-reduced-motion: reduce) { .arc { transition: none; } }
</style>
