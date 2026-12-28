<script setup lang="ts">
// 服务：三张总数卡（点“正常”“异常”就只看那些），再按从哪台机器探测来筛；下面是每项服务的小卡，出事的排前面。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHead from '@/components/AppHead.vue'
import PickMenu from '@/components/PickMenu.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import { useRoute, useRouter } from 'vue-router'
import { get, live, type Service, type Uptime } from '@/api'

const { t } = useI18n()
const route = useRoute()
const router = useRouter()

// ── 30 天可用率：变化慢，几分钟取一次
const days = ref<Uptime>({})
const load = () => get<Uptime>(`/services/uptime?offset=${-new Date().getTimezoneOffset()}`).then((d) => (days.value = d), () => {})
const slow = window.setInterval(load, 180_000)
onMounted(load)
onBeforeUnmount(() => clearInterval(slow))

const all = live.services
const bad = (s: Service) => !s.paused && (s.health === 'down' || s.health === 'partial')
const good = (s: Service) => !s.paused && s.health === 'up'

type Filter = 'all' | 'up' | 'trouble'
const filter = ref<Filter>('all')
// 从哪里探测：几台机器，或面板自己。选了哪几个记在网址里，点进一项再返回还在
const eyes = (s: Service) => [...(s.panel ? ['0'] : []), ...s.servers.map(String)]
const from = computed<string[]>({
  get: () => [route.query.from ?? []].flat().map(String),
  set: (v) => router.replace({ query: { ...route.query, from: v.length ? v : undefined } }),
})
const spots = computed(() => {
  const used = new Set(all.value.flatMap(eyes))
  return [{ value: '0', label: t('service.panel') }, ...live.servers.value.map((s) => ({ value: String(s.id), label: s.name }))]
    .filter((o) => used.has(o.value) || from.value.includes(o.value))
})
const near = computed(() => (from.value.length ? all.value.filter((s) => eyes(s).some((e) => from.value.includes(e))) : all.value))
const tiles = computed(() => {
  const trouble = near.value.filter(bad).length
  return [
    { key: 'all' as Filter, dot: 'total', title: t('service.count.all'), n: near.value.length },
    { key: 'up' as Filter, dot: 'up', title: t('service.count.up'), n: near.value.filter(good).length },
    { key: 'trouble' as Filter, dot: trouble ? 'down' : '', title: t('service.count.trouble'), n: trouble },
  ]
})
const rank = { down: 0, partial: 1, waiting: 2, up: 2 }
const services = computed(() =>
  near.value
    .filter((s) => filter.value === 'all' || (filter.value === 'up' ? good(s) : bad(s)))
    .sort((a, b) => (a.paused ? 3 : rank[a.health]) - (b.paused ? 3 : rank[b.health])),
)
</script>

<template>
  <AppHead :title="t('nav.services')" />
  <div class="page">
    <div v-if="live.status.stale" class="notice error stale" role="status"><span>{{ t('common.stale') }}</span></div>
    <div v-if="!all.length" class="empty">
      <h3>{{ t('service.empty_title') }}</h3>
      <p>{{ t('settings.services_empty') }}</p>
      <router-link class="btn primary" :to="{ path: '/settings', query: { add: 'service' } }">{{ t('settings.add_service') }}</router-link>
    </div>
    <template v-else>
      <div class="cards tiles three">
        <button v-for="(x, i) in tiles" :key="x.key" v-reveal="i * 50" v-spotlight type="button" class="card tile" :aria-pressed="filter === x.key" @click="filter = x.key">
          <span class="card-title">{{ x.title }}</span>
          <span class="n"><i class="dot" :class="x.dot" />{{ x.n }}</span>
        </button>
      </div>
      <div v-if="spots.length > 1" class="filters">
        <PickMenu v-model="from" :label="t('service.from')" :options="spots" />
        <button v-if="from.length" type="button" class="link" @click="from = []">{{ t('traffic.clear') }}</button>
      </div>
      <section class="board grid" :aria-label="t('nav.services')">
        <ServiceCard v-for="s in services" :key="s.id" :service="s" :days="days[s.id] ?? []" />
      </section>
      <div v-if="!services.length" class="empty"><p>{{ t(filter === 'trouble' ? 'service.none_trouble' : 'service.none') }}</p></div>
    </template>
  </div>
</template>

<style scoped>
.stale { margin-bottom: 1.25rem; }
.filters { position: relative; z-index: 3; display: flex; flex-wrap: wrap; align-items: center; gap: .5rem; margin: 1rem 0; }
.grid { display: grid; grid-auto-rows: 1fr; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
@media (max-width: 979px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) { .grid { gap: .625rem; } }
</style>
