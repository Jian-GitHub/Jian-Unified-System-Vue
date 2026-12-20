<script setup lang="ts">
// 最近 12 个月：每月两根细柱，“做了”（按工作月，估算的部分用斜纹叠在顶上）与“收到”（按收款月）。
// 一根 y 轴；悬停或点按某个月出现数字；读屏与无色觉用户读下面隐藏的表格。配色在两种主题下都过了色觉校验。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { money, month as monthName, tag } from '@/format'

const props = defineProps<{ months: { month: string; services: string; estimated: string; received: string }[]; current: string }>()
const emit = defineEmits<{ pick: [string] }>()
const { t, locale } = useI18n()

const box = ref<HTMLElement | null>(null)
const width = ref(600)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => (width.value = Math.max(240, e.contentRect.width)))
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const H = 168
const top = 12
const bottom = 24
const left = 40

const max = computed(() => {
  const m = Math.max(1, ...props.months.flatMap((x) => [Number(x.services), Number(x.received)]))
  // 取个整：1、2、5 × 10^n
  const p = 10 ** Math.floor(Math.log10(m))
  return [1, 2, 5, 10].map((k) => k * p).find((v) => v >= m)!
})
const y = (cents: number) => top + (H - top - bottom) * (1 - cents / max.value)
const step = computed(() => (width.value - left) / props.months.length)
const bar = computed(() => Math.max(3, Math.min(12, step.value / 4)))
const ticks = computed(() => [0, max.value / 2, max.value])
const short = (cents: number) =>
  new Intl.NumberFormat(tag(locale.value), { notation: 'compact', maximumFractionDigits: 1 }).format(cents / 100)

// 4px 圆头、平底的柱子
function column(x: number, y0: number, y1: number, rounded: boolean) {
  const h = Math.max(0, y1 - y0)
  if (h <= 0) return ''
  const w = bar.value
  const r = rounded ? Math.min(2, w / 2, h) : 0
  return `M${x},${y1}V${y0 + r}Q${x},${y0} ${x + r},${y0}H${x + w - r}Q${x + w},${y0} ${x + w},${y0 + r}V${y1}Z`
}
const cols = computed(() =>
  props.months.map((m, i) => {
    const x0 = left + i * step.value + step.value / 2
    const done = Number(m.services)
    const est = Number(m.estimated)
    const got = Number(m.received)
    const xa = x0 - bar.value - 1
    const xb = x0 + 1
    const base = y(0)
    return {
      ...m,
      x0,
      known: column(xa, y(done - est), base, est === 0),
      estimate: est > 0 ? column(xa, y(done), y(done - est) - (done - est > 0 ? 2 : 0), true) : '',
      received: column(xb, y(got), base, true),
      label: monthName(m.month, locale.value, true),
    }
  }),
)
const hover = ref<number | null>(null)
const tip = computed(() => (hover.value === null ? null : cols.value[hover.value]))
</script>

