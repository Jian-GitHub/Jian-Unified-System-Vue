<script setup lang="ts">
// 趋势图：按日、按周或按月。每段一根“做了”（估算的部分用斜纹叠在顶上）；按月时旁边再一根“收到”（按收款月）。
// 一条折线是滚动平均：看走势，不看单段的起伏。同一根轴、同一个单位（不做双轴）；中性墨色，不与柱子的颜色争。
// 一根 y 轴；悬停或点按某一段出现数字；读屏与无色觉用户读下面隐藏的表格。配色在两种主题下都过了色觉校验。
// 段很多（按日 31 段、按周 26 段）时只隔几段标一个刻度，柱子变窄但不小于 3px。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { money, tag } from '@/format'

export interface Bucket {
  key: string
  /** 轴上的短标签；空 = 这一段不标 */
  label: string
  /** 提示与表格里的完整名字 */
  long: string
  services: string
  estimated: string
  /** 只有按月时有 */
  received?: string
  /** 滚动平均（与 services 同单位）；空 = 这一段不画折线 */
  avg?: string
}
const props = defineProps<{ items: Bucket[]; current?: string; caption: string; avgLabel?: string; height?: number }>()
const emit = defineEmits<{ pick: [string] }>()
const items = computed(() => props.items)
const paired = computed(() => props.items.some((x) => x.received !== undefined))
const { t, locale } = useI18n()

const box = ref<HTMLElement | null>(null)
const width = ref(600)
let ro: ResizeObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(([e]) => (width.value = Math.max(240, e.contentRect.width)))
  if (box.value) ro.observe(box.value)
})
onBeforeUnmount(() => ro?.disconnect())

// 图高：默认 168；与旁边的卡并排时由页面给出，两张卡一样高
const H = computed(() => Math.max(168, Math.min(360, props.height ?? 168)))
const top = 12
const bottom = 24
const left = 40

