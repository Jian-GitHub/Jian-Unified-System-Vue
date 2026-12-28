<script setup lang="ts">
// 一张曲线卡：标题、此刻的值、曲线、图例。各块的高度都是定好的，等数据、没有数据、悬停时卡片一样大。点卡片任何地方放大，放大后多出每条线的最低、平均、最高。

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import LineChart, { type Line } from '@/components/LineChart.vue'

const props = defineProps<{
  title: string
  now?: string
  sub?: string
  lines: Line[]
  from: number
  to: number
  step: number
  format: (v: number) => string
  max?: number
  base?: 1000 | 1024
  /** 一条虚线，例如告警的阈值。 */
  mark?: number
  loading?: boolean
}>()
const { t } = useI18n()
const big = ref(false)

const stats = computed(() =>
  props.lines.flatMap((l) => {
    const v = l.points.filter((p) => p[0] >= props.from && p[1] !== null).map((p) => p[1]!)
    if (!v.length) return []
    return [{ ...l, min: v.reduce((a, b) => Math.min(a, b)), avg: v.reduce((a, b) => a + b, 0) / v.length, max: v.reduce((a, b) => Math.max(a, b)) }]
  }),
)
const ready = computed(() => !props.loading && stats.value.length > 0)
const chart = computed(() => ({ lines: props.lines, from: props.from, to: props.to, step: props.step, format: props.format, max: props.max, base: props.base, mark: props.mark, label: props.title }))
</script>

<template>
  <div class="card plot" :class="{ open: ready }" @click="big = ready">
    <div class="cap">
      <button type="button" class="card-title name" :disabled="!ready" :aria-label="t('chart.enlarge', { name: title })" @click.stop="big = true">{{ title }}</button>
      <span class="now">{{ now }}<small v-if="sub">{{ sub }}</small></span>
    </div>
    <span v-if="loading" class="skeleton" />
    <p v-else-if="!stats.length" class="none">{{ t('server.no_history') }}</p>
    <LineChart v-else v-bind="chart" />
    <div class="key"><span v-for="l in lines" :key="l.key"><i :style="{ background: l.color }" /><em>{{ l.name }}</em></span></div>
  </div>
  <HDialog v-model="big" wide :title="title">
    <LineChart v-bind="chart" :height="280" />
    <div v-if="stats.length" class="wrap">
      <table class="h-table stats">
        <thead><tr><th /><th class="r">{{ t('chart.min') }}</th><th class="r">{{ t('chart.avg') }}</th><th class="r">{{ t('chart.max') }}</th></tr></thead>
        <tbody>
          <tr v-for="s in stats" :key="s.key"><td><i :style="{ background: s.color }" />{{ s.name }}</td><td class="r">{{ format(s.min) }}</td><td class="r">{{ format(s.avg) }}</td><td class="r">{{ format(s.max) }}</td></tr>
        </tbody>
      </table>
    </div>
  </HDialog>
</template>

<style scoped>
.plot { height: auto; min-width: 0; padding: .875rem calc(1.25rem - 1px); gap: .625rem; justify-content: flex-start; }
.plot.open { cursor: zoom-in; }
.cap { display: flex; justify-content: space-between; align-items: flex-start; gap: .75rem; height: 2.25rem; }
.name { min-width: 0; padding: 0; border: 0; background: none; font-family: inherit; text-align: left; line-height: 1.25rem; cursor: inherit; }
.name:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 4px; border-radius: 2px; }
.now { text-align: right; font-size: max(12px, .875rem); font-weight: 600; line-height: 1.25rem; font-variant-numeric: tabular-nums; white-space: pre; }
.now small { display: block; font-size: max(11px, .6875rem); line-height: 1rem; font-weight: 400; color: var(--jus-color-global-neutrals-text-secondary); }
.plot .skeleton, .none { height: 132px; }
.none { margin: 0; display: grid; place-items: center; text-align: center; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); }
.key { min-height: 1rem; line-height: 1rem; display: flex; flex-wrap: wrap; gap: .25rem 1rem; font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); }
.key span { display: inline-flex; align-items: center; gap: .3125rem; min-width: 0; }
.key em { font-style: normal; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.key i, .stats i { flex: none; display: inline-block; width: .5rem; height: .5rem; border-radius: 2px; }
.stats i { margin-right: .5rem; }
.stats td { font-variant-numeric: tabular-nums; }
.stats td:first-child { overflow-wrap: anywhere; }
.stats .r { white-space: nowrap; padding-left: .5rem; }
.wrap { margin-top: 1.25rem; overflow-y: auto; }
@media (max-width: 767px) { .plot { min-height: 0; padding: .875rem calc(1rem - 1px); border-radius: 1rem; } }
</style>
