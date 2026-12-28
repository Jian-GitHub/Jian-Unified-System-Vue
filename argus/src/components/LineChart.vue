<script setup lang="ts">
// 折线：一根 y 轴、2px 的线，只有一条时下面铺一层淡色。相邻两点隔得比正常远（step 的 2.5 倍以上）说明中间没有数据，线在那里断开。
// 线抚平过（charts.ts 的 smooth），悬停读到的是原值。悬停或按住滑动出现竖线与数值；键盘聚焦后左右键逐点走，读屏念出当前点。标题与此刻的值由外面的卡片写。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { curve, niceMax, smooth, type Pt } from '@/charts'
import { when } from '@/format'

export interface Line {
  key: string
  name: string
  color: string
  points: [number, number | null][]
}
const props = withDefaults(
  defineProps<{
    lines: Line[]
    from: number
    to: number
    step: number
    format: (v: number) => string
    /** 固定的上限（百分比图是 100）；不给就取整到数据的上方。 */
    max?: number
    base?: 1000 | 1024
    height?: number
    /** 一条虚线，例如告警的阈值。 */
    mark?: number
    label: string
  }>(),
  { base: 1000, height: 132 },
)
const { locale } = useI18n()

const box = ref<HTMLElement | null>(null)
const width = ref(280)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => (width.value = Math.max(160, e.contentRect.width)))
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

const TOP = 8
const BOTTOM = 20
const top = computed(() => props.max ?? niceMax(Math.max(0, props.mark ?? 0, ...props.lines.flatMap((l) => l.points.map((p) => p[1] ?? 0))), props.base))
const ticks = computed(() => [0, top.value / 2, top.value])
/** 刻度的位置留得一样宽，并排的几张图起点才对得齐。 */
const left = computed(() => Math.max(64, Math.max(...ticks.value.map((v) => props.format(v).length)) * 6.2 + 8))
const x = (at: number) => left.value + ((at - props.from) / Math.max(1, props.to - props.from)) * (width.value - left.value - 1)
const y = (v: number) => TOP + (props.height - TOP - BOTTOM) * (1 - Math.min(v, top.value) / top.value)

const drawn = computed(() =>
  props.lines.map((l) => {
    let d = ''
    let area = ''
    let run: Pt[] = []
    const lone: Pt[] = []
    const line: Pt[] = []
    const flush = () => {
      if (run.length === 1) lone.push(run[0])
      if (run.length > 1) {
        const even = smooth(run)
        const path = curve(even)
        line.push(...even)
        d += path
        area += `${path}L${run[run.length - 1][0].toFixed(1)},${y(0)}L${run[0][0].toFixed(1)},${y(0)}Z`
      }
      run = []
    }
    let before = -Infinity
    for (const [at, v] of l.points) {
      if (at < props.from || v === null) {
        flush()
        continue
      }
      if (at - before > props.step * 2.5) flush()
      run.push([x(at), y(v)])
      before = at
    }
    flush()
    return { ...l, d, area, lone, line: line.concat(lone) }
  }),
)

const long = computed(() => props.to - props.from > 2 * 86_400)
const times = computed(() => {
  const w = width.value - left.value
  const n = w > 420 ? 4 : w > 220 ? 3 : 2
  const o: Intl.DateTimeFormatOptions = long.value
    ? { month: 'numeric', day: 'numeric' }
    : props.to - props.from > 3600
      ? { hour: '2-digit', minute: '2-digit' }
      : { hour: '2-digit', minute: '2-digit', second: '2-digit' }
  return Array.from({ length: n }, (_, i) => {
    const at = props.from + ((props.to - props.from) * i) / (n - 1)
    return { at, text: when(at, locale.value, o), anchor: i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }
  })
})