<template>
  <div ref="box" class="bars">
    <div class="legend" aria-hidden="true">
      <span><i class="sw done" />{{ t('overview.chart.done') }}</span>
      <span><i class="sw est" />{{ t('overview.chart.estimated') }}</span>
      <span><i class="sw got" />{{ t('overview.chart.received') }}</span>
    </div>
    <svg :width="width" :height="H" :viewBox="`0 0 ${width} ${H}`" aria-hidden="true" @mouseleave="hover = null">
      <defs>
        <pattern id="heph-hatch" width="4" height="4" patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width="4" height="4" class="hatch-bg" />
          <line x1="0" y1="0" x2="0" y2="4" class="hatch-line" />
        </pattern>
      </defs>
      <g v-for="(v, i) in ticks" :key="i">
        <line :x1="left" :x2="width" :y1="y(v)" :y2="y(v)" class="grid" :class="{ base: v === 0 }" />
        <text :x="0" :y="y(v) + 4" class="axis" text-anchor="start">{{ short(v) }}</text>
      </g>
      <g v-for="(c, i) in cols" :key="c.month">
        <rect v-if="c.month === current" :x="c.x0 - step / 2 + 2" :y="top - 6" :width="step - 4" :height="H - top - bottom + 6" rx="6" class="current" />
        <path :d="c.known" class="done" />
        <path :d="c.estimate" class="est" fill="url(#heph-hatch)" />
        <path :d="c.received" class="got" />
        <text :x="c.x0" :y="H - 6" class="axis" :class="{ now: c.month === current }" text-anchor="middle">{{ c.label }}</text>
        <!-- 命中区：整列，比柱子大得多 -->
        <rect :x="c.x0 - step / 2" :y="0" :width="step" :height="H" fill="transparent" class="hit"
              @mouseenter="hover = i" @click="emit('pick', c.month)" />
      </g>
    </svg>
    <div v-if="tip" class="tip" :style="{ left: `min(max(0px, ${tip.x0}px - 5.5rem), calc(100% - 11rem))` }">
      <strong>{{ monthName(tip.month, locale) }}</strong>
      <span><i class="sw done" />{{ t('overview.chart.done') }}<b>{{ money(tip.services, locale) }}</b></span>
      <span v-if="tip.estimated !== '0'"><i class="sw est" />{{ t('overview.chart.estimated') }}<b>{{ money(tip.estimated, locale) }}</b></span>
      <span><i class="sw got" />{{ t('overview.chart.received') }}<b>{{ money(tip.received, locale) }}</b></span>
    </div>
    <table class="visually-hidden">
      <caption>{{ t('overview.chart.title') }}</caption>
      <tr><th>{{ t('overview.chart.month') }}</th><th>{{ t('overview.chart.done') }}</th><th>{{ t('overview.chart.estimated') }}</th><th>{{ t('overview.chart.received') }}</th></tr>
      <tr v-for="m in months" :key="m.month">
        <td>{{ monthName(m.month, locale) }}</td><td>{{ money(m.services, locale) }}</td><td>{{ money(m.estimated, locale) }}</td><td>{{ money(m.received, locale) }}</td>
      </tr>
    </table>
  </div>
</template>

<style scoped>
.bars {
  position: relative;
  padding: 1rem calc(1.25rem - 1px) .75rem;
  --s-done: #3B68C8;
  --s-got: #00a080;
  --hatch-bg: color-mix(in srgb, #3B68C8 28%, transparent);
}
[data-theme="dark"] .bars { --s-done: #5b8cf0; --s-got: #00a888; --hatch-bg: color-mix(in srgb, #5b8cf0 30%, transparent); }
svg { display: block; overflow: visible; width: 100%; }
.legend { display: flex; gap: 1rem; flex-wrap: wrap; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); margin-bottom: .5rem; }
.legend span { display: inline-flex; align-items: center; gap: .375rem; }
.sw { display: inline-block; width: .625rem; height: .625rem; border-radius: 2px; flex: none; }
.sw.done { background: var(--s-done); }
.sw.got { background: var(--s-got); }
.sw.est { background: repeating-linear-gradient(45deg, var(--s-done) 0 1.5px, var(--hatch-bg) 1.5px 3.5px); }
.done { fill: var(--s-done); }
.got { fill: var(--s-got); }
.hatch-bg { fill: var(--hatch-bg); }
.hatch-line { stroke: var(--s-done); stroke-width: 2; }
.grid { stroke: var(--jus-color-global-neutrals-text-dividers); stroke-width: 1; stroke-dasharray: 2 4; }
.grid.base { stroke-dasharray: none; }
.axis { font-size: 11px; fill: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.axis.now { fill: var(--jus-color-global-neutrals-text-primary); font-weight: 600; }
.current { fill: var(--jus-color-global-icon-blue); fill-opacity: .08; }
.hit { cursor: pointer; }
.tip {
  position: absolute;
  top: 2.25rem;
  width: 11rem;
  box-sizing: border-box;
  padding: .625rem .75rem;
  border-radius: .625rem;
  background: var(--glass-bg-strong);
  -webkit-backdrop-filter: blur(16px);
  backdrop-filter: blur(16px);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-shadow);
  font-size: max(11px, .8125rem);
  display: flex;
  flex-direction: column;
  gap: .25rem;
  pointer-events: none;
  z-index: 2;
}
.tip span { display: flex; align-items: center; gap: .375rem; color: var(--jus-color-global-neutrals-text-secondary); }
.tip b { margin-left: auto; font-weight: 600; color: var(--jus-color-global-neutrals-text-primary); font-variant-numeric: tabular-nums; }
@media (max-width: 767px) { .bars { padding: .875rem calc(1rem - 1px) .625rem; } }
</style>
