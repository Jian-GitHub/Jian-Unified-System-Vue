<script setup lang="ts">
// 流量图上一样东西的详情：/traffic/node 是一个点（工作负载、服务、外面的去处），/traffic/edge 是一条线。
// 都有事实、请求数、延迟、流量三张曲线；工作负载多出 CPU、内存、每个 Pod、谁找它、它找谁。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AliasDialog from '@/components/AliasDialog.vue'
import AppHead from '@/components/AppHead.vue'
import ChartCard from '@/components/ChartCard.vue'
import EdgeRows from '@/components/EdgeRows.vue'
import type { Line } from '@/components/LineChart.vue'
import Segmented from '@/components/Segmented.vue'
import { useSessionStore } from '@/appearance'
import { explain, get, live, SPANS, type Curve, type EdgeDetail, type FlowEdge, type NodeDetail, type Span } from '@/api'
import { SERIES } from '@/charts'
import { errors, failing, healthOf, image, nodeLink, nodeName, rate, tone } from '@/flow'
import { bytes, ms, span, speed } from '@/format'

const { t, locale } = useI18n()
const look = useSessionStore()
const route = useRoute()
const router = useRouter()
const q = (k: string) => String(route.query[k] ?? '')
const isEdge = computed(() => route.path.endsWith('/edge'))
const range = computed<Span>({ get: () => (SPANS.includes(q('range') as Span) ? (q('range') as Span) : '1h'), set: (v) => router.replace({ query: { ...route.query, range: v } }) })
const ranges = computed(() => SPANS.map((v) => ({ value: v, label: t(`traffic.span.${v}`) })))

