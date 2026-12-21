<script setup lang="ts">
// 概览：一个月做了多少、估算占多少、工时与有效时薪、到手（服务减去付款方代扣的税，加报销）；不分月的待开票、未收款；
// “需要处理”；趋势（按日、按周、按月）；这个月的日历；本月按工作线。金额只来自后端；前端只做按日、按周的加总。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import TrendBars, { type Bucket } from '@/components/TrendBars.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import { ApiError, book, explain, get, streamName, type Overview } from '@/api'
import { day as dayName, hours, money, month as monthName, monthRange, shiftMonth, today } from '@/format'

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

// ── 趋势：按日（这个月每天）、按周（到这个月底的 26 周）、按月（12 个月，旁边是收到的）
type Grain = 'day' | 'week' | 'month'
const GRAIN_KEY = 'hephaestus.trend'
const grain = ref<Grain>((['day', 'week', 'month'] as const).find((g) => g === localStorage.getItem(GRAIN_KEY)) ?? 'week')
watch(grain, (g) => localStorage.setItem(GRAIN_KEY, g))
const iso = (d: Date) => today(d)
const addDays = (ymd: string, n: number) => {
  const d = new Date(ymd + 'T00:00:00')
  d.setDate(d.getDate() + n)
  return iso(d)
}
const mondayOf = (ymd: string) => addDays(ymd, -((new Date(ymd + 'T00:00:00').getDay() + 6) % 7))
const byDay = computed(() => new Map((data.value?.days ?? []).map((d) => [d.date, d])))
const plus = (a: string, b: string) => String(Number(a) + Number(b))
// 折线是滚动平均（按日 7 天、按周 4 周、按月 3 个月），与柱子同一根轴、同一个单位；
// 窗口里有一段落在数据范围之前就不画，也不画到今天之后（没发生的日子不是 0）
const WINDOW: Record<Grain, number> = { day: 7, week: 4, month: 3 }
function rolling(values: (number | null)[], n: number, upto: number) {
  return values.map((_, i) => {
    if (i < n - 1 || i > upto) return undefined
    const w = values.slice(i - n + 1, i + 1)
    return w.some((v) => v === null) ? undefined : String(Math.round(w.reduce<number>((x, v) => x + (v ?? 0), 0) / n))
  })
}
const weekSum = (w: string) => {
  let services = '0'
  let estimated = '0'
  for (let i = 0; i < 7; i++) {
    const f = byDay.value.get(addDays(w, i))
    if (f) {
      services = plus(services, f.services)
      estimated = plus(estimated, f.estimated)
    }
  }
  return { services, estimated }
}
const buckets = computed<Bucket[]>(() => {
  const d = data.value
  if (!d) return []
  const [first, last] = monthRange(month.value)
  const now = today()
  const from = d.from ?? ''
  const n = WINDOW[grain.value]
  let out: Bucket[] = []
  let series: (number | null)[] = []
  let lead = 0
  if (grain.value === 'month') {
    out = d.months.map((m) => ({ key: m.month, label: monthName(m.month, locale.value, true), long: monthName(m.month, locale.value), services: m.services, estimated: m.estimated, received: m.received }))
    series = out.map((b) => Number(b.services))
  } else if (grain.value === 'day') {
    lead = n - 1
    for (let x = addDays(first, -lead); x <= last; x = addDays(x, 1)) {
      const f = byDay.value.get(x)
      series.push(x < from ? null : Number(f?.services ?? 0))
      if (x >= first) out.push({ key: x, label: String(Number(x.slice(8))), long: dayName(x, locale.value, { weekday: true, year: true }), services: f?.services ?? '0', estimated: f?.estimated ?? '0' })
    }
  } else {
    lead = n - 1
    const end = mondayOf(last)
    for (let w = addDays(end, -7 * (25 + lead)); w <= end; w = addDays(w, 7)) {
      const sum = weekSum(w)
      series.push(w < from ? null : Number(sum.services))
      if (w >= addDays(end, -7 * 25)) out.push({ key: w, label: dayName(w, locale.value), long: `${dayName(w, locale.value)} – ${dayName(addDays(w, 6), locale.value, { year: true })}`, ...sum })
    }
  }
  const current = grain.value === 'month' ? now.slice(0, 7) : grain.value === 'day' ? now : mondayOf(now)
  const upto = out.reduce((k, b, i) => (b.key <= current ? i : k), -1) + lead
  const avg = rolling(series, n, upto).slice(lead)
  return out.map((b, i) => ({ ...b, avg: avg[i] }))
})
const trendCurrent = computed(() => {
  if (grain.value === 'month') return month.value
  const now = today()
  return grain.value === 'day' ? now : mondayOf(now)
})
function pickTrend(key: string) {
  if (grain.value === 'month') go(key)
}

