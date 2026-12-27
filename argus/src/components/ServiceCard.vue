<script setup lang="ts">
// 哪吒的服务卡：名字、此刻的状态、30 天可用率与平均延迟，下面 30 根日条。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import UptimeBars from '@/components/UptimeBars.vue'
import type { Day, Service } from '@/api'
import { ms, uptime } from '@/format'

const props = defineProps<{ service: Service; days: Day[] }>()
const { t } = useI18n()

const total = computed(() => props.days.reduce((s, d) => [s[0] + d[1], s[1] + d[2]], [0, 0]))
const state = computed(() => (props.service.paused ? 'paused' : props.service.health))
</script>

<template>
  <router-link :to="`/services/${service.id}`" class="card svc">
    <div class="top">
      <span class="dot" :class="state" aria-hidden="true" />
      <span class="name">{{ service.name }}</span>
      <span v-if="state !== 'up'" class="badge" :class="{ red: state === 'down', amber: state === 'partial' }">{{ t(`service.state.${state}`) }}</span>
      <span v-else class="visually-hidden">{{ t('service.state.up') }}</span>
      <span class="grow" />
      <span v-if="service.latency_ms !== null && service.kind !== 'metric'" class="fig muted">{{ ms(service.latency_ms) }}</span>
      <span v-if="days.length" class="fig">{{ uptime(total[0], total[1]) }}</span>
    </div>
    <UptimeBars compact :days="days" :latency="service.kind !== 'metric'" />
  </router-link>
</template>

<style scoped>
.svc { height: auto; min-height: 0; padding: .625rem calc(1.25rem - 1px) .625rem; gap: .3125rem; overflow: visible; }
.svc:hover, .svc:active { z-index: 2; } /* 日条的说明会伸到下一张卡上 */
.top { display: flex; align-items: center; gap: .5rem; min-height: 1.25rem; min-width: 0; }
.name { font-weight: 600; font-size: max(12px, .875rem); line-height: 1.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; min-width: 0; }
.badge { flex: none; }
.grow { flex: 1; }
.fig { flex: none; font-size: max(11px, .75rem); font-weight: 600; font-variant-numeric: tabular-nums; }
.fig.muted { font-weight: 400; }
/* 手机竖屏一行两张：名字一行，状态与数字一行，日条一行 */
@media (max-width: 767px) {
  .svc { padding: .625rem .6875rem; border-radius: .875rem; }
  .top { flex-wrap: wrap; gap: .125rem .375rem; }
  .name { flex: 1 1 calc(100% - 1rem); }
  .grow { display: none; }
  .top > .fig:last-child { margin-left: auto; }
}
</style>
