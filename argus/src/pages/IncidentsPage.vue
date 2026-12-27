<script setup lang="ts">
// 事件：正在发生的在上，已经过去的在下，新的在前；每件点进去看当时的曲线。

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import AppHead from '@/components/AppHead.vue'
import { explain, get, live, type Incident } from '@/api'
import { lasted, moment } from '@/format'
import { incidentTitle, incidentWhy } from '@/incident'

const { t, locale } = useI18n()
const open = ref<Incident[]>([])
const past = ref<Incident[]>([])
const more = ref(false)
const loaded = ref(false)
const failure = ref('')
const busy = ref(false)

type Page = { open: Incident[]; past: Incident[]; more: boolean }
async function load(next = false) {
  if (busy.value) return
  busy.value = true
  failure.value = ''
  try {
    const p = await get<Page>('/incidents' + (next && past.value.length ? `?before=${past.value[past.value.length - 1].id}` : ''))
    if (!next) open.value = p.open
    past.value = next ? [...past.value, ...p.past] : p.past
    more.value = p.more
    loaded.value = true
  } catch (e) {
    failure.value = explain(e, t)
  } finally {
    busy.value = false
  }
}
onMounted(() => load())
// 数目变了说明有事开始或结束：账本比画面晚一步，稍等再取
let later = 0
watch(() => live.snap.value?.open_incidents, () => {
  clearTimeout(later)
  later = window.setTimeout(() => load(), 800)
})
onBeforeUnmount(() => clearTimeout(later))

const groups = computed(() => [
  { key: 'open', list: open.value },
  { key: 'past', list: past.value },
])
</script>

<template>
  <AppHead :title="t('nav.incidents')" />
  <div class="page">
    <div v-if="failure" class="notice error" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load()">{{ t('common.retry') }}</button></div>
    <div v-if="!loaded && !failure" class="list wait"><span v-for="i in 4" :key="i" class="skeleton" /></div>
    <div v-else-if="loaded && !open.length && !past.length" class="empty"><h3>{{ t('incident.none_title') }}</h3><p>{{ t('incident.none_body') }}</p></div>
    <template v-for="g in groups" :key="g.key">
      <section v-if="g.list.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t(`incident.${g.key}`) }}</h2></div>
        <div class="list">
          <router-link v-for="x in g.list" :key="x.id" :to="`/incidents/${x.id}`" class="row">
            <i class="dot" :class="x.closed_at ? '' : x.kind === 'cert' ? 'partial' : 'down'" />
            <div class="row-main">
              <div class="row-title">{{ x.subject }}<span class="what">{{ incidentTitle(x, t) }}</span></div>
              <div class="row-sub why">{{ [moment(x.opened_at, locale), incidentWhy(x, t)].filter(Boolean).join(' · ') }}</div>
            </div>
            <span class="lasted">{{ x.closed_at ? t('incident.lasted', { span: lasted(x.closed_at - x.opened_at, locale) }) : lasted(live.now() - x.opened_at, locale) }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
        </div>
        <p v-if="g.key === 'past' && more" class="more"><button type="button" class="btn" :disabled="busy" @click="load(true)">{{ t('incident.more') }}</button></p>
      </section>
    </template>
  </div>
</template>

<style scoped>
.wait { padding: 1.25rem calc(1.25rem - 1px); display: grid; gap: 1.25rem; }
.wait .skeleton { height: 1.5rem; }
.row-title { white-space: normal; }
.what { display: inline-block; margin-left: .5rem; font-weight: 400; color: var(--jus-color-global-neutrals-text-secondary); }
.why { white-space: normal; overflow-wrap: anywhere; }
.lasted { flex: none; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.more { text-align: center; margin: 1.25rem 0 0; }
</style>