const node = ref<NodeDetail | null>(null)
const edge = ref<EdgeDetail | null>(null)
const failure = ref('')
const naming = ref(false)
const key = computed(() => (isEdge.value ? `/traffic/edge?${new URLSearchParams({ from: q('from'), to: q('to') })}` : `/traffic/node?${new URLSearchParams({ id: q('id') })}`))
let turn = 0
async function load() {
  // 离开这一页时网址先变，别拿别处的参数来查
  if (!route.path.startsWith('/traffic/')) return
  const mine = ++turn
  try {
    const path = `${key.value}&range=${range.value}`
    const d = isEdge.value ? { e: await get<EdgeDetail>(path), n: null } : { e: null, n: await get<NodeDetail>(path) }
    if (mine !== turn) return
    ;[edge.value, node.value, failure.value] = [d.e, d.n, '']
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
watch(key, () => {
  edge.value = node.value = null
  load()
}, { immediate: true })
watch(range, load)
const poll = window.setInterval(() => !document.hidden && load(), 30_000)
onBeforeUnmount(() => {
  clearInterval(poll)
  turn++
})

const back = computed(() => (range.value === '1h' ? '/traffic' : `/traffic?range=${range.value}`))
const title = computed(() => {
  if (edge.value) return `${nodeName(edge.value.from, t)} → ${nodeName(edge.value.to, t)}`
  return node.value ? nodeName(node.value.node, t) : isEdge.value ? t('traffic.lines') : q('id').split('/').pop()!
})
const state = computed(() => {
  const e = edge.value?.edge
  if (e) return e.rps ? tone(failing(e)) : null
  const n = node.value?.node
  return n ? healthOf(n) : null
})

type Fact = { k: string; v: string; wide?: boolean; to?: string }
const codes = (list: FlowEdge[]) => {
  const all: Record<string, number> = {}
  for (const e of list) for (const [c, v] of Object.entries(e.codes)) all[c] = (all[c] ?? 0) + v
  const sum = Object.values(all).reduce((a, b) => a + b, 0)
  return Object.entries(all).sort((a, b) => b[1] - a[1]).map(([c, v]) => ({ code: c === '0' ? t('traffic.no_answer') : c, tone: c[0] === '4' ? 'partial' : c[0] === '5' || c === '0' ? 'down' : 'up', share: v / sum, rate: rate(v, t) }))
}
const inbound = computed(() => (node.value?.edges ?? []).filter((e) => e.to === node.value!.node.id))
const outbound = computed(() => (node.value?.edges ?? []).filter((e) => e.from === node.value!.node.id))
const answers = computed(() => codes(edge.value ? (edge.value.edge ? [edge.value.edge] : []) : inbound.value.length ? inbound.value : outbound.value))
const facts = computed<Fact[]>(() => {
  const out: Fact[] = []
  const add = (k: string, v: string | null | undefined | false, wide = false) => v && out.push({ k, v, wide })
  const e = edge.value?.edge
  if (e) {
    add('rate', e.rps > 0 && rate(e.rps, t))
    add('errors', e.rps > 0 && errors(failing(e)))
    add('latency', e.p50 !== null && [e.p50, e.p95, e.p99].map((v) => (v === null ? '—' : ms(v))).join(' / '), true)
    add('bytes', speed(e.bytes))
    add('protocol', [e.protocols.join(' + ').toUpperCase(), e.secure !== null && t(e.secure ? 'traffic.mtls' : 'traffic.plain')].filter(Boolean).join(' · '))
  }
  const n = node.value
  if (n) {
    const x = n.node
    add('original', x.name !== x.original && x.original)
    if (x.server) out.push({ k: 'server', v: x.ns, to: `/servers/${x.server}` })
    else add('namespace', x.ns)
    add('kind', x.kind !== 'workload' && t(`traffic.kind.${x.kind}`), true)
    add('replicas', x.replicas && t('traffic.ready', { a: x.replicas[0], b: x.replicas[1] }))
    add('rate', x.rps_in > 0 && rate(x.rps_in, t))
    add('errors', x.rps_in > 0 && errors(x.failed_in / x.rps_in))
    add('sends', x.rps_out > 0 && rate(x.rps_out, t))
    add('sidecar', x.meshed !== null && t(x.meshed ? 'traffic.yes' : 'traffic.no'))
    add('image', n.pods.length > 0 && [...new Set(n.pods.map(image))].join(', '), true)
  }
  return out
})

const c = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])
type Spec = { key: string; title: string; now?: string; sub?: string; lines: Line[]; format: (v: number) => string; base?: 1000 | 1024 }
const curve = computed<Curve | null>(() => edge.value?.curve ?? node.value?.curve ?? null)
const charts = computed<Spec[]>(() => {
  const p = curve.value?.points ?? []
  const last = p[p.length - 1]
  const line = (key: string, name: string, color: string, f: (x: (typeof p)[number]) => number | null): Line => ({ key, name, color, points: p.map((x) => [x.at, f(x)]) })
  const out: Spec[] = []
  const most = p.reduce((a, x) => Math.max(a, x.ok + x.refused + x.failed), 0)
  if (most > 0) {
    // 一张图里用同一个单位，刻度与读数才对得上
    const say = (v: number) => rate(v, t, most)
    const lines = [line('ok', t('traffic.code.ok'), c.value[0], (x) => x.ok)]
    if (p.some((x) => x.refused > 0)) lines.push(line('refused', '4xx', c.value[3], (x) => x.refused))
    if (p.some((x) => x.failed > 0)) lines.push(line('failed', t('traffic.code.failed'), c.value[7], (x) => x.failed))
    out.push({ key: 'rate', title: t(node.value && !node.value.inward ? 'traffic.chart.sent' : 'traffic.chart.rate'), now: say(last.ok + last.refused + last.failed), lines, format: say })
    const q = [...p].reverse().find((x) => x.p95 !== null)
    if (q) out.push({ key: 'latency', title: t('traffic.chart.latency'), now: `p95 ${ms(q.p95!)}`, lines: [line('p50', 'p50', c.value[0], (x) => x.p50), line('p95', 'p95', c.value[1], (x) => x.p95), line('p99', 'p99', c.value[6], (x) => x.p99)], format: ms })
  }
  if (last) out.push({ key: 'bytes', title: t('traffic.chart.bytes'), now: speed(last.bytes), lines: [line('bytes', t('traffic.chart.bytes'), c.value[0], (x) => x.bytes)], format: speed })
  const u = node.value?.usage
  if (u) {
    // 发过几次版就有几个旧 Pod；只画最近还活着的八个
    const pick = (rows: { pod: string; points: [number, number][] }[]) => [...rows].sort((a, b) => b.points[b.points.length - 1][0] - a.points[a.points.length - 1][0]).slice(0, 8)
    const lines = (rows: { pod: string; points: [number, number][] }[]) => pick(rows).map((r, i): Line => ({ key: r.pod, name: r.pod, color: c.value[i], points: r.points }))
    const now = (rows: { points: [number, number][] }[]) => rows.reduce((a, r) => (r.points[r.points.length - 1][0] >= curve.value!.to - curve.value!.step ? a + r.points[r.points.length - 1][1] : a), 0)
    const cores = (v: number) => (v < 1 ? `${(v * 1000).toFixed(v < 0.01 && v > 0 ? 1 : 0)}m` : v.toFixed(2))
    if (u.cpu.length) out.push({ key: 'cpu', title: 'CPU', now: cores(now(u.cpu)), sub: t('traffic.cores'), lines: lines(u.cpu), format: cores })
    if (u.mem.length) out.push({ key: 'mem', title: t('metric.memory'), now: bytes(now(u.mem)), lines: lines(u.mem), format: bytes, base: 1024 })
  }
  return out
})
</script>

