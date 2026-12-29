<script setup lang="ts">
// 服务器，布局跟着哪吒：四张总数卡（点“在线”“离线”就只看那些），下面是服务器卡，两张一行，或切成一行一台。
// 页头右边是走着的钟、行视图开关、排序与添加服务器。

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AddServerDialog from '@/components/AddServerDialog.vue'
import AppHead from '@/components/AppHead.vue'
import MetricNumber from '@/components/MetricNumber.vue'
import ServerCard from '@/components/ServerCard.vue'
import { useSessionStore } from '@/appearance'
import { SORTS, defaultDirection, orderedServers, moveServer, type Sort } from '@/serverOrder'
import { useServerDrag } from '@/useServerDrag'
import { live, type Server } from '@/api'
import { bytes, clock, speed, when } from '@/format'

const { t, locale } = useI18n()
const look = useSessionStore()

// ── 钟：服务器的时间，本机的时区
const now = ref(live.now())
const tick = window.setInterval(() => (now.value = live.now()), 1000)
onBeforeUnmount(() => clearInterval(tick))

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

const ordered = computed(() => orderedServers(all.value, look.sort, look.direction, look.serverOrder, locale.value))
const visible = computed(() => ordered.value.filter(s => filter.value === 'all' || s.online === (filter.value === 'online')))
const cols = ['name', 'os', 'uptime', 'cpu', 'mem', 'disk', 'up', 'down', 'total_up', 'total_down'] as const
const adding = ref(false)
const announcement = ref('')

// 新服务器按首次出现的顺序排在末尾。只有成员变化时才更新保存的 ID。
watch(ordered, list => {
  if (look.sort !== 'custom' || !list.length) return
  if (list.length !== look.serverOrder.length || list.some((s, i) => s.id !== look.serverOrder[i])) {
    look.serverOrder = list.map(s => s.id)
  }
}, { immediate: true })

function sortBy(by: Sort) {
  look.direction = look.sort === by ? (look.direction === 'asc' ? 'desc' : 'asc') : defaultDirection(by)
  look.sort = by
}
const selection = computed({ get: () => look.sort, set: sortBy })

function reorder(start: Server[], rows: Server[], from: number, to: number) {
  const current = new Set(all.value.map(s => s.id))
  if (!current.has(from) || !current.has(to) || from === to) return
  const order = moveServer(start.map(s => s.id), rows.map(s => s.id), from, to)
  look.serverOrder = order.filter(id => current.has(id))
  look.sort = 'custom'
  look.direction = 'asc'
  announcement.value = t('overview.moved', { name: rows.find(s => s.id === from)?.name, n: rows.findIndex(s => s.id === to) + 1 })
}
const { servers, moving, press, guard } = useServerDrag(ordered, visible, reorder)

function moveByKey(e: KeyboardEvent) {
  if (!e.ctrlKey || moving.value != null || !['ArrowUp', 'ArrowDown'].includes(e.key)) return
  const link = (e.target as Element).closest<HTMLElement>('[data-server-id]')
  if (!link) return
  e.preventDefault()
  const id = Number(link.dataset.serverId)
  const index = servers.value.findIndex(s => s.id === id)
  if (index < 0) return
  const target = servers.value[index + (e.key === 'ArrowUp' ? -1 : 1)]
  if (!target) return
  reorder(ordered.value, servers.value, id, target.id)
  nextTick(() => {
    link.focus({ preventScroll: true })
    link.scrollIntoView({ block: 'nearest' })
  })
}
</script>

<template>
  <AppHead :title="t('nav.servers')">
    <span class="clock">{{ when(now, locale, { month: 'short', day: 'numeric', weekday: 'short' }) }} <b>{{ clock(now, locale) }}</b></span>
    <template v-if="all.length">
      <button type="button" class="tool" :aria-pressed="look.inline" :aria-label="t('overview.rows')" :title="t('overview.rows')" @click="look.inline = !look.inline">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 5h14M3 10h14M3 15h14" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
      </button>
      <label class="popup sort" :class="{ active: look.sort !== 'default' }">
        <span class="visually-hidden">{{ t('overview.sort') }}</span>
        <select v-model="selection"><option v-for="s in SORTS" :key="s" :value="s">{{ t(`overview.sorts.${s}`) }}</option></select>
      </label>
      <button type="button" class="pill add" :aria-label="t('settings.add_server')" @click="adding = true">
        <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M10 4v12M4 10h12" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg><span>{{ t('settings.add_server') }}</span>
      </button>
    </template>
  </AppHead>

  <div class="page">
    <div v-if="live.status.stale" class="notice error stale" role="status"><span>{{ t('common.stale') }}</span></div>

    <div v-if="all.length" class="cards tiles">
      <button v-for="(x, i) in tiles" :key="x.key" v-reveal="i * 50" v-spotlight type="button" class="card tile" :aria-pressed="filter === x.key" @click="filter = x.key">
        <span class="card-title">{{ x.title }}</span>
        <span class="n"><i class="dot" :class="x.dot" /><MetricNumber :value="x.n" /></span>
      </button>
      <router-link v-reveal="150" v-spotlight to="/network" class="card tile go">
        <span class="card-title">{{ t('overview.network') }}</span>
        <span class="net">
          <span class="totals"><span>↑ {{ bytes(net.up) }}</span><span>↓ {{ bytes(net.down) }}</span></span>
          <span class="speeds"><span>↑ {{ speed(net.upNow) }}</span><span>↓ {{ speed(net.downNow) }}</span></span>
        </span>
      </router-link>
    </div>

    <section class="board" :class="{ dragging: moving != null }" :aria-label="t('nav.servers')"
             @dragstart.prevent @mousedown="press" @touchstart="press" @click.capture="guard" @keydown="moveByKey">
      <span id="reorder-hint" class="visually-hidden">{{ t('overview.reorder') }}</span>
      <span class="visually-hidden" role="status">{{ announcement }}</span>
      <div v-if="!all.length" class="empty">
        <h3>{{ t('overview.empty_title') }}</h3>
        <p>{{ t('overview.empty_body') }}</p>
        <button type="button" class="btn primary" @click="adding = true">{{ t('settings.add_server') }}</button>
      </div>
      <div v-else-if="!servers.length" class="empty"><p>{{ t(filter === 'offline' ? 'overview.none_offline' : 'overview.none') }}</p></div>
      <template v-else>
        <div v-if="look.inline" class="list table">
          <div class="thead" role="group" :aria-label="t('overview.sort')">
            <button v-for="c in cols" :key="c" type="button" :data-column="c" :aria-pressed="look.sort === c" @click="sortBy(c)">
              {{ t(c === 'name' ? 'overview.server' : `metric.short.${c}`) }}
              <template v-if="look.sort === c">
                <svg :class="look.direction" viewBox="0 0 10 10" aria-hidden="true"><path d="m1.5 6.5 3.5-3.5 3.5 3.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" fill="none" /></svg>
                <span class="visually-hidden">{{ t(look.direction === 'asc' ? 'overview.ascending' : 'overview.descending') }}</span>
              </template>
            </button>
          </div>
          <ServerCard v-for="s in servers" :key="s.id" :server="s" :class="{ moving: moving === s.id }" inline />
        </div>
        <div class="grid" :class="{ shown: !look.inline }">
          <ServerCard v-for="s in servers" :key="s.id" :server="s" :class="{ moving: moving === s.id }" />
        </div>
      </template>
    </section>
  </div>
  <AddServerDialog v-model="adding" />
