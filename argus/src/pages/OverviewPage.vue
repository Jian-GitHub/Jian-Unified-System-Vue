<script setup lang="ts">
// 总览，布局跟着哪吒：右上角走着的钟；四张可以点的总数卡（点“在线”“离线”就只看那些）；一行工具（服务栏开关、卡片/行、分组、排序）；
// 服务卡；服务器卡两列，或切成一行一台。

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHead from '@/components/AppHead.vue'
import Segmented from '@/components/Segmented.vue'
import ServerCard from '@/components/ServerCard.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import { SORTS, useSessionStore, type Sort } from '@/appearance'
import { get, live, type Server, type Uptime } from '@/api'
import { bytes, clock, share, speed, when } from '@/format'

const { t, locale } = useI18n()
const look = useSessionStore()

// ── 钟：服务器的时间，本机的时区
const now = ref(live.now())
const tick = window.setInterval(() => (now.value = live.now()), 1000)

// ── 30 天可用率：变化慢，几分钟取一次
const days = ref<Uptime>({})
const loadDays = () => get<Uptime>(`/services/uptime?offset=${-new Date().getTimezoneOffset()}`).then((d) => (days.value = d), () => {})
const slow = window.setInterval(loadDays, 180_000)
onMounted(loadDays)
onBeforeUnmount(() => {
  clearInterval(tick)
  clearInterval(slow)
})

const all = live.servers
const sum = (f: (s: Server) => number) => all.value.reduce((a, s) => a + f(s), 0)
const online = computed(() => all.value.filter((s) => s.online).length)
const net = computed(() => ({
  up: sum((s) => s.state?.net_out ?? 0),
  down: sum((s) => s.state?.net_in ?? 0),
  upNow: sum((s) => s.state?.net_out_speed ?? 0),
  downNow: sum((s) => s.state?.net_in_speed ?? 0),
}))

type Filter = 'all' | 'online' | 'offline'
const filter = ref<Filter>('all')
const tiles = computed(() => [
  { key: 'all' as Filter, dot: 'total', title: t('overview.total'), n: all.value.length },
  { key: 'online' as Filter, dot: 'up', title: t('overview.online'), n: online.value },
  { key: 'offline' as Filter, dot: all.value.length > online.value ? 'down' : '', title: t('overview.offline'), n: all.value.length - online.value },
])

// ── 分组：有人写了分组才出现
const teams = computed(() => [...new Set(all.value.map((s) => s.team).filter(Boolean))])
const team = ref('')
watch(teams, (list) => team.value && !list.includes(team.value) && (team.value = ''))
const teamOptions = computed(() => [{ value: '', label: t('overview.all_teams') }, ...teams.value.map((x) => ({ value: x, label: x }))])

const figure: Record<Exclude<Sort, 'default' | 'name'>, (s: Server) => number> = {
  cpu: (s) => s.state?.cpu ?? -1,
  mem: (s) => (s.state ? share(s.state.mem, s.host?.mem_total ?? 0) : -1),
  disk: (s) => (s.state ? share(s.state.disk, s.host?.disk_total ?? 0) : -1),
  up: (s) => s.state?.net_out_speed ?? -1,
  down: (s) => s.state?.net_in_speed ?? -1,
  total: (s) => (s.state ? s.state.net_in + s.state.net_out : -1),
}
const servers = computed(() => {
  const list = all.value.filter((s) => (!team.value || s.team === team.value) && (filter.value === 'all' || s.online === (filter.value === 'online')))
  const by = look.sort
  if (by === 'default') return list
  if (by === 'name') return [...list].sort((a, b) => a.name.localeCompare(b.name, locale.value))
  return [...list].sort((a, b) => figure[by](b) - figure[by](a))
})
// 出事的服务排前面
const rank = { down: 0, partial: 1, waiting: 2, up: 2 }
const services = computed(() => [...live.services.value].sort((a, b) => (a.paused ? 3 : rank[a.health]) - (b.paused ? 3 : rank[b.health])))
// 挑了在线、离线或某一组，看的就是服务器，服务让开
const showServices = computed(() => look.services && services.value.length > 0 && filter.value === 'all' && !team.value)
const cols = ['os', 'uptime', 'cpu', 'mem', 'disk', 'up', 'down', 'total_up', 'total_down']
</script>

