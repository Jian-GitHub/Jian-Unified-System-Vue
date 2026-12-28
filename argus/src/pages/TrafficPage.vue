<script setup lang="ts">
// 流量：谁在找谁。上面是图，下面是同一份数据的列表，再下面是这段时间没有流量的工作负载。
// 图有三种看法：流向（从左到右，说得清请求怎么走）、星系（谁和谁连得紧）、地球（请求从哪里来，OriginPanel）。点多了，流向图默认按命名空间收成组，点开一组再看里面。
// 每 15 秒取一次；时段、筛选、展开了哪几组都记在网址里，返回时还在原处。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import EdgeRows from '@/components/EdgeRows.vue'
import FlowGraph from '@/components/FlowGraph.vue'
import OrbitGraph from '@/components/OrbitGraph.vue'
import OriginPanel from '@/components/OriginPanel.vue'
import Paged from '@/components/Paged.vue'
import PickMenu from '@/components/PickMenu.vue'
import Segmented from '@/components/Segmented.vue'
import { explain, get, REACHES, SPANS, type Flow, type Origins, type Reach, type Span } from '@/api'
import { choices, fold, FOLDS, matches, PICKS, sift, type Fold, type Pick, type Picked } from '@/filter'
import { LABELS, nodeLink, nodeName, rate, type Label } from '@/flow'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const one = <T extends string>(k: string, all: readonly T[], or: T) =>
  computed<T>({ get: () => (all.includes(route.query[k] as T) ? (route.query[k] as T) : or), set: (v) => router.replace({ query: { ...route.query, [k]: v === or ? undefined : v } }) })
const label = one('label', LABELS, 'rate' as Label)
const VIEWS = ['flow', 'orbit', 'globe'] as const
const view = one('view', VIEWS, 'flow')
// 地球看得到三十天；从那里切回图，图没有这么久，回到一小时
const spans = computed<Reach[]>(() => (view.value === 'globe' ? REACHES : SPANS))
const reach = computed<Reach>({ get: () => spans.value.find((v) => v === route.query.range) ?? '1h', set: (v) => query({ range: v === '1h' ? undefined : v }) })
/** 图与点的页面用的时段。 */
const range = computed<Span>(() => (reach.value === '30d' ? '7d' : reach.value))
const views = computed(() => VIEWS.map((v) => ({ value: v, label: t(`traffic.view.${v}`) })))
const depth = one('depth', ['1', '2'] as const, '1')
const query = (q: Record<string, string | string[] | undefined>) => router.replace({ query: { ...route.query, ...q } })
const many = (k: string) => [route.query[k] ?? []].flat().map(String)
const picked = computed(() => Object.fromEntries(PICKS.map((k) => [k, many(k)])) as Picked)
const filtered = computed(() => usable.value.some((k) => picked.value[k].length))
const clear = () => query(Object.fromEntries(PICKS.map((k) => [k, undefined])))
const at = computed({ get: () => String(route.query.at ?? ''), set: (v) => query({ at: v || undefined }) })
const from = computed({ get: () => String(route.query.from ?? ''), set: (v) => query({ from: v || undefined }) })
const ranges = computed(() => spans.value.map((v) => ({ value: v, label: t(`traffic.span.${v}`) })))