// ── 日历：这个月，周一开头；每天做了多少、几条
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(locale.value === 'en' ? 'en-NZ' : locale.value, { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i))))
const weeks = computed(() => {
  const [first, last] = monthRange(month.value)
  const out: { start: string; pay: string; expenses: string; pending: number; days: { date: string; inMonth: boolean; pay: string; expenses: string; entries: number; estimated: boolean; pending: number }[] }[] = []
  for (let w = mondayOf(first); w <= last; w = addDays(w, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const x = addDays(w, i)
      const f = byDay.value.get(x)
      const inMonth = x >= first && x <= last
      return { date: x, inMonth, pay: f?.services ?? '0', expenses: f?.expenses ?? '0', entries: f?.entries ?? 0, estimated: !!f && f.estimated !== '0', pending: f?.pending ?? 0 }
    })
    // 周合计只算这个月里的日子，与上面这个月的账对得上
    const inside = days.filter((d) => d.inMonth)
    out.push({ start: w, days, pay: inside.reduce((a, d) => plus(a, d.pay), '0'), expenses: inside.reduce((a, d) => plus(a, d.expenses), '0'), pending: inside.reduce((a, d) => a + d.pending, 0) })
  }
  return out
})
const workDays = computed(() => weeks.value.flatMap((w) => w.days).filter((c) => c.inMonth && c.entries > 0).length)
// 这个月的账：旧后端没有 withheld / take_home 时用 set_aside 兜底
const withheld = computed(() => data.value?.withheld ?? data.value?.set_aside ?? '0')
const net = computed(() => String(Number(f.value?.services ?? 0) - Number(withheld.value)))
const takeHome = computed(() => data.value?.take_home ?? String(Number(net.value) + Number(f.value?.expenses ?? 0)))
const short = (cents: string) => new Intl.NumberFormat(locale.value === 'en' ? 'en-NZ' : locale.value, { maximumFractionDigits: 0 }).format(Math.round(Number(cents) / 100))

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
      <!-- 这个月的账：一个大数（税后到账），右边是它怎么来的；口径与所有者自己的仪表盘一致 -->
      <section class="section" :aria-busy="loading">
        <div class="list summary">
          <div class="hero">
            <span class="hero-label">{{ t('overview.take_home', { month: monthName(month, locale) }) }}</span>
            <span v-if="data" class="hero-value money">{{ money(takeHome, locale) }}</span><span v-else class="skeleton" style="height: 2.75rem; width: 70%" />
            <span v-if="f" class="hero-sub">
              <span>{{ t('overview.entries', { n: f.entries }, f.entries) }}</span> · <span>{{ t('overview.work_days', { n: workDays }, workDays) }}</span> · <span>{{ hours(f.minutes, locale) }}</span><template v-if="rate"> · <span>{{ t('overview.rate', { rate: money(rate, locale) }) }}</span></template>
            </span>
          </div>
          <dl v-if="f && data" class="ledger">
            <div>
              <dt>{{ t('overview.gross') }}<small v-if="f.estimated !== '0'">{{ t('overview.of_which_estimated', { amount: money(f.estimated, locale) }) }}</small></dt>
              <dd class="money">{{ money(f.services, locale) }}</dd>
            </div>
            <div>
              <dt>{{ data.tax_bps > 0 ? t('overview.withheld', { pct: pct(data.tax_bps) }) : t('overview.withheld_off') }}</dt>
              <dd class="money neg">−{{ money(withheld, locale) }}</dd>
            </div>
            <div>
              <dt>{{ t('overview.net') }}</dt>
              <dd class="money">{{ money(net, locale) }}</dd>
            </div>
            <div>
              <dt>{{ t('overview.expenses') }}<small>{{ t('overview.expenses_sub') }}</small></dt>
              <dd class="money">+{{ money(f.expenses, locale) }}</dd>
            </div>
            <div class="sum">
              <dt>{{ t('overview.received_est') }}</dt>
              <dd class="money">{{ money(takeHome, locale) }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- 跨月的：待开票、未收款，以及需要处理的事 -->
      <section v-if="data" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('overview.todo') }}</h2></div>
        <div class="list">
          <router-link class="row" :to="{ path: '/work', query: { state: 'unbilled' } }">
            <div class="row-main">
              <div class="row-title">{{ t('overview.unbilled') }}</div>
              <div class="row-sub">{{ t('overview.entries', { n: data.unbilled.entries }, data.unbilled.entries) }}</div>
            </div>
            <span class="money">{{ money(data.unbilled.amount, locale) }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
          <router-link class="row" to="/invoices">
            <div class="row-main">
              <div class="row-title">{{ t('overview.outstanding') }}</div>
              <div class="row-sub">
                {{ t('overview.invoices', { n: data.outstanding.invoices }, data.outstanding.invoices) }}<template v-if="data.outstanding.overdue > 0"> · <span class="warn">{{ t('overview.overdue_amount', { amount: money(data.outstanding.overdue_amount, locale) }) }}</span></template>
              </div>
            </div>
            <span class="money">{{ money(data.outstanding.amount, locale) }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
          <router-link v-for="x in todo" :key="x.key" :to="x.to" class="row">
            <span class="dot" :class="x.key" aria-hidden="true" />
            <div class="row-main"><div class="row-title">{{ t(`overview.todo_${x.key}`, { n: x.n }, x.n) }}</div></div>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
        </div>
      </section>

      <!-- 日历：周一到周日一行，右边（手机上是下面）是这一周的合计；格子里是税前工资，报销另列 -->
      <section v-if="data" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.calendar') }}</h2>
          <span class="section-note">{{ t('overview.calendar_note') }}</span>
        </div>
        <div class="list cal">
          <div class="cal-grid" role="grid" :aria-label="t('overview.calendar')">
            <div v-for="(w, i) in weekdays" :key="'h' + i" class="cal-head" role="columnheader">{{ w }}</div>
            <div class="cal-head wk-head" role="columnheader">{{ t('overview.week_total') }}</div>
            <template v-for="w in weeks" :key="w.start">
              <router-link v-for="c in w.days" :key="c.date" role="gridcell" class="cal-day"
                           :class="{ out: !c.inMonth, has: c.entries > 0 && c.inMonth, today: c.date === today() }"
                           :to="{ path: '/work', query: { month: c.date.slice(0, 7) } }" :tabindex="c.inMonth && c.entries ? 0 : -1"
                           :aria-label="`${dayName(c.date, locale, { weekday: true })}${c.entries ? ' · ' + t('overview.entries', { n: c.entries }, c.entries) + ' · ' + money(c.pay, locale) : ''}`">
                <span class="cal-n">{{ Number(c.date.slice(8)) }}</span>
                <template v-if="c.entries && c.inMonth">
                  <!-- 报酬还没定（没核对、也估不出来）的日子不写 0：写“待定”；有一部分已定的，数字后面也标上 -->
                  <span v-if="c.pay === '0' && c.pending" class="cal-amt cal-tbd">{{ t('overview.cal_pending') }}</span>
                  <span v-else class="cal-amt">{{ short(c.pay) }}<i v-if="c.estimated" class="cal-est" :title="t('overview.chart.estimated')" /><i v-if="c.pending" class="cal-q" :title="t('overview.cal_pending')">+?</i></span>
                  <span v-if="c.expenses !== '0'" class="cal-count">+{{ short(c.expenses) }}</span>
                </template>
              </router-link>
              <div class="wk" role="gridcell">
                <template v-if="w.pay !== '0' || w.expenses !== '0' || w.pending">
                  <span class="wk-label">{{ t('overview.week_total') }}</span>
                  <span v-if="w.pay !== '0' || !w.pending" class="wk-pay money">{{ money(w.pay, locale) }}</span>
                  <span v-if="w.expenses !== '0'" class="wk-exp money">+{{ money(w.expenses, locale) }}</span>
                  <span v-if="w.pending" class="wk-tbd">{{ t('overview.cal_pending_n', { n: w.pending }, w.pending) }}</span>
                </template>
              </div>
            </template>
          </div>
        </div>
      </section>

      <section v-if="data" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.chart.title') }}</h2>
          <div class="seg" role="radiogroup" :aria-label="t('overview.chart.title')" :style="{ '--i': ['day', 'week', 'month'].indexOf(grain) }">
            <span class="seg-thumb" aria-hidden="true" />
            <button v-for="g in (['day', 'week', 'month'] as const)" :key="g" type="button" role="radio" :aria-checked="grain === g" :class="{ on: grain === g }" @click="grain = g">
              {{ t(`overview.chart.${g}`) }}
            </button>
          </div>
        </div>
        <div class="list">
          <TrendBars :items="buckets" :current="trendCurrent" :caption="t('overview.chart.title')" :avg-label="t(`overview.chart.avg_${grain}`)" @pick="pickTrend" />
        </div>
        <p class="section-note foot">{{ grain === 'month' ? t('overview.chart.note') : t('overview.chart.note_days') }}</p>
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
.foot { display: block; margin-top: .625rem; padding: 0 1.25rem; }

/* iOS 分段控件：选中段是浮起的胶囊，滑动过去 */
.seg { position: relative; display: grid; grid-template-columns: repeat(3, 1fr); padding: 2px; border-radius: .5rem; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 14%, transparent); min-width: 10.5rem; }
.seg button { position: relative; z-index: 1; border: 0; background: none; font: inherit; font-size: max(11px, .8125rem); padding: .3rem .75rem; min-height: 1.75rem; color: var(--jus-color-global-neutrals-text-primary); cursor: pointer; border-radius: .375rem; }
.seg button.on { font-weight: 600; }
.seg button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
.seg button::before { content: ''; position: absolute; inset: -8px 0; }
.seg-thumb { position: absolute; top: 2px; bottom: 2px; left: 2px; width: calc((100% - 4px) / 3); border-radius: .375rem; background: var(--jus-color-global-neutrals-pure-white); box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 0 0 .5px rgb(0 0 0 / .04); transform: translateX(calc(var(--i) * 100%)); transition: transform .25s cubic-bezier(.3, .7, .4, 1); }
[data-theme="dark"] .seg-thumb { background: #636366; }
@media (prefers-reduced-motion: reduce) { .seg-thumb { transition: none; } }

/* 日历：七列，格子随宽度缩放；金额取整，估算的打个小点 */
.cal { padding: .75rem calc(1.25rem - 1px) 1rem; }
.cal-grid { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .25rem; }
.cal-head { text-align: center; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); padding: .25rem 0 .375rem; }
.cal-day { display: flex; flex-direction: column; align-items: flex-start; gap: .125rem; min-height: 4rem; padding: .375rem .5rem; border-radius: .5rem; text-decoration: none; color: var(--jus-color-global-neutrals-text-secondary); pointer-events: none; font-variant-numeric: tabular-nums; min-width: 0; }
.cal-day.has { pointer-events: auto; background: color-mix(in srgb, var(--jus-color-global-icon-blue) calc(8% + 0%), transparent); color: var(--jus-color-global-neutrals-text-primary); }
.cal-day.has:hover { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 14%, transparent); }
.cal-day.out { opacity: .35; background: none; }
.cal-day.today .cal-n { color: #fff; background: var(--jus-color-global-icon-blue); border-radius: 999px; min-width: 1.375rem; text-align: center; }
.cal-n { font-size: max(11px, .8125rem); line-height: 1.375rem; padding: 0 .25rem; margin-left: -.25rem; }
.cal-amt { font-size: max(11px, .875rem); font-weight: 600; display: inline-flex; align-items: center; gap: .25rem; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.cal-tbd, .wk-tbd { font-weight: 500; color: color-mix(in srgb, var(--jus-color-global-functional-warning) 45%, var(--jus-color-global-neutrals-text-primary)); }
.wk-tbd { font-size: max(11px, .75rem); }
.cal-q { font-style: normal; font-weight: 500; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.cal-est { width: .375rem; height: .375rem; border-radius: 50%; background: var(--jus-color-global-functional-warning); flex: none; }
.cal-count { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; max-width: 100%; }
@media (max-width: 767px) {
  .cal { padding: .625rem calc(1rem - 1px) .75rem; }
  .cal-day { min-height: 3.25rem; padding: .25rem .25rem; align-items: center; }
  .cal-n { margin-left: 0; }
  .cal-count { display: none; }
  .foot { padding: 0; }
}
/* 这个月的账：左边一个大数（税后到账），右边一张小票，从税前工资一路算到它 */
.summary { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: 2rem; padding: 1.25rem calc(1.25rem - 1px); align-items: center; }
.hero { display: flex; flex-direction: column; gap: .25rem; min-width: 0; }
.hero-label { font-size: max(11px, .875rem); color: var(--jus-color-global-neutrals-text-secondary); }
.hero-value { font-size: 2.5rem; line-height: 2.875rem; font-weight: 600; letter-spacing: -.02em; overflow: hidden; text-overflow: ellipsis; }
.hero-sub { font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); line-height: 1.4; }
.hero-sub > span { white-space: nowrap; }
.ledger { margin: 0; display: flex; flex-direction: column; font-size: max(11px, .9375rem); }
.ledger > div { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; padding: .5rem 0; }
.ledger > div + div { border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.ledger dt { min-width: 0; }
.ledger dt small { display: block; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); margin-top: .0625rem; }
.ledger dd { margin: 0; flex: none; }
.ledger .neg { color: var(--jus-color-global-neutrals-text-secondary); }
.ledger > .sum { border-top: 1px solid var(--jus-color-global-neutrals-text-primary); font-weight: 600; }
.ledger > .sum dd { font-weight: 600; }

/* 周合计：桌面上是第八列；手机上占满一行，在这一周下面 */
.cal-grid { grid-template-columns: repeat(7, minmax(0, 1fr)) minmax(5.5rem, 1.15fr); }
.wk { display: flex; flex-direction: column; align-items: flex-end; justify-content: flex-start; gap: .125rem; padding: .375rem .25rem; font-variant-numeric: tabular-nums; min-width: 0; border-left: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.wk-label { display: none; }
.wk-pay { font-size: max(11px, .875rem); font-weight: 600; }
.wk-exp { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); font-weight: 400; }
.wk-head { text-align: right; padding-right: .25rem; }
@media (max-width: 767px) {
  .summary { grid-template-columns: minmax(0, 1fr); gap: .75rem; padding: 1rem calc(1rem - 1px) .5rem; }
  .hero-value { font-size: 2.125rem; line-height: 2.5rem; }
  .ledger { font-size: max(11px, .875rem); }
  .cal-grid { grid-template-columns: repeat(7, minmax(0, 1fr)); }
  .wk-head { display: none; }
  .wk { grid-column: 1 / -1; flex-direction: row; align-items: baseline; justify-content: flex-end; gap: .5rem; border-left: 0; padding: 0 .25rem .25rem; margin-top: -.125rem; }
  .wk:empty { display: none; }
  .wk-label { display: inline; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); margin-right: auto; }
}
</style>