<template>
  <AppHead :title="title" :back="back">
    <span v-if="state" class="state"><i class="dot" :class="state" /><span class="word">{{ t(`traffic.health.${state}`) }}</span></span>
    <button v-if="node" type="button" class="btn" @click="naming = true">{{ t('alias.title') }}</button>
  </AppHead>

  <div class="page">
    <div v-if="failure" class="notice error top" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
    <template v-if="!failure || curve">
      <dl v-if="facts.length" class="list facts">
        <div v-for="f in facts" :key="f.k" :class="{ wide: f.wide }"><dt>{{ t(`traffic.fact.${f.k}`) }}</dt><dd><router-link v-if="f.to" :to="f.to" class="link">{{ f.v }}</router-link><template v-else>{{ f.v }}</template></dd></div>
      </dl>
      <div v-if="edge" class="ends">
        <router-link v-for="n in [edge.from, edge.to]" :key="n.id" :to="nodeLink(n.id, range)" class="list row end">
          <i class="dot" :class="healthOf(n) ?? ''" />
          <span class="row-main"><span class="row-title">{{ nodeName(n, t) }}</span><span class="row-sub">{{ n.ns || t(`traffic.kind.${n.kind}`) }}</span></span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </router-link>
      </div>

      <div class="page-bar tools">
        <Segmented v-model="range" :options="ranges" :label="t('range.label')" />
        <template v-if="node">
          <span class="grow" />
          <router-link class="btn" :to="{ path: '/traffic', query: { view: 'orbit', at: node.node.id } }">{{ t('traffic.orbit.open') }}</router-link>
          <router-link class="btn" :to="{ path: '/traffic', query: { svc: node.node.id, fold: 'none' } }">{{ t('traffic.only') }}</router-link>
        </template>
      </div>
      <AliasDialog v-if="node" v-model="naming" :node="node.node" @saved="load" />
      <div v-if="!curve" class="chart-grid"><div v-for="i in 3" :key="i" class="card wait"><span class="skeleton" /></div></div>
      <div v-else-if="!charts.length" class="list"><p class="list-empty">{{ t('traffic.none') }}</p></div>
      <div v-else class="chart-grid">
        <ChartCard v-for="x in charts" :key="x.key" :title="x.title" :now="x.now" :sub="x.sub" :lines="x.lines" :from="curve.from" :to="curve.to" :step="curve.step" :format="x.format" :base="x.base" />
      </div>

      <section v-if="answers.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('traffic.codes') }}</h2></div>
        <div class="list codes">
          <div v-for="a in answers" :key="a.code"><b>{{ a.code }}</b><span class="gauge"><i :class="a.tone" :style="{ width: `${Math.max(1, a.share * 100)}%` }" /></span><span class="num">{{ errors(a.share) }}</span><span class="num muted">{{ a.rate }}</span></div>
        </div>
      </section>

      <template v-if="node">
        <section v-if="inbound.length" class="section">
          <div class="section-head"><h2 class="section-title">{{ t('traffic.inbound') }}</h2></div>
          <EdgeRows :edges="inbound" :nodes="node.peers" :range="range" side="from" />
        </section>
        <section v-if="outbound.length" class="section">
          <div class="section-head"><h2 class="section-title">{{ t('traffic.outbound') }}</h2></div>
          <EdgeRows :edges="outbound" :nodes="node.peers" :range="range" side="to" />
        </section>
        <section v-if="node.pods.length" class="section">
          <div class="section-head"><h2 class="section-title">Pod</h2></div>
          <div class="list">
            <div v-for="p in node.pods" :key="p.name" class="row">
              <i class="dot" :class="p.ready ? 'up' : 'down'" />
              <div class="row-main">
                <div class="row-title pod">{{ p.name }}</div>
                <div class="row-sub pod">{{ [p.node, p.since && t('traffic.age', { span: span(live.now() - p.since, locale, 'long') }), image(p)].filter(Boolean).join(' · ') }}</div>
              </div>
              <div class="row-end">
                <span :class="p.ready ? 'muted' : 'bad'">{{ p.trouble || t(p.ready ? 'traffic.pod.ready' : 'traffic.pod.not_ready') }}</span>
                <span v-if="p.restarts" class="muted">{{ t('traffic.restarts', { n: p.restarts }, p.restarts) }}</span>
              </div>
            </div>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>

