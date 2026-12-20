<script setup lang="ts">
// 概览：一个月做了多少、估算占多少、工时与有效时薪、建议预留；不分月的待开票、未收款、待定价；
// “需要处理”；最近 12 个月做了与收到的对比；本月按工作线。数字只来自后端，前端不推算金额。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import MonthBars from '@/components/MonthBars.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import { ApiError, book, explain, get, streamName, type Overview } from '@/api'
import { hours, money, month as monthName, shiftMonth, today } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const thisMonth = today().slice(0, 7)
const month = computed(() => (/^\d{4}-\d{2}$/.test(String(route.query.month)) ? String(route.query.month) : thisMonth))
const go = (m: string) => router.replace({ query: m === thisMonth ? {} : { month: m } })

const data = ref<Overview | null>(null)
const error = ref<ApiError | null>(null)
const loading = ref(false)
// 连点月份箭头时只认最后一次请求，避免旧月份的数字后到覆盖新月份
let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  error.value = null
  try {
    const d = await get<Overview>('/v2/overview', { month: month.value, today: today() })
    if (mine === seq) data.value = d
  } catch (e) {
    if (mine === seq) error.value = e as ApiError
  } finally {
    if (mine === seq) loading.value = false
  }
}
watch(month, load, { immediate: true })

const f = computed(() => data.value?.figures)
const rate = computed(() => {
  const x = f.value
  if (!x || x.priced_minutes === 0) return null
  return String(Math.round((Number(x.services) * 60) / x.priced_minutes))
})
const coverage = computed(() => {
  const x = f.value
  if (!x || x.minutes === 0) return null
  return Math.round((x.priced_minutes / x.minutes) * 100)
})
const pct = (bps: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(bps / 100)

const todo = computed(() => {
  const d = data.value
  if (!d) return []
  return [
    { n: d.pending, key: 'pending', to: { path: '/work', query: { state: 'pending' } } },
    { n: d.changed, key: 'changed', to: { path: '/work', query: { state: 'changed' } } },
    { n: d.outstanding.overdue, key: 'overdue', to: { path: '/invoices' } },
    { n: d.drafts, key: 'drafts', to: { path: '/invoices' } },
  ].filter((x) => x.n > 0)
})
const streams = computed(() => (data.value?.streams ?? []).filter((s) => s.figures.entries > 0))

const syncing = ref(false)
const empty = computed(() => book.streams.length === 0)
</script>

<template>
  <AppHead :title="t('nav.overview')">
    <button v-if="book.sheets.length" type="button" class="pill" @click="syncing = true">{{ t('overview.sync_all') }}</button>
  </AppHead>

  <div class="page">
    <div class="page-bar">
      <div class="stepper">
        <button type="button" class="icon-btn" :aria-label="t('common.previous_month')" @click="go(shiftMonth(month, -1))">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <span class="stepper-label" aria-live="polite">{{ monthName(month, locale) }}</span>
        <button type="button" class="icon-btn" :aria-label="t('common.next_month')" :disabled="month >= thisMonth" @click="go(shiftMonth(month, 1))">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
      <button v-if="month !== thisMonth" type="button" class="link" @click="go(thisMonth)">{{ t('common.this_month') }}</button>
    </div>

    <div v-if="error" class="notice error section" role="alert">
      <span>{{ explain(error, t, locale) }}</span>
      <button type="button" class="btn" @click="load">{{ t('common.retry') }}</button>
    </div>

    <div v-if="empty && !error" class="empty section">
      <h3>{{ t('overview.welcome_title') }}</h3>
      <p>{{ t('overview.welcome_body') }}</p>
      <router-link to="/settings" class="btn primary">{{ t('overview.welcome_action') }}</router-link>
    </div>

    <template v-if="!error">
      <section class="section" :aria-busy="loading">
        <div class="cards">
          <div class="card">
            <div class="card-head"><span class="card-title">{{ t('overview.services') }}</span></div>
            <div v-if="f" class="card-value">{{ money(f.services, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 60%" />
            <div v-if="f" class="card-sub">
              {{ f.estimated !== '0' ? t('overview.of_which_estimated', { amount: money(f.estimated, locale) }) : t('overview.entries', { n: f.entries }, f.entries) }}
            </div>
          </div>
          <div class="card">
            <div class="card-head"><span class="card-title">{{ t('overview.expenses') }}</span></div>
            <div v-if="f" class="card-value">{{ money(f.expenses, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 50%" />
            <div v-if="f" class="card-sub">{{ t('overview.expenses_sub') }}</div>
          </div>
          <div class="card">
            <div class="card-head"><span class="card-title">{{ t('overview.hours') }}</span></div>
            <div v-if="f" class="card-value">{{ hours(f.minutes, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 40%" />
            <div v-if="f" class="card-sub">
              <template v-if="rate">{{ t('overview.rate', { rate: money(rate, locale) }) }}<template v-if="coverage !== null && coverage < 100"> · {{ t('overview.coverage', { pct: coverage }) }}</template></template>
              <template v-else>{{ t('overview.no_rate') }}</template>
            </div>
          </div>
          <router-link class="card" :to="{ path: '/work', query: { state: 'unbilled' } }">
            <div class="card-head"><span class="card-title">{{ t('overview.unbilled') }}</span></div>
            <div v-if="data" class="card-value">{{ money(data.unbilled.amount, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 50%" />
            <div v-if="data" class="card-sub">{{ t('overview.entries', { n: data.unbilled.entries }, data.unbilled.entries) }}</div>
          </router-link>
          <router-link class="card" to="/invoices">
            <div class="card-head"><span class="card-title">{{ t('overview.outstanding') }}</span></div>
            <div v-if="data" class="card-value">{{ money(data.outstanding.amount, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 50%" />
            <div v-if="data" class="card-sub">
              {{ t('overview.invoices', { n: data.outstanding.invoices }, data.outstanding.invoices) }}<template v-if="data.outstanding.overdue > 0"> · <span class="warn">{{ t('overview.overdue_amount', { amount: money(data.outstanding.overdue_amount, locale) }) }}</span></template>
            </div>
          </router-link>
          <div class="card">
            <div class="card-head"><span class="card-title">{{ t('overview.set_aside') }}</span></div>
            <div v-if="data" class="card-value">{{ money(data.set_aside, locale) }}</div><span v-else class="skeleton" style="height: 2rem; width: 40%" />
            <div v-if="data" class="card-sub">
              {{ data.tax_bps > 0 ? t('overview.set_aside_sub', { pct: pct(data.tax_bps) }) : t('overview.set_aside_off') }}
            </div>
          </div>
        </div>
      </section>

      <section v-if="data" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('overview.todo') }}</h2></div>
        <div class="list">
          <router-link v-for="x in todo" :key="x.key" :to="x.to" class="row">
            <span class="dot" :class="x.key" aria-hidden="true" />
            <div class="row-main"><div class="row-title">{{ t(`overview.todo_${x.key}`, { n: x.n }, x.n) }}</div></div>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
          <div v-if="todo.length === 0" class="list-empty">{{ t('overview.todo_none') }}</div>
        </div>
      </section>

      <section v-if="data" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.chart.title') }}</h2>
          <span class="section-note">{{ t('overview.chart.note') }}</span>
        </div>
        <div class="list"><MonthBars :months="data.months" :current="month" @pick="go" /></div>
      </section>

      <section v-if="data && streams.length > 0" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('overview.by_stream') }}</h2></div>
        <div class="list">
          <router-link v-for="s in streams" :key="s.stream_id" class="row" :to="{ path: '/work', query: { stream: s.stream_id, month } }">
            <div class="row-main">
              <div class="row-title">{{ streamName(s.stream_id) }}</div>
              <div class="row-sub">
                {{ t('overview.entries', { n: s.figures.entries }, s.figures.entries) }} · {{ hours(s.figures.minutes, locale) }}<template v-if="s.figures.pending > 0"> · {{ t('overview.pending_short', { n: s.figures.pending }) }}</template>
              </div>
            </div>
            <div class="row-end">
              <span class="money">{{ money(s.figures.services, locale) }}</span>
              <span v-if="s.figures.expenses !== '0'" class="row-sub num">+ {{ money(s.figures.expenses, locale) }}</span>
            </div>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
        </div>
      </section>
    </template>
  </div>

  <SyncDialog v-model="syncing" @done="load" />
</template>

<style scoped>
.dot { width: .5rem; height: .5rem; border-radius: 50%; flex: none; background: var(--jus-color-global-icon-blue); }
.dot.pending { background: var(--jus-color-global-functional-warning); }
.dot.overdue { background: var(--jus-color-global-functional-error); }
.dot.drafts { background: var(--jus-color-global-neutrals-text-secondary); }
.empty .btn { text-decoration: none; }
</style>
