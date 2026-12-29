<script setup lang="ts">
// 服务：三张总数卡（点“正常”“异常”就只看那些），下面是每项服务的小卡，出事的排前面。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHead from '@/components/AppHead.vue'
import MetricNumber from '@/components/MetricNumber.vue'
import ServiceCard from '@/components/ServiceCard.vue'
import { get, live, type Service, type Uptime } from '@/api'

const { t } = useI18n()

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
const tiles = computed(() => {
  const trouble = all.value.filter(bad).length
  return [
    { key: 'all' as Filter, dot: 'total', title: t('service.count.all'), n: all.value.length },
    { key: 'up' as Filter, dot: 'up', title: t('service.count.up'), n: all.value.filter(good).length },
    { key: 'trouble' as Filter, dot: trouble ? 'down' : '', title: t('service.count.trouble'), n: trouble },
  ]
})
const rank = { down: 0, partial: 1, waiting: 2, up: 2 }
const services = computed(() =>
  all.value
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
          <span class="n"><i class="dot" :class="x.dot" /><MetricNumber :value="x.n" /></span>
        </button>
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
.grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .75rem; }
@media (max-width: 979px) { .grid { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 767px) { .grid { gap: .625rem; } }
</style>