<style scoped>
.state { display: inline-flex; align-items: center; gap: .5rem; font-size: max(11px, .875rem); font-weight: 500; }
/* 窄手机上只留圆点，字交给读屏，名字才不会被挤碎 */
@media (max-width: 399px) { .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; } }
.top { margin-bottom: 1.25rem; }
.facts { margin: 0; }
.ends { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; margin-top: .75rem; }
.ends .end { padding: .625rem calc(1.25rem - 1px); }
.end .row-main { display: flex; flex-direction: column; }
.end::before { display: none; }
.tools { margin: 1.25rem 0 1rem; padding: 0; gap: .625rem; }
.wait { height: auto; padding: .875rem calc(1.25rem - 1px); }
.wait .skeleton { height: 11rem; }
.codes { padding: .75rem calc(1.25rem - 1px); display: grid; gap: .5rem; font-size: max(12px, .875rem); }
.codes > div { display: grid; grid-template-columns: 5rem minmax(0, 1fr) 3.75rem 6rem; align-items: center; gap: .875rem; }
.codes b { font-weight: 600; font-variant-numeric: tabular-nums; }
.codes .num { text-align: right; }
/* 别叫 .bar：那是页头根元素的类名，作用域样式会落到子组件的根上 */
.gauge { height: 6px; border-radius: 3px; background: var(--argus-none); overflow: hidden; }
.gauge i { display: block; height: 100%; border-radius: 3px; background: var(--argus-up); }
.gauge .partial { background: var(--argus-warn); }
.gauge .down { background: var(--argus-down); }
.pod { white-space: normal; overflow-wrap: anywhere; }
.row-end { font-size: max(11px, .8125rem); }
.bad { color: var(--jus-color-global-functional-error-text); }
@media (max-width: 767px) {
  .ends { grid-template-columns: minmax(0, 1fr); gap: .625rem; }
  .ends .end { padding-inline: calc(1rem - 1px); }
  .codes { padding-inline: calc(1rem - 1px); }
  .codes > div { grid-template-columns: 3.5rem minmax(0, 1fr) 3.25rem 5.25rem; gap: .625rem; }
}
</style>