// ── 悬停：所有线共用一个时刻
const stamps = computed(() => [...new Set(props.lines.flatMap((l) => l.points.filter((p) => p[1] !== null && p[0] >= props.from).map((p) => p[0])))].sort((a, b) => a - b))
const at = ref<number | null>(null)
const tip = computed(() => {
  if (at.value === null) return null
  const here = x(at.value)
  const rows = drawn.value
    // 圆点落在画出来的线上
    .map((l) => ({ ...l, cy: l.line.reduce((a, b) => (Math.abs(b[0] - here) < Math.abs(a[0] - here) ? b : a), l.line[0] ?? [0, 0])[1], v: l.points.find((p) => p[0] === at.value)?.[1] ?? null }))
    .filter((r): r is typeof r & { v: number } => r.v !== null)
  if (!rows.length) return null
  return { x: x(at.value), rows, time: when(at.value, locale.value, long.value ? { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' } : { hour: '2-digit', minute: '2-digit', second: props.step < 60 ? '2-digit' : undefined }) }
})
function near(e: PointerEvent) {
  const r = box.value!.getBoundingClientRect()
  const want = props.from + ((e.clientX - r.left - left.value) / (width.value - left.value)) * (props.to - props.from)
  const best = stamps.value.reduce((a, b) => (Math.abs(b - want) < Math.abs(a - want) ? b : a), stamps.value[0])
  at.value = best !== undefined && Math.abs(best - want) <= Math.max(props.step * 2, (props.to - props.from) / 40) ? best : null
}
function walk(e: KeyboardEvent, by: number) {
  const s = stamps.value
  if (!s.length) return
  const i = at.value === null ? s.length : s.indexOf(at.value)
  at.value = s[Math.min(s.length - 1, Math.max(0, i + by))]
  e.preventDefault()
}
const spoken = computed(() => (tip.value ? `${tip.value.time}: ${tip.value.rows.map((r) => `${r.name} ${props.format(r.v)}`).join(', ')}` : ''))
</script>

<template>
  <div ref="box" class="chart" tabindex="0" role="group" :aria-label="label" @pointermove="near" @pointerdown="near" @pointerleave="at = null"
       @blur="at = null" @keydown.left="walk($event, -1)" @keydown.right="walk($event, 1)" @keydown.esc="at = null">
    <svg :width="width" :height="height" :viewBox="`0 0 ${width} ${height}`" aria-hidden="true">
      <g v-for="v in ticks" :key="v">
        <line :x1="left" :x2="width" :y1="y(v)" :y2="y(v)" class="grid" />
        <text x="0" :y="y(v) + 4" class="axis">{{ format(v) }}</text>
      </g>
      <text v-for="p in times" :key="p.at" :x="x(p.at)" :y="height - 3" :text-anchor="p.anchor" class="axis">{{ p.text }}</text>
      <line v-if="mark !== undefined && mark <= top" :x1="left" :x2="width" :y1="y(mark)" :y2="y(mark)" class="mark-line" />
      <template v-for="l in drawn" :key="l.key">
        <path v-if="lines.length === 1" :d="l.area" :fill="l.color" fill-opacity=".1" />
        <path :d="l.d" fill="none" :stroke="l.color" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" />
        <circle v-for="([cx, cy], i) in l.lone" :key="i" :cx="cx" :cy="cy" r="2" :fill="l.color" />
      </template>
      <g v-if="tip">
        <line :x1="tip.x" :x2="tip.x" :y1="TOP" :y2="y(0)" class="cross" />
        <circle v-for="r in tip.rows" :key="r.key" :cx="tip.x" :cy="r.cy" r="4" :fill="r.color" class="mark" />
      </g>
    </svg>
    <div v-if="tip" class="tip" :class="{ flip: tip.x > width / 2 }" :style="tip.x > width / 2 ? { right: `${width - tip.x + 10}px` } : { left: `${tip.x + 10}px` }">
      <span class="time">{{ tip.time }}</span>
      <span v-for="r in tip.rows" :key="r.key" class="item"><i :style="{ background: r.color }" /><span v-if="lines.length > 1" class="n">{{ r.name }}</span><b>{{ format(r.v) }}</b></span>
    </div>
    <span class="visually-hidden" aria-live="polite">{{ spoken }}</span>
  </div>
</template>

<style scoped>
.chart { position: relative; touch-action: pan-y; border-radius: .25rem; }
.chart:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 4px; }
svg { display: block; width: 100%; overflow: visible; }
.grid { stroke: var(--jus-color-global-neutrals-text-dividers); stroke-width: 1; }
.axis { font-size: 11px; fill: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.cross { stroke: var(--jus-color-global-neutrals-text-secondary); stroke-width: 1; opacity: .5; }
.mark-line { stroke: var(--argus-down); stroke-width: 1.5; stroke-dasharray: 5 4; }
.mark { stroke: var(--jus-color-icarus-surface); stroke-width: 2; }
.tip {
  position: absolute; top: 0; z-index: 3; pointer-events: none; max-width: 14rem;
  display: flex; flex-direction: column; gap: .125rem; padding: .4375rem .625rem; border-radius: .5rem;
  font-size: max(11px, .75rem); line-height: 1.125rem; white-space: nowrap;
  background: var(--glass-bg-strong); -webkit-backdrop-filter: blur(16px); backdrop-filter: blur(16px);
  border: 1px solid var(--glass-border); box-shadow: var(--glass-shadow);
}
.time { color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.item { display: flex; align-items: center; gap: .375rem; min-width: 0; }
.item i { flex: none; width: .5rem; height: .5rem; border-radius: 2px; }
.item .n { overflow: hidden; text-overflow: ellipsis; color: var(--jus-color-global-neutrals-text-secondary); }
.item b { margin-left: auto; padding-left: .5rem; font-weight: 600; font-variant-numeric: tabular-nums; }
</style>
