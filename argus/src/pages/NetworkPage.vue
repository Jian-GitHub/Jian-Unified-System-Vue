<script setup lang="ts">
// 所有服务器的网络合在一起看：上传、下载各一张，每台一条线；下面按累计流量从多到少列出，点进去是那台服务器。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHead from '@/components/AppHead.vue'
import ChartCard from '@/components/ChartCard.vue'
import Flag from '@/components/Flag.vue'
import type { Line } from '@/components/LineChart.vue'
import Paged from '@/components/Paged.vue'
import Segmented from '@/components/Segmented.vue'
import { useSessionStore } from '@/appearance'
import { explain, get, live, type Point, type Range } from '@/api'
import { SERIES } from '@/charts'
import { bytes, speed } from '@/format'

const { t } = useI18n()
const look = useSessionStore()
const range = ref<Exclude<Range, 'live'>>('1d')
const ranges = computed(() => (['1d', '7d', '30d'] as const).map((v) => ({ value: v, label: t(`range.${v}`) })))

const servers = computed(() => live.servers.value.filter((s) => s.last_seen).sort((a, b) => sum(b) - sum(a)))
const sum = (s: (typeof live.servers.value)[number]) => (s.state ? s.state.net_in + s.state.net_out : 0)
type History = { step: number; points: Point[] }
const data = ref<{ id: number; h: History }[] | null>(null)
const now = ref(live.now())
const failure = ref('')
let turn = 0
async function load() {
  const mine = ++turn
  try {
    // 颜色有八种，只画流量最多的八台；全部都在下面的列表里
    const all = await Promise.all(servers.value.slice(0, 8).map(async (s) => ({ id: s.id, h: await get<History>(`/servers/${s.id}/history?range=${range.value}`) })))
    if (mine === turn) [data.value, now.value, failure.value] = [all, live.now(), '']
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
watch(range, load, { immediate: true })
const poll = window.setInterval(load, 300_000)
onBeforeUnmount(() => {
  clearInterval(poll)
  turn++
})

const from = computed(() => now.value - { '1d': 86_400, '7d': 7 * 86_400, '30d': 30 * 86_400 }[range.value])
const c = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])
const charts = computed(() =>
  (['net_out', 'net_in'] as const).map((k) => ({
    key: k,
    title: t(k === 'net_out' ? 'metric.upload' : 'metric.download'),
    now: speed(live.servers.value.reduce((a, s) => a + (s.state?.[`${k}_speed`] ?? 0), 0)),
    lines: (data.value ?? []).map((d, i): Line => ({ key: String(d.id), name: servers.value.find((s) => s.id === d.id)?.name ?? '', color: c.value[i], points: d.h.points.map((p) => [p.at, p[k]]) })),
  })),
)
</script>

<template>
  <AppHead :title="t('overview.network')" back="/" />
  <div class="page">
    <div class="page-bar tools"><Segmented v-model="range" :options="ranges" :label="t('range.label')" /></div>
    <div v-if="failure" class="notice error" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
    <div class="two">
      <ChartCard v-for="x in charts" :key="x.key" :title="x.title" :now="x.now" :lines="x.lines" :from="from" :to="now" :step="data?.[0]?.h.step ?? 300" :format="speed" :loading="!data" />
    </div>
    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('network.by_server') }}</h2></div>
      <Paged v-slot="{ rows }" :items="servers" name="servers">
      <div class="list">
        <router-link v-for="s in rows" :key="s.id" :to="`/servers/${s.id}`" class="row">
          <i class="dot" :class="s.online ? 'up' : 'down'" /><Flag v-if="s.region" :code="s.region" />
          <div class="row-main">
            <div class="row-title">{{ s.name }}</div>
            <div class="row-sub">{{ s.state ? `↑ ${bytes(s.state.net_out)} · ↓ ${bytes(s.state.net_in)}` : t('server.offline') }}</div>
          </div>
          <div v-if="s.state" class="row-end num"><span>↑ {{ speed(s.state.net_out_speed) }}</span><span>↓ {{ speed(s.state.net_in_speed) }}</span></div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </router-link>
      </div>
      </Paged>
    </section>
  </div>
</template>

<style scoped>
.row-title, .row-sub { white-space: normal; }
.tools { margin: 0 0 1rem; padding: 0; }
.two { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
.num { font-size: max(11px, .8125rem); align-items: stretch; }
@media (max-width: 639px) { .tools { margin: 0 0 1rem; padding: 0; }
.two { grid-template-columns: minmax(0, 1fr); } }
</style>