const hasAvg = computed(() => items.value.some((x) => x.avg !== undefined))
const max = computed(() => {
  const m = Math.max(1, ...items.value.flatMap((x) => [Number(x.services), Number(x.received ?? 0), Number(x.avg ?? 0)]))
  // 取个整（细一些的台阶，最高的柱子占到图高的 2/3 以上）
  const p = 10 ** Math.floor(Math.log10(m))
  return [1, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((v) => v >= m)!
})
const y = (cents: number) => top + (H.value - top - bottom) * (1 - cents / max.value)
const step = computed(() => (width.value - left) / Math.max(1, items.value.length))
const bar = computed(() => Math.max(3, Math.min(paired.value ? 12 : 16, step.value / (paired.value ? 4 : 1.8))))
// 标签放不下时隔几段标一个
// 按最长的标签估宽度：拉丁字符约 6.5px、中日韩字符约 11px，再留 10px 间隔
const labelWidth = computed(() => Math.max(...items.value.map((x) => [...x.label].reduce((w, ch) => w + (/[\u2E80-\uFFFF]/.test(ch) ? 11 : 6.5), 0)), 20) + 10)
const every = computed(() => Math.max(1, Math.ceil(labelWidth.value / step.value)))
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
const anchor = computed(() => {
  const i = items.value.findIndex((x) => x.key === props.current)
  return i >= 0 ? i : items.value.length - 1
})
const cols = computed(() =>
  items.value.map((m, i) => {
    const x0 = left + i * step.value + step.value / 2
    const done = Number(m.services)
    const est = Number(m.estimated)
    const got = Number(m.received ?? 0)
    const xa = paired.value ? x0 - bar.value - 1 : x0 - bar.value / 2
    const xb = x0 + 1
    const base = y(0)
    return {
      ...m,
      x0,
      known: column(xa, y(done - est), base, est === 0),
      estimate: est > 0 ? column(xa, y(done), y(done - est) - (done - est > 0 ? 2 : 0), true) : '',
      got: paired.value ? column(xb, y(got), base, true) : '',
      // 刻度以“当前”那一段为基准隔段标注（没有当前就从最后一段往回数），当前段一定有标签、不与邻居挤在一起
      tick: (((i - anchor.value) % every.value) + every.value) % every.value === 0 ? m.label : '',
    }
  }),
)
// 折线：相邻两段都有平均值才连起来；只有一个点的孤段画成一个小圆点
const line = computed(() => {
  let d = ''
  let open = false
  cols.value.forEach((c) => {
    if (c.avg === undefined) {
      open = false
      return
    }
    d += `${open ? 'L' : 'M'}${c.x0.toFixed(1)},${y(Number(c.avg)).toFixed(1)}`
    open = true
  })
  return d
})
const lone = computed(() =>
  cols.value.filter((c, i) => c.avg !== undefined && cols.value[i - 1]?.avg === undefined && cols.value[i + 1]?.avg === undefined),
)
const hover = ref<number | null>(null)
const tip = computed(() => (hover.value === null ? null : cols.value[hover.value]))
</script>

<template>
  <div ref="box" class="bars">
    <div class="legend" aria-hidden="true">
      <span><i class="sw done" />{{ t('overview.chart.done') }}</span>
      <span><i class="sw est" />{{ t('overview.chart.estimated') }}</span>
      <span v-if="paired"><i class="sw got" />{{ t('overview.chart.received') }}</span>
      <span v-if="hasAvg && avgLabel"><i class="sw avg" />{{ avgLabel }}</span>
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
      <g v-for="(c, i) in cols" :key="c.key">
        <rect v-if="c.key === current" :x="c.x0 - step / 2 + 1" :y="top - 6" :width="Math.max(2, step - 2)" :height="H - top - bottom + 6" :rx="Math.min(6, step / 3)" class="current" />
        <!-- 柱子从底线长上来，一根接一根（最初版图表的动画）；换时段时是新柱子，再长一遍 -->
        <g class="grow" :style="{ animationDelay: `${Math.min(i * 14, 420)}ms` }">
          <path :d="c.known" class="done" />
          <path :d="c.estimate" class="est" fill="url(#heph-hatch)" />
          <path v-if="c.got" :d="c.got" class="got" />
        </g>
        <text v-if="c.tick" :x="c.x0" :y="H - 6" class="axis" :class="{ now: c.key === current }" text-anchor="middle">{{ c.tick }}</text>
        <line v-if="hover === i" :x1="c.x0" :x2="c.x0" :y1="top - 6" :y2="y(0)" class="cross" />
        <!-- 命中区：整列，比柱子大得多 -->
        <rect :x="c.x0 - step / 2" :y="0" :width="step" :height="H" fill="transparent" class="hit"
              @mouseenter="hover = i" @click="hover = i; emit('pick', c.key)" />
      </g>
      <g v-if="line" :key="cols[0]?.key" class="trend" pointer-events="none">
        <path :d="line" class="avg-halo draw" pathLength="1" />
        <path :d="line" class="avg draw" pathLength="1" />
        <circle v-for="c in lone" :key="'l' + c.key" :cx="c.x0" :cy="y(Number(c.avg))" r="2.5" class="avg-dot" />
        <circle v-if="tip && tip.avg !== undefined" :cx="tip.x0" :cy="y(Number(tip.avg))" r="4" class="avg-mark" />
      </g>
    </svg>
    <div v-if="tip" class="tip" :style="{ left: `min(max(0px, ${tip.x0}px - 6.5rem), calc(100% - 13rem))` }">
      <strong>{{ tip.long }}</strong>
      <span><i class="sw done" />{{ t('overview.chart.done') }}<b>{{ money(tip.services, locale) }}</b></span>
      <span v-if="tip.estimated !== '0'"><i class="sw est" />{{ t('overview.chart.estimated') }}<b>{{ money(tip.estimated, locale) }}</b></span>
      <span v-if="tip.received !== undefined"><i class="sw got" />{{ t('overview.chart.received') }}<b>{{ money(tip.received, locale) }}</b></span>
      <span v-if="tip.avg !== undefined && avgLabel"><i class="sw avg" />{{ avgLabel }}<b>{{ money(tip.avg, locale) }}</b></span>
    </div>
    <table class="visually-hidden">
      <caption>{{ caption }}</caption>
      <tr><th>{{ t('overview.chart.period') }}</th><th>{{ t('overview.chart.done') }}</th><th>{{ t('overview.chart.estimated') }}</th><th v-if="paired">{{ t('overview.chart.received') }}</th><th v-if="hasAvg">{{ avgLabel }}</th></tr>
      <tr v-for="m in items" :key="m.key">
        <td>{{ m.long }}</td><td>{{ money(m.services, locale) }}</td><td>{{ money(m.estimated, locale) }}</td><td v-if="paired">{{ money(m.received ?? '0', locale) }}</td><td v-if="hasAvg">{{ m.avg === undefined ? '—' : money(m.avg, locale) }}</td>
      </tr>
    </table>
  </div>
</template>

<style scoped>
.grow { transform-box: fill-box; transform-origin: 50% 100%; animation: grow .6s cubic-bezier(.2, .7, .2, 1) both; }
@keyframes grow { from { transform: scaleY(0); } }
.draw { stroke-dasharray: 1; animation: draw .9s cubic-bezier(.4, 0, .2, 1) .35s both; }
@keyframes draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
@media (prefers-reduced-motion: reduce) { .grow, .draw { animation: none; } }
.bars {
  position: relative;
  padding: 1rem calc(1.25rem - 1px) .75rem;
  --s-done: #3B68C8;
  --s-got: #00a080;
  --hatch-bg: color-mix(in srgb, #3B68C8 28%, transparent);
  --s-avg: #1d1d1f;
  --s-surface: #fff;
}
[data-theme="dark"] .bars { --s-done: #5b8cf0; --s-got: #00a888; --hatch-bg: color-mix(in srgb, #5b8cf0 30%, transparent); --s-avg: #f5f5f7; --s-surface: #2c2c2e; }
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
/* 折线：2px 墨色，底下一圈 3px 的面色描边，从柱子上穿过时仍分得清；悬停时一条竖线和 8px 的点 */
.sw.avg { height: 2px; width: .875rem; border-radius: 1px; background: var(--s-avg); }
.avg { fill: none; stroke: var(--s-avg); stroke-width: 2; stroke-linejoin: round; stroke-linecap: round; }
.avg-halo { fill: none; stroke: var(--s-surface); stroke-width: 5; stroke-linejoin: round; stroke-linecap: round; opacity: .9; }
.avg-dot { fill: var(--s-avg); }
.avg-mark { fill: var(--s-avg); stroke: var(--s-surface); stroke-width: 2; }
.cross { stroke: var(--jus-color-global-neutrals-text-secondary); stroke-width: 1; opacity: .45; }
.tip {
  position: absolute;
  top: 2.25rem;
  width: 13rem;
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
.tip span { display: flex; align-items: center; gap: .375rem; color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; }
.tip b { margin-left: auto; font-weight: 600; color: var(--jus-color-global-neutrals-text-primary); font-variant-numeric: tabular-nums; }
@media (max-width: 767px) { .bars { padding: .875rem calc(1rem - 1px) .625rem; } }
</style>
