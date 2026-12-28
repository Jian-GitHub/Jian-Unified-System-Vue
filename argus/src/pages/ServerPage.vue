<script setup lang="ts">
// 一台服务器：事实一览；“详情”是哪吒那六张曲线（CPU、内存、磁盘、网络、进程、连接），“网络”是它探测各项服务的延迟。
// 实时曲线先取内存里最近十分钟，之后每一帧推送往后接一个点。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import ChartCard from '@/components/ChartCard.vue'
import Flag from '@/components/Flag.vue'
import LatencyPanel from '@/components/LatencyPanel.vue'
import type { Line } from '@/components/LineChart.vue'
import Segmented from '@/components/Segmented.vue'
import ServerDialog from '@/components/ServerDialog.vue'
import { useSessionStore } from '@/appearance'
import { explain, get, live, type Point, type Range } from '@/api'
import { SERIES } from '@/charts'
import { bytes, date, daysUntil, moment, percent, plain, regionName, share, span, speed } from '@/format'

const { t, locale } = useI18n()
const look = useSessionStore()
const route = useRoute()
const router = useRouter()
/** 开着的编辑框；remove = 直接停在确认删除那一步。 */
const editing = ref<'' | 'edit' | 'remove'>('')
const id = computed(() => Number(route.params.id))
const s = computed(() => live.servers.value.find((x) => x.id === id.value))

const tab = ref<'detail' | 'network'>('detail')
// 离线的机器没有“实时”可看，先给它最近一天
const range = ref<Range>(s.value && !s.value.online ? '1d' : 'live')
const tabs = computed(() => (['detail', 'network'] as const).map((v) => ({ value: v, label: t(`server.tab.${v}`) })))
const ranges = computed(() =>
  (['live', '1d', '7d', '30d'] as Range[]).filter((v) => tab.value === 'detail' || v !== 'live').map((v) => ({ value: v, label: t(`range.${v}`) })),
)
watch(tab, (v) => v === 'network' && range.value === 'live' && (range.value = '1d'))

// ── 曲线的数据
const history = ref<{ step: number; points: Point[] } | null>(null)
const failure = ref('')
let turn = 0
let filling = false
async function load() {
  const mine = ++turn
  failure.value = ''
  try {
    const h = await get<{ step: number; points: Point[] }>(`/servers/${id.value}/history?range=${range.value}`)
    if (mine === turn) history.value = h
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
watch([id, range, tab], () => {
  if (tab.value !== 'detail') return
  history.value = null
  load()
}, { immediate: true })
// 历史每 5 分钟才多一个点
const slow = window.setInterval(() => tab.value === 'detail' && range.value !== 'live' && load(), 300_000)
onBeforeUnmount(() => clearInterval(slow))

watch(live.snap, () => {
  const x = s.value
  const h = history.value
  if (range.value !== 'live' || !h || !x?.state) return
  const last = h.points[h.points.length - 1]?.at ?? x.last_seen - h.step
  if (x.last_seen <= last) return
  // 隔得久了（电脑睡过、连接断过）直接接上会断成几截：重新取一次，补上之前旧的曲线先留着
  if (x.last_seen - last > h.step * 2.5) {
    if (!filling) {
      filling = true
      load().finally(() => (filling = false))
    }
    return
  }
  const r = x.state
  const p: Point = { at: x.last_seen, cpu: r.cpu, mem: r.mem, swap: r.swap, disk: r.disk, load: r.load[0], net_in: r.net_in_speed, net_out: r.net_out_speed, tcp: r.tcp, udp: r.udp, procs: r.procs }
  history.value = { step: h.step, points: [...h.points.slice(-199), p] }
})

const to = computed(() => live.snap.value?.now ?? 0)
const from = computed(() => to.value - { live: 600, '1d': 86_400, '7d': 7 * 86_400, '30d': 30 * 86_400 }[range.value])
const c = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])

type Spec = { key: string; title: string; now: string; sub?: string; lines: Line[]; format: (v: number) => string; max?: number; base?: 1000 | 1024 }
const charts = computed<Spec[]>(() => {
  const points = history.value?.points ?? []
  const host = s.value?.host
  const r = s.value?.state
  const line = (key: keyof Point, name: string, i = 0): Line => ({ key, name, color: c.value[i], points: points.map((p) => [p.at, p[key]]) })
  const whole = (v: number) => plain(Math.round(v))
  const pair = (a: number, b: number) => `${bytes(a)} / ${bytes(b)}`
  const swap = !!host?.swap_total
  return [
    { key: 'cpu', title: t('metric.cpu'), now: r ? percent(r.cpu) : '—', sub: r ? t('server.load', { v: r.load.map((v) => v.toFixed(2)).join(' ') }) : undefined, lines: [line('cpu', t('metric.cpu'))], format: (v) => percent(v, 0), max: 100 },
    {
      key: 'mem', title: t(swap ? 'metric.memory_swap' : 'metric.memory'), now: r ? percent(share(r.mem, host?.mem_total ?? 0)) : '—', sub: r && host ? pair(r.mem, host.mem_total) : undefined,
      lines: swap ? [line('mem', t('metric.memory')), line('swap', t('metric.swap'), 1)] : [line('mem', t('metric.memory'))], format: bytes, max: Math.max(host?.mem_total ?? 0, swap ? host!.swap_total : 0) || undefined, base: 1024,
    },
    { key: 'disk', title: t('metric.disk'), now: r ? percent(share(r.disk, host?.disk_total ?? 0)) : '—', sub: r && host ? pair(r.disk, host.disk_total) : undefined, lines: [line('disk', t('metric.disk'))], format: bytes, max: host?.disk_total || undefined, base: 1024 },
    { key: 'net', title: t('metric.network'), now: r ? `↑ ${speed(r.net_out_speed)}` : '—', sub: r ? `↓ ${speed(r.net_in_speed)}` : undefined, lines: [line('net_out', t('metric.upload')), line('net_in', t('metric.download'), 1)], format: speed },
    { key: 'procs', title: t('metric.processes'), now: r ? String(r.procs) : '—', lines: [line('procs', t('metric.processes'))], format: whole },
    { key: 'conn', title: t('metric.connections'), now: r ? `TCP ${r.tcp}` : '—', sub: r ? `UDP ${r.udp}` : undefined, lines: [line('tcp', 'TCP'), line('udp', 'UDP', 1)], format: whole },
  ]
})

