<script setup lang="ts">
// 一件事的详情：什么时候、多久、当时的读数，以及事发前后那条曲线与阈值；服务出事则画各探测点的延迟。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import ChartCard from '@/components/ChartCard.vue'
import type { Line } from '@/components/LineChart.vue'
import { useSessionStore } from '@/appearance'
import { explain, get, live, serverName, type Incident, type Latency, type Point } from '@/api'
import { SERIES } from '@/charts'
import { incidentLink, incidentTitle, incidentWhy } from '@/incident'
import { lasted, moment, ms, percent, plain, speed } from '@/format'

const { t, locale } = useI18n()
const look = useSessionStore()
const route = useRoute()
const x = ref<Incident | null>(null)
const failure = ref('')
const step = ref(300)
const points = ref<Point[]>([])
const latency = ref<Latency['series']>([])
const c = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])

const end = computed(() => x.value?.closed_at ?? live.now())
/** 前后各留事情本身那么长，至少半小时。 */
const frame = computed(() => {
  const i = x.value
  if (!i) return { from: 0, to: 1 }
  const pad = Math.max(1800, Math.min(86_400, end.value - i.opened_at))
  return { from: i.opened_at - pad, to: Math.min(live.now(), end.value + pad) }
})
async function load() {
  failure.value = ''
  try {
    const i = await get<Incident>(`/incidents/${route.params.id}`)
    x.value = i
    const age = live.now() - frame.value.from
    const range = age < 86_400 ? '1d' : age < 7 * 86_400 ? '7d' : '30d'
    // 对象删掉了，或早过了保留期，就没有曲线，事情本身照样看得到
    if (!incidentLink(i) || age > 30 * 86_400) return
    if (i.kind === 'rule') {
      const h = await get<{ step: number; points: Point[] }>(`/servers/${i.subject_id}/history?range=${range}`)
      ;[step.value, points.value] = [h.step, h.points]
    } else {
      const l = await get<Latency>(`/services/latency?service=${i.subject_id}&range=${range}`)
      ;[step.value, latency.value] = [l.step, l.series]
    }
  } catch (e) {
    if (!x.value) failure.value = explain(e, t)
  }
}
watch(() => route.params.id, (id) => id && load(), { immediate: true })
// 还没结束的事，状态一变就重取
watch(() => live.snap.value?.open_incidents, () => window.setTimeout(() => route.params.id && load(), 800))

const facts = computed(() => {
  const i = x.value
  if (!i) return []
  const why = incidentWhy(i, t)
  return [
    { k: 'subject', v: i.subject },
    { k: 'opened', v: moment(i.opened_at, locale.value) },
    ...(i.closed_at ? [{ k: 'closed', v: moment(i.closed_at, locale.value) }] : []),
    { k: 'lasted', v: lasted(end.value - i.opened_at, locale.value) },
    ...(why ? [{ k: 'detail', v: why, wide: true }] : []),
  ] as { k: string; v: string; wide?: boolean }[]
})
type Chart = { lines: Line[]; format: (v: number) => string; max?: number; mark?: number; title: string }
const chart = computed<Chart | null>(() => {
  const i = x.value
  if (!i) return null
  const inside = <P extends [number, ...unknown[]]>(p: P) => p[0] >= frame.value.from && p[0] <= frame.value.to
  if (i.kind !== 'rule') {
    const name = (n: number) => (n ? serverName(n) : t('service.panel'))
    const lines = latency.value.slice(0, 8).map((s, n): Line => ({ key: String(s.prober), name: name(s.prober), color: c.value[n], points: s.points.map((p): [number, number | null] => [p[0], p[1]]).filter(inside) }))
    return lines.some((l) => l.points.length) ? { lines, format: ms, title: t('service.latency') } : null
  }
  const host = live.servers.value.find((s) => s.id === i.subject_id)?.host
  const share = (all?: number) => (v: number) => (all ? (v / all) * 100 : 0)
  // 温度没有进历史；失联没有读数，看 CPU 那条线断在哪里
  const spec = ({
    offline: { f: (p: Point) => p.cpu, format: (v: number) => percent(v, 0), max: 100 },
    cpu: { f: (p: Point) => p.cpu, format: (v: number) => percent(v, 0), max: 100 },
    memory: { f: (p: Point) => share(host?.mem_total)(p.mem), format: (v: number) => percent(v, 0), max: 100 },
    disk: { f: (p: Point) => share(host?.disk_total)(p.disk), format: (v: number) => percent(v, 0), max: 100 },
    load: { f: (p: Point) => p.load, format: plain },
    net_in: { f: (p: Point) => p.net_in, format: speed, unit: 1e6 },
    net_out: { f: (p: Point) => p.net_out, format: speed, unit: 1e6 },
    connections: { f: (p: Point) => p.tcp + p.udp, format: (v: number) => plain(Math.round(v)) },
  } as Record<string, { f: (p: Point) => number; format: (v: number) => string; max?: number; unit?: number }>)[i.metric]
  if (!spec) return null
  const line = points.value.map((p): [number, number | null] => [p.at, spec.f(p)]).filter(inside)
  if (!line.length) return null
  const title = t(i.metric === 'offline' ? 'metric.cpu' : `rule.metric.${i.metric}`)
  return { title, lines: [{ key: i.metric, name: title, color: c.value[0], points: line }], format: spec.format, max: spec.max, mark: i.metric === 'offline' || i.above === null ? undefined : i.above * (spec.unit ?? 1) }
})
</script>

<template>
  <AppHead :title="x ? incidentTitle(x, t) : t('nav.incidents')" back="/incidents">
    <span v-if="x" class="state"><i class="dot" :class="x.closed_at ? 'up' : x.kind === 'cert' ? 'partial' : 'down'" />{{ t(x.closed_at ? 'incident.over_now' : 'incident.ongoing') }}</span>
  </AppHead>
  <div class="page">
    <div v-if="failure" class="empty"><p>{{ failure }}</p><router-link class="btn" to="/incidents">{{ t('nav.back') }}</router-link></div>
    <div v-else-if="!x" class="list wait"><span class="skeleton" /></div>
    <template v-else>
      <dl class="list facts">
        <div v-for="f in facts" :key="f.k" :class="{ wide: f.wide }"><dt>{{ t(`incident.fact.${f.k}`) }}</dt><dd>{{ f.v }}</dd></div>
      </dl>
      <section v-if="chart" class="section">
        <ChartCard :title="chart.title" :lines="chart.lines" :from="frame.from" :to="frame.to" :step="step" :format="chart.format" :max="chart.max" :mark="chart.mark" />
        <p class="hint">{{ t(chart.mark === undefined ? 'incident.around' : 'incident.around_mark') }}</p>
      </section>
      <p v-if="incidentLink(x)" class="go"><router-link class="btn" :to="incidentLink(x)!">{{ t(x.kind === 'rule' ? 'incident.open_server' : 'incident.open_service') }}</router-link></p>
    </template>
  </div>
</template>

<style scoped>
.state { display: inline-flex; align-items: center; gap: .5rem; font-size: max(11px, .875rem); font-weight: 500; }
.facts { margin: 0; }
.wait { padding: 1.25rem; }
.wait .skeleton { height: 5rem; }
.hint { margin: .625rem 0 0; padding-inline: 1.25rem; font-size: max(11px, .8125rem); color: var(--jus-text-on-backdrop-secondary); }
.go { margin-top: 1.5rem; }
@media (max-width: 767px) { .hint { padding-inline: 1rem; } }
</style>