<template>
  <AppHead :title="t('nav.overview')">
    <span class="clock"><span class="day">{{ when(now, locale, { month: 'short', day: 'numeric', weekday: 'short' }) }}</span> <b>{{ clock(now, locale) }}</b></span>
  </AppHead>

  <div class="page">
    <div v-if="live.status.stale" class="notice error stale" role="status"><span>{{ t('common.stale') }}</span></div>

    <div v-if="all.length" class="cards tiles">
      <button v-for="(x, i) in tiles" :key="x.key" v-reveal="i * 50" v-spotlight type="button" class="card tile" :aria-pressed="filter === x.key" @click="filter = x.key">
        <span class="card-title">{{ x.title }}</span>
        <span class="n"><i class="dot" :class="x.dot" />{{ x.n }}</span>
      </button>
      <div v-reveal="150" class="card tile">
        <span class="card-title">{{ t('overview.network') }}</span>
        <span class="net">
          <span class="totals"><span>↑ {{ bytes(net.up) }}</span><span>↓ {{ bytes(net.down) }}</span></span>
          <span class="speeds"><span>↑ {{ speed(net.upNow) }}</span><span>↓ {{ speed(net.downNow) }}</span></span>
        </span>
      </div>
    </div>

    <div v-if="all.length" class="page-bar tools">
      <button v-if="services.length" type="button" class="tool" :aria-pressed="look.services" :aria-label="t('overview.services')" :title="t('overview.services')" @click="look.services = !look.services">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3.5 13V9M7.8 15V5M12.2 13V7M16.5 14V4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </button>
      <button type="button" class="tool rows" :aria-pressed="look.inline" :aria-label="t('overview.rows')" :title="t('overview.rows')" @click="look.inline = !look.inline">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </button>
      <Segmented v-if="teams.length" v-model="team" class="teams" :options="teamOptions" :label="t('overview.team')" />
      <span class="grow" />
      <label class="popup" :class="{ active: look.sort !== 'default' }">
        <span class="visually-hidden">{{ t('overview.sort') }}</span>
        <select v-model="look.sort"><option v-for="s in SORTS" :key="s" :value="s">{{ t(`overview.sorts.${s}`) }}</option></select>
      </label>
    </div>

    <section v-if="showServices" class="section first" :aria-label="t('overview.services')">
      <div class="trio">
        <ServiceCard v-for="s in services" :key="s.id" :service="s" :days="days[s.id] ?? []" />
      </div>
    </section>

    <section class="section" :class="{ first: !showServices }" :aria-label="t('overview.servers')">
      <div v-if="!all.length" class="empty">
        <h3>{{ t('overview.empty_title') }}</h3>
        <p>{{ t('overview.empty_body') }}</p>
        <router-link class="btn primary" :to="{ path: '/settings', query: { add: 'server' } }">{{ t('settings.add_server') }}</router-link>
      </div>
      <div v-else-if="!servers.length" class="empty"><p>{{ t(filter === 'offline' ? 'overview.none_offline' : 'overview.none') }}</p></div>
      <template v-else>
        <div v-if="look.inline" class="list table">
          <div class="thead" aria-hidden="true"><span>{{ t('overview.server') }}</span><div><span v-for="c in cols" :key="c" :class="c">{{ t(`metric.short.${c}`) }}</span></div></div>
          <ServerCard v-for="s in servers" :key="s.id" :server="s" inline />
        </div>
        <div class="pair grid" :class="{ shown: !look.inline }">
          <ServerCard v-for="s in servers" :key="s.id" :server="s" />
        </div>
      </template>
    </section>
  </div>
</template>

<style scoped>
.clock { font-size: max(11px, .875rem); color: var(--jus-text-on-backdrop-secondary); white-space: nowrap; }
.clock b { display: inline-block; min-width: 4.4em; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-primary); }
.stale { margin-bottom: 1.25rem; }

.tiles { grid-template-columns: repeat(4, minmax(0, 1fr)); gap: .75rem; }
.tile .card-title { font-size: max(11px, .8125rem); line-height: 1.125rem; }
.tile { height: 4.75rem; min-height: 0; padding-block: .625rem; justify-content: space-between; align-items: stretch; }
.tile[aria-pressed="true"]:not(:first-child) { border-color: var(--jus-color-global-icon-blue); }
.tile:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.n { display: flex; align-items: center; gap: .5rem; font-size: 1.375rem; font-weight: 600; line-height: 1.625rem; letter-spacing: -.02em; }
.net { display: grid; gap: .125rem; font-variant-numeric: tabular-nums; font-size: max(11px, .8125rem); line-height: 1.0625rem; }
.net > span { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; white-space: nowrap; }
.totals { color: var(--jus-color-global-neutrals-text-secondary); }
.speeds { font-weight: 600; }

.tools { margin-top: 1rem; padding: 0; flex-wrap: nowrap; gap: .625rem; }
.tools .popup { flex: none; }
.teams { flex: 0 1 auto; }
.tool {
  position: relative; flex: none; width: 2.25rem; height: 2.25rem; padding: 0; border: 0; border-radius: .5rem; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; color: var(--jus-color-global-neutrals-text-secondary);
  background: color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent); box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers);
}
.tool::after { content: ""; position: absolute; inset: -4px; }
.tool svg { width: 1.125rem; height: 1.125rem; fill: none; }
.tool[aria-pressed="true"] { color: #fff; background: var(--jus-color-global-icon-blue); box-shadow: none; }
.tool:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }

.section { margin-top: .75rem; }
.section.first { margin-top: .75rem; }
.pair, .trio { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
.trio { grid-template-columns: repeat(3, minmax(0, 1fr)); }
.grid { display: none; }
.grid.shown { display: grid; }
/* 表头与每一行同一组列宽 */
.table { --cols: 3.75rem 4.5rem repeat(3, 3.25rem) 4.75rem 4.75rem 5rem 5rem; --w: 44.5rem; }
.thead { display: grid; grid-template-columns: minmax(0, 1fr) var(--w); gap: 1rem; padding: .625rem calc(1.25rem - 1px) .25rem; font-size: max(11px, .75rem); font-weight: 600; color: var(--jus-color-global-neutrals-text-secondary); }
.thead div { display: grid; grid-template-columns: var(--cols); gap: .875rem; white-space: nowrap; }

@media (max-width: 979px) {
  .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
  .trio { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .pair { grid-template-columns: minmax(0, 1fr); gap: .75rem; }
  .tool.rows, .table { display: none; }
  .grid { display: grid; }
}
@media (max-width: 767px) {
  .trio { grid-template-columns: minmax(0, 1fr); }
  .net { font-size: 11px; line-height: 1rem; }
  .net > span { gap: .25rem; }
}
@media (max-width: 479px) { .day { display: none; } }
/* 窄到一行放不下两个数时，只留此刻的速度 */
@media (max-width: 419px) { .totals { display: none !important; } .speeds { grid-template-columns: 1fr !important; gap: 0 !important; } }
@media (max-width: 359px) { .tiles { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .625rem; } }
</style>
