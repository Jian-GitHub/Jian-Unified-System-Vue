<script setup lang="ts">
// 流量：谁在找谁。上面是图，下面是同一份数据的列表，再下面是这段时间没有流量的工作负载。
// 图、列表里的每一样都点得进去。每 15 秒取一次；时段、命名空间、线上写什么都记在网址里，返回时还在原处。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import EdgeRows from '@/components/EdgeRows.vue'
import FlowGraph from '@/components/FlowGraph.vue'
import Segmented from '@/components/Segmented.vue'
import { explain, get, SPANS, type Flow, type Span } from '@/api'
import { LABELS, nodeLink, rate, type Label } from '@/flow'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const one = <T extends string>(k: string, all: readonly T[], or: T) =>
  computed<T>({ get: () => (all.includes(route.query[k] as T) ? (route.query[k] as T) : or), set: (v) => router.replace({ query: { ...route.query, [k]: v === or ? undefined : v } }) })
const range = one('range', SPANS, '1h' as Span)
const label = one('label', LABELS, 'rate' as Label)
const ns = computed({ get: () => String(route.query.ns ?? ''), set: (v) => router.replace({ query: { ...route.query, ns: v || undefined } }) })
const ranges = computed(() => SPANS.map((v) => ({ value: v, label: t(`traffic.span.${v}`) })))

const flow = ref<Flow | null>(null)
const failure = ref('')
let turn = 0
async function load() {
  const mine = ++turn
  try {
    const f = await get<Flow>(`/traffic?range=${range.value}`)
    if (mine !== turn) return
    flow.value = f
    failure.value = ''
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
watch(range, load, { immediate: true })
const poll = window.setInterval(() => !document.hidden && load(), 15_000)
onBeforeUnmount(() => {
  clearInterval(poll)
  turn++
})

const spaces = computed(() => [...new Set((flow.value?.nodes ?? []).map((n) => n.ns).filter(Boolean))].sort())
// 选了命名空间：至少一端在里面的线都留着，看得见它与外面的往来
const edges = computed(() => {
  const f = flow.value
  if (!f) return []
  const home = new Map(f.nodes.map((n) => [n.id, n.ns]))
  return f.edges.filter((e) => !ns.value || home.get(e.from) === ns.value || home.get(e.to) === ns.value)
})
const nodes = computed(() => {
  const on = new Set(edges.value.flatMap((e) => [e.from, e.to]))
  return (flow.value?.nodes ?? []).filter((n) => on.has(n.id))
})
// 来客不画：每个站点上已经写着来了多少，画出来只是多一列、把整张图挤小；列表里仍有
const drawn = computed(() => ({ nodes: nodes.value.filter((n) => n.kind !== 'visitors'), edges: edges.value.filter((e) => e.from !== 'visitors') }))
const ranked = computed(() => [...edges.value].sort((a, b) => b.failed - a.failed || b.rps - a.rps || b.bytes - a.bytes))
const quiet = computed(() => {
  const busy = new Set((flow.value?.edges ?? []).flatMap((e) => [e.from, e.to]))
  const order = { down: 0, partial: 1, up: 2 }
  return (flow.value?.nodes ?? []).filter((n) => !busy.has(n.id) && (!ns.value || n.ns === ns.value)).sort((a, b) => order[a.health] - order[b.health] || a.id.localeCompare(b.id))
})
const total = computed(() => edges.value.reduce((a, e) => a + e.rps, 0))
</script>

<template>
  <AppHead :title="t('nav.traffic')">
    <label v-if="spaces.length > 1" class="popup" :class="{ active: ns }">
      <span class="visually-hidden">{{ t('traffic.namespace') }}</span>
      <select v-model="ns"><option value="">{{ t('traffic.all_namespaces') }}</option><option v-for="s in spaces" :key="s" :value="s">{{ s }}</option></select>
    </label>
  </AppHead>

  <div class="page">
    <div v-if="failure" class="notice error top" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
    <div v-if="flow && !flow.configured" class="empty"><h3>{{ t('traffic.off_title') }}</h3><p>{{ t('traffic.off_body') }}</p></div>
    <template v-else-if="flow || !failure">
      <div class="page-bar tools">
        <Segmented v-model="range" :options="ranges" :label="t('range.label')" />
      </div>
      <section class="list map" :aria-label="t('nav.traffic')">
        <div v-if="!flow" class="wait"><span class="skeleton" /></div>
        <p v-else-if="!edges.length" class="list-empty">{{ t('traffic.none') }}</p>
        <FlowGraph v-else :nodes="drawn.nodes" :edges="drawn.edges" :label="label" :range="range">
          <div class="legend">
            <span><i class="up" />{{ t('traffic.tone.up') }}</span><span><i class="partial" />{{ t('traffic.tone.partial') }}</span><span><i class="down" />{{ t('traffic.tone.down') }}</span><span><i class="tcp" />TCP</span>
          </div>
          <label class="popup">
            <span class="visually-hidden">{{ t('traffic.label') }}</span>
            <select v-model="label"><option v-for="l in LABELS" :key="l" :value="l">{{ t(`traffic.show.${l}`) }}</option></select>
          </label>
        </FlowGraph>
      </section>

      <section v-if="edges.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('traffic.lines') }}</h2><span class="section-note">{{ t('traffic.sum', { n: edges.length, v: rate(total, t) }) }}</span></div>
        <EdgeRows :edges="ranked" :nodes="nodes" :range="range" />
      </section>

      <section v-if="quiet.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('traffic.quiet') }}</h2></div>
        <div class="list quiet">
          <router-link v-for="n in quiet" :key="n.id" :to="nodeLink(n.id, range)" class="cell">
            <i class="dot" :class="n.health" /><span class="who"><b>{{ n.name }}</b><small>{{ [n.ns, n.replicas && t('traffic.ready', { a: n.replicas[0], b: n.replicas[1] })].filter(Boolean).join(' · ') }}</small></span>
          </router-link>
        </div>
      </section>
      <p v-if="flow?.cluster && !flow.kubernetes" class="foot">{{ t('traffic.no_k8s') }}</p>
    </template>
  </div>
</template>

<style scoped>
.section-title { white-space: normal; }
.top { margin-bottom: 1.25rem; }
.tools { margin: 0 0 1rem; padding: 0; gap: .625rem; }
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
