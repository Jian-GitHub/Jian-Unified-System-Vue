<script setup lang="ts">
// 事件：正在发生的在上，已经过去的在下，新的在前；每件点进去看当时的曲线。

import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import IncidentRows from '@/components/IncidentRows.vue'
import Paged from '@/components/Paged.vue'
import Pager, { size } from '@/components/Pager.vue'
import { explain, get, live, type Incident } from '@/api'

const { t } = useI18n()
const open = ref<Incident[]>([])
const past = ref<Incident[]>([])
const total = ref(0)
const route = useRoute()
const router = useRouter()
const page = computed(() => Math.max(1, Math.floor(Number(route.query.page)) || 1))
const loaded = ref(false)
const failure = ref('')

type Page = { open: Incident[]; past: Incident[]; total: number }
let turn = 0
async function load() {
  const mine = ++turn
  failure.value = ''
  try {
    const p = await get<Page>(`/incidents?page=${page.value}&size=${size.value}`)
    if (mine !== turn) return
    ;[open.value, past.value, total.value, loaded.value] = [p.open, p.past, p.total, true]
    // 停在一页上时，旧的被清掉了，或换了每页的条数
    const last = Math.max(1, Math.ceil(p.total / size.value))
    if (page.value > last) go(last)
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
const go = (n: number) => router.replace({ query: { ...route.query, page: n > 1 ? String(n) : undefined } })
watch([page, size], load)
onMounted(() => load())
// 数目变了说明有事开始或结束：账本比画面晚一步，稍等再取
let later = 0
watch(() => live.snap.value?.open_incidents, () => {
  clearTimeout(later)
  later = window.setTimeout(() => load(), 800)
})
onBeforeUnmount(() => clearTimeout(later))
</script>

<template>
  <AppHead :title="t('nav.incidents')" />
  <div class="page">
    <div v-if="failure" class="notice error" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load()">{{ t('common.retry') }}</button></div>
    <div v-if="!loaded && !failure" class="list wait"><span v-for="i in 4" :key="i" class="skeleton" /></div>
    <div v-else-if="loaded && !open.length && !past.length" class="empty"><h3>{{ t('incident.none_title') }}</h3><p>{{ t('incident.none_body') }}</p></div>
    <section v-if="open.length" class="section">
      <div class="section-head"><h2 class="section-title">{{ t('incident.open') }}</h2></div>
      <Paged v-slot="{ rows }" :items="open" name="open"><IncidentRows :list="rows" /></Paged>
    </section>
    <section v-if="past.length" class="section">
      <div class="section-head"><h2 class="section-title">{{ t('incident.past') }}</h2></div>
      <IncidentRows :list="past" />
      <Pager :total="total" :page="page" @update:page="go" />
    </section>
  </div>
</template>

<style scoped>
.wait { padding: 1.25rem calc(1.25rem - 1px); display: grid; gap: 1.25rem; }
.wait .skeleton { height: 1.5rem; }
</style>