const facts = computed(() => {
  const x = s.value
  if (!x) return []
  const h = x.host
  const out: { k: string; v: string; wide?: boolean }[] = []
  const add = (k: string, v: string | null | undefined, wide = false) => v && out.push({ k, v, wide })
  add('original', x.name !== x.original ? x.original : null)
  add('up_for', x.online && h?.boot ? span(live.now() - h.boot, locale.value, 'long') : null)
  add('os', h?.os, (h?.os.length ?? 0) > 24)
  add('kernel', h?.kernel)
  add('arch', h?.arch)
  add('cpu', h?.cpu ? `${h.cpu} · ${t('server.cores', { n: h.cores }, h.cores)}` : h ? t('server.cores', { n: h.cores }, h.cores) : null, (h?.cpu.length ?? 0) > 16)
  add('memory', h && bytes(h.mem_total))
  add('disk', h && bytes(h.disk_total))
  add('temp', x.state?.temp ? `${plain(x.state.temp)} °C` : null)
  add('total_up', x.state && bytes(x.state.net_out))
  add('total_down', x.state && bytes(x.state.net_in))
  add('region', x.region && regionName(x.region, locale.value))
  add('plan', x.plan, x.plan.length > 20)
  add('expires', x.expires_on && date(x.expires_on, locale.value) + (daysUntil(x.expires_on) < 0 ? ` · ${t('server.expired')}` : ''))
  add('boot', x.online && h?.boot ? moment(h.boot, locale.value) : null)
  add('seen', !x.online && x.last_seen ? moment(x.last_seen, locale.value) : null)
  return out
})
// 这台机器负责探测的服务（指标探测没有延迟，不画）
const serviceName = (sid: number) => {
  const x = live.services.value.find((v) => v.id === sid)
  return x && x.kind !== 'metric' ? x.name : null
}
</script>

<template>
  <AppHead :title="s?.name ?? t('server.missing')" back="/">
    <template #before>
      <Flag v-if="s?.region" :code="s.region" />
    </template>
    <span v-if="s" class="state"><i class="dot" :class="s.online ? 'up' : s.last_seen ? 'down' : ''" /><span class="word">{{ t(s.online ? 'server.online' : 'server.offline') }}</span></span>
    <button v-if="s" type="button" class="btn" @click="editing = 'edit'">{{ t('form.edit') }}</button>
  </AppHead>

  <div class="page">
    <div v-if="!s" class="empty"><p>{{ t('common.not_found') }}</p><router-link class="btn" to="/">{{ t('nav.back') }}</router-link></div>
    <template v-else>
      <div v-if="live.status.stale" class="notice error stale" role="status"><span>{{ t('common.stale') }}</span></div>
      <dl v-if="facts.length" class="list facts">
        <div v-for="f in facts" :key="f.k" :class="{ wide: f.wide }"><dt>{{ t(`server.fact.${f.k}`) }}</dt><dd>{{ f.v }}</dd></div>
      </dl>
      <div v-if="!s.last_seen" class="notice info never"><span>{{ t('server.never_seen_body') }}</span><router-link class="link" to="/settings">{{ t('nav.settings') }}</router-link></div>

      <div v-if="s.last_seen" class="page-bar tools">
        <Segmented v-model="tab" :options="tabs" :label="t('server.view')" />
        <span class="grow" />
        <Segmented v-model="range" :options="ranges" :label="t('range.label')" />
      </div>

      <template v-if="s.last_seen && tab === 'detail'">
        <div v-if="failure" class="notice error" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
        <div v-else-if="history && !history.points.length" class="list"><p class="list-empty">{{ t('server.no_history') }}</p></div>
        <div v-else class="chart-grid">
          <ChartCard v-for="x in charts" :key="x.key" :title="x.title" :now="x.now" :sub="x.sub" :lines="x.lines" :from="from" :to="to" :step="history?.step ?? 1"
                     :format="x.format" :max="x.max" :base="x.base" :loading="!history" />
        </div>
      </template>
      <LatencyPanel v-else-if="s.last_seen && range !== 'live'" :key="s.id" :query="`server=${s.id}`" by="service" :range="range" :name="serviceName" />
      <div class="end"><button type="button" class="btn danger" @click="editing = 'remove'">{{ t('server.remove') }}</button></div>
      <ServerDialog :model-value="!!editing" :server="s" :removing="editing === 'remove'" @update:model-value="editing = ''" @removed="router.replace('/')" />
    </template>
  </div>
</template>

<style scoped>
.end { display: flex; justify-content: flex-end; margin-top: 1.5rem; }
.state { display: inline-flex; align-items: center; gap: .5rem; font-size: max(11px, .875rem); font-weight: 500; }
/* 窄手机上只留圆点，字交给读屏，名字才不会被挤碎 */
@media (max-width: 399px) { .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; } }
.stale { margin-bottom: 1.25rem; }
.facts { margin: 0; }
.tools { margin: 1.25rem 0 1rem; padding: 0; gap: .625rem; }
.never { margin-top: 1.25rem; }
.never:first-child { margin-top: 0; }
</style>
