<script setup lang="ts">
// 事件的列表：什么事、什么时候、多久；每行点进去看当时的曲线。

import { useI18n } from 'vue-i18n'
import { live, type Incident } from '@/api'
import { lasted, moment } from '@/format'
import { incidentTitle, incidentWhy } from '@/incident'

defineProps<{ list: Incident[] }>()
const { t, locale } = useI18n()
</script>

<template>
  <div class="list">
    <router-link v-for="x in list" :key="x.id" :to="`/incidents/${x.id}`" class="row">
      <i class="dot" :class="x.closed_at ? '' : x.kind === 'cert' ? 'partial' : 'down'" />
      <div class="row-main">
        <div class="row-title">{{ x.subject }}<span class="what">{{ incidentTitle(x, t) }}</span></div>
        <div class="row-sub why">{{ [moment(x.opened_at, locale), incidentWhy(x, t)].filter(Boolean).join(' · ') }}</div>
      </div>
      <span class="lasted">{{ x.closed_at ? t('incident.lasted', { span: lasted(x.closed_at - x.opened_at, locale) }) : lasted(live.now() - x.opened_at, locale) }}</span>
      <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </router-link>
  </div>
</template>

<style scoped>
.row-title { white-space: normal; display: flex; flex-wrap: wrap; column-gap: .5rem; }
.what { font-weight: 400; color: var(--jus-color-global-neutrals-text-secondary); }
.why { white-space: normal; overflow-wrap: anywhere; }
.lasted { flex: none; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
</style>