</template>

<style scoped>
.clock { font-size: max(11px, .875rem); color: var(--jus-text-on-backdrop-secondary); white-space: nowrap; margin-right: .5rem; }
.clock b { display: inline-block; min-width: 4.4em; text-align: right; font-weight: 600; font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-primary); }
.go { color: inherit; text-decoration: none; text-shadow: none; }
.stale { margin-bottom: 1.25rem; }
.net { display: grid; gap: .125rem; font-variant-numeric: tabular-nums; font-size: max(11px, .8125rem); line-height: 1.0625rem; }
.net > span { display: grid; grid-template-columns: 1fr 1fr; gap: .5rem; white-space: nowrap; }
.totals { color: var(--jus-color-global-neutrals-text-secondary); }
.speeds { font-weight: 600; }
.tool {
  position: relative; flex: none; width: 2rem; height: 2rem; padding: 0; border: 0; border-radius: .5rem; cursor: pointer;
  display: inline-flex; align-items: center; justify-content: center; color: var(--jus-color-global-neutrals-text-secondary);
  background: color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent); box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers);
}
.tool::after { content: ""; position: absolute; inset: -6px -2px; }
.tool svg { width: 1.125rem; height: 1.125rem; fill: none; }
.tool[aria-pressed="true"] { color: #fff; background: var(--jus-color-global-icon-blue); box-shadow: none; }
.tool:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.sort, .add { flex: none; }

.add svg { width: .875rem; height: .875rem; margin-left: -.125rem; }

.grid { display: none; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
.grid.shown { display: grid; }
/* 表头与每一行同一组列宽 */
.table { --cols: 3.75rem 4.5rem repeat(3, 3.25rem) 4.75rem 4.75rem 5rem 5rem; --w: 44.5rem; }
.thead { display: grid; grid-template-columns: minmax(0, 1fr) var(--cols); gap: .875rem; padding: 0 calc(1.25rem - 1px); color: var(--jus-color-global-neutrals-text-secondary); }
.thead button {
  position: relative; display: flex; align-items: center; gap: .1875rem; min-width: max-content;
  padding: 0; border: 0; background: none; color: inherit; cursor: pointer; text-align: left;
  font: inherit; font-size: max(11px, .75rem); font-weight: 600; min-height: max(36px, 2.5rem); white-space: nowrap;
}
.thead button:hover, .thead button[aria-pressed="true"] { color: var(--jus-color-global-text-blue); }
.thead button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .375rem; }
.thead button svg { flex: none; width: .625rem; height: .625rem; }
.thead button svg.desc { transform: rotate(180deg); }
.board [data-server-id] { -webkit-touch-callout: none; -webkit-user-select: none; user-select: none; scroll-margin-top: 7rem; }
.board .moving { opacity: .35; outline: 1px dashed var(--jus-color-global-icon-blue); outline-offset: -2px; }
.drag-copy {
  position: fixed; z-index: 100; pointer-events: none; transition: none; cursor: grabbing; border-radius: .75rem;
  background: var(--jus-color-icarus-surface); box-shadow: 0 .5rem 1.75rem rgb(0 0 0 / 18%); opacity: .95;
}
.board.dragging, .board.dragging [data-server-id] { cursor: grabbing; }

@media (max-width: 979px) {
  .tool, .table { display: none; }
  .grid { display: grid; }
}
@media (max-width: 767px) {
  .clock { display: none; }
  .grid { gap: .625rem; }
  .net { font-size: 11px; line-height: 1rem; }
}
/* 窄到一行放不下两个数时，只留此刻的速度 */
@media (max-width: 479px) { .add { min-width: 2.25rem; } .add span { display: none; } .add svg { margin: 0; } }
@media (max-width: 419px) { .totals { display: none !important; } .speeds { grid-template-columns: 1fr !important; gap: 0 !important; } }
</style>