const flow = ref<Flow | null>(null)
const origins = ref<Origins | null>(null)
const failure = ref('')
let turn = 0
async function load() {
  const mine = ++turn
  try {
    const globe = view.value === 'globe'
    const [f, o] = await Promise.all([get<Flow>(`/traffic?range=${range.value}`), globe ? get<Origins>(`/traffic/origins?range=${reach.value}`) : null])
    if (mine !== turn) return
    flow.value = f
    if (o) origins.value = o
    failure.value = ''
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
watch([reach, () => view.value === 'globe'], load, { immediate: true })
const poll = window.setInterval(() => !document.hidden && load(), 15_000)
onBeforeUnmount(() => {
  clearInterval(poll)
  turn++
})

// 来处只说得出是谁接待的，所以地球上只剩关于点的三个条件
const all = computed(() => {
  if (view.value !== 'globe') return choices(flow.value?.nodes ?? [], flow.value?.edges ?? [])
  const nodes = origins.value?.nodes ?? []
  return choices(nodes, [], new Set(nodes.map((n) => n.id)))
})
const usable = computed(() => (view.value === 'globe' ? PICKS.slice(0, 3) : PICKS))
const menus = computed(() => usable.value.map((k) => {
  // 网址里带着、此刻没有流量的，也列出来，否则去不掉
  const values = [...new Set([...all.value[k], ...picked.value[k]])]
  return { k, values, options: values.map((v) => ({ value: v, ...said(k, v) })) }
}).filter((m) => m.values.length > 1 || picked.value[m.k].length))
function said(k: Pick, v: string): { label: string; sub?: string } {
  if (k === 'source' || k === 'state') return { label: t(`traffic.${k}.${v}`) }
  if (k === 'proto') return { label: v.toUpperCase() }
  const n = k === 'svc' ? [...(flow.value?.nodes ?? []), ...(origins.value?.nodes ?? [])].find((x) => x.id === v) : undefined
  return n ? { label: nodeName(n, t), sub: n.ns || t(`traffic.kind.${n.kind}`) } : { label: v }
}
const edges = computed(() => (flow.value ? sift(flow.value.nodes, flow.value.edges, picked.value) : []))
const nodes = computed(() => {
  const on = new Set(edges.value.flatMap((e) => [e.from, e.to]))
  return (flow.value?.nodes ?? []).filter((n) => on.has(n.id))
})
// 来客不画：每个站点上已经写着来了多少，画出来只是多一列、把整张图挤小；列表里仍有
const drawn = computed(() => ({ nodes: nodes.value.filter((n) => n.kind !== 'visitors'), edges: edges.value.filter((e) => e.from !== 'visitors') }))
// 十来个点还看得清，再多就先收成组；人自己选过就听人的
const by = computed<Fold>({
  get: () => (FOLDS.includes(route.query.fold as Fold) ? (route.query.fold as Fold) : drawn.value.nodes.length > 12 ? 'ns' : 'none'),
  set: (v) => query({ fold: v, open: undefined }),
})
const opened = computed(() => many('open'))
const folded = computed(() => fold(drawn.value.nodes, drawn.value.edges, by.value, opened.value))
const ranked = computed(() => [...edges.value].sort((a, b) => b.failed - a.failed || b.rps - a.rps || b.bytes - a.bytes))
const quiet = computed(() => {
  const busy = new Set((flow.value?.edges ?? []).flatMap((e) => [e.from, e.to]))
  const order = { down: 0, partial: 1, up: 2 }
  return (flow.value?.nodes ?? []).filter((n) => !busy.has(n.id) && matches(n, picked.value)).sort((a, b) => order[a.health] - order[b.health] || a.id.localeCompare(b.id))
})
const condition = computed(() => `${range.value}|${JSON.stringify(picked.value)}`)
const total = computed(() => edges.value.reduce((a, e) => a + e.rps, 0))
</script>

<template>
  <AppHead :title="t('nav.traffic')" />

  <div class="page">
    <div v-if="failure" class="notice error top" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
    <div v-if="flow && !flow.configured" class="empty"><h3>{{ t('traffic.off_title') }}</h3><p>{{ t('traffic.off_body') }}</p></div>
    <template v-else-if="flow || !failure">
      <div class="page-bar tools">
        <Segmented v-model="view" :options="views" :label="t('server.view')" />
        <span class="grow" />
        <Segmented v-model="reach" :options="ranges" :label="t('range.label')" />
      </div>
      <div v-if="menus.length" class="filters">
        <PickMenu v-for="m in menus" :key="m.k" :model-value="picked[m.k]" :label="t(`traffic.pick.${m.k}`)" :options="m.options" @update:model-value="query({ [m.k]: $event.length ? $event : undefined })" />
        <button v-if="filtered" type="button" class="link" @click="clear">{{ t('traffic.clear') }}</button>
      </div>
      <template v-if="view === 'globe'">
        <OriginPanel v-if="origins" v-model:at="from" :data="origins" :picked="picked" :range="reach" />
        <section v-else class="list"><div class="wait"><span class="skeleton" /></div></section>
      </template>
      <section v-else class="list map" :aria-label="t('nav.traffic')">
        <div v-if="!flow" class="wait"><span class="skeleton" /></div>
        <p v-else-if="!edges.length" class="list-empty">{{ t(filtered ? 'traffic.none_match' : 'traffic.none') }}</p>
        <OrbitGraph v-else-if="view === 'orbit'" v-model:at="at" v-model:depth="depth" :nodes="drawn.nodes" :edges="drawn.edges" :range="range" />
        <FlowGraph v-else :nodes="folded.nodes" :edges="folded.edges" :label="label" :range="range" :folded="by !== 'none'"
                   @open="query({ open: [...new Set([...opened, ...$event])], fold: by })" @close="query({ open: opened.filter((x) => x !== $event) })">
          <div class="legend">
            <span><i class="up" />{{ t('traffic.tone.up') }}</span><span><i class="partial" />{{ t('traffic.tone.partial') }}</span><span><i class="down" />{{ t('traffic.tone.down') }}</span><span><i class="tcp" />TCP</span>
          </div>
          <label class="popup">
            <span class="visually-hidden">{{ t('traffic.fold.label') }}</span>
            <select v-model="by"><option v-for="f in FOLDS" :key="f" :value="f">{{ t(`traffic.fold.${f}`) }}</option></select>
          </label>
          <label class="popup">
            <span class="visually-hidden">{{ t('traffic.label') }}</span>
            <select v-model="label"><option v-for="l in LABELS" :key="l" :value="l">{{ t(`traffic.show.${l}`) }}</option></select>
          </label>
        </FlowGraph>
      </section>

      <section v-if="view !== 'globe' && edges.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('traffic.lines') }}</h2><span class="section-note">{{ t('traffic.sum', { n: edges.length, v: rate(total, t) }) }}</span></div>
        <EdgeRows :edges="ranked" :nodes="nodes" :range="range" :of="condition" />
      </section>

      <section v-if="view !== 'globe' && quiet.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('traffic.quiet') }}</h2></div>
        <Paged v-slot="{ rows }" :items="quiet" name="quiet" :of="condition">
        <div class="list quiet">
          <router-link v-for="n in rows" :key="n.id" :to="nodeLink(n.id, range)" class="cell">
            <i class="dot" :class="n.health" /><span class="who"><b>{{ nodeName(n, t) }}</b><small>{{ [n.ns, n.replicas && t('traffic.ready', { a: n.replicas[0], b: n.replicas[1] })].filter(Boolean).join(' · ') }}</small></span>
          </router-link>
        </div>
        </Paged>
      </section>
      <p v-if="flow?.cluster && !flow.kubernetes" class="foot">{{ t('traffic.no_k8s') }}</p>
    </template>
  </div>
</template>

<style scoped>
.section-title { white-space: normal; }
.top { margin-bottom: 1.25rem; }
.tools { margin: 0 0 1rem; padding: 0; gap: .625rem; }
.filters { position: relative; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: 0 0 1rem; }
.filters .link { min-height: 2.25rem; padding-inline: .375rem; font-size: max(12px, .875rem); }
.wait { padding: 1.25rem calc(1.25rem - 1px); }
.wait .skeleton { height: 22rem; }
.legend { display: flex; flex-wrap: wrap; gap: .25rem 1.125rem; flex: 1 1 14rem; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.legend span { display: inline-flex; align-items: center; gap: .375rem; }
.legend i { width: 1rem; height: 3px; border-radius: 2px; background: var(--argus-up); }
.legend .partial { background: var(--argus-warn); }
.legend .down { background: var(--argus-down); }
.legend .tcp { background: var(--jus-color-global-icon-blue); }
.quiet { display: grid; grid-template-columns: repeat(3, calc((100% + .75rem) / 3)); overflow: hidden; padding: .375rem 0; }
.cell { display: flex; align-items: center; gap: .625rem; min-width: 0; min-height: 44px; padding: .4375rem calc(1.25rem - 1px); color: inherit; text-decoration: none; }
.cell:hover b { color: var(--jus-color-global-text-blue); }
.cell:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .5rem; }
.who { min-width: 0; display: flex; flex-direction: column; }
.who b { font-size: max(12px, .875rem); font-weight: 500; line-height: 1.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who small { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.foot { margin: 1rem 0 0; padding-inline: 1.25rem; font-size: max(11px, .8125rem); color: var(--jus-text-on-backdrop-secondary); }
@media (max-width: 979px) { .quiet { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) { .cell { padding-inline: calc(1rem - 1px); } }
@media (max-width: 479px) { .quiet { grid-template-columns: minmax(0, 1fr); } }
@media (max-width: 767px) { .foot { padding-inline: 0; } }
</style>
