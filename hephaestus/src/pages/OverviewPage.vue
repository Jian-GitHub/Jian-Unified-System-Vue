<script setup lang="ts">
// 概览：按周、月、季、年看一段时间。数字与图都由这段时间里的工作条目在前端加总（一个人的账，几百条）；
// 跨时段的待开票、未收款、需要处理，以及每月收到的钱，来自后端的 /v2/overview。
// 一张小票（税前 → 预扣 → 税后 → 报销 → 到账）；走势（柱子 + 滚动平均线）；
// 月与周：周一开头的日历带周合计；年：全年每天的热力图；再加按工作类型、按星期、按工作线。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import TrendBars, { type Bucket } from '@/components/TrendBars.vue'
import PeriodPicker from '@/components/PeriodPicker.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import { ApiError, book, explain, get, streamName, type Entry, type Overview } from '@/api'
import { day as dayName, hours, money, month as monthName, monthRange, tag, today } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const now = today()

// ── 时段：种类 + 落在其中的任意一天；写进地址栏，刷新、分享都还在
type Kind = 'week' | 'month' | 'quarter' | 'year'
const KINDS: Kind[] = ['week', 'month', 'quarter', 'year']
const KIND_KEY = 'hephaestus.period'
const asDate = (ymd: string) => new Date(ymd + 'T00:00:00')
const addDays = (ymd: string, n: number) => {
  const d = asDate(ymd)
  d.setDate(d.getDate() + n)
  return today(d)
}
const addMonths = (ymd: string, n: number) => {
  const d = asDate(ymd.slice(0, 7) + '-01')
  d.setMonth(d.getMonth() + n)
  return today(d)
}
const mondayOf = (ymd: string) => addDays(ymd, -((asDate(ymd).getDay() + 6) % 7))
const kind = computed<Kind>(() => {
  const q = String(route.query.p ?? '')
  if ((KINDS as string[]).includes(q)) return q as Kind
  if (route.query.month) return 'month'
  return (KINDS as string[]).includes(localStorage.getItem(KIND_KEY) ?? '') ? (localStorage.getItem(KIND_KEY) as Kind) : 'month'
})
const at = computed(() => {
  const a = String(route.query.at ?? '')
  if (/^\d{4}-\d{2}-\d{2}$/.test(a)) return a
  const m = String(route.query.month ?? '')
  return /^\d{4}-\d{2}$/.test(m) ? `${m}-01` : now
})
function startOf(k: Kind, ymd: string) {
  if (k === 'week') return mondayOf(ymd)
  if (k === 'month') return ymd.slice(0, 7) + '-01'
  if (k === 'quarter') return `${ymd.slice(0, 4)}-${String(Math.floor((Number(ymd.slice(5, 7)) - 1) / 3) * 3 + 1).padStart(2, '0')}-01`
  return ymd.slice(0, 4) + '-01-01'
}
const range = computed<[string, string]>(() => {
  const s = startOf(kind.value, at.value)
  if (kind.value === 'week') return [s, addDays(s, 6)]
  if (kind.value === 'month') return monthRange(s.slice(0, 7))
  if (kind.value === 'quarter') return [s, addDays(addMonths(s, 3), -1)]
  return [s, `${s.slice(0, 4)}-12-31`]
})
const shift = (by: number) => {
  const s = range.value[0]
  if (kind.value === 'week') return addDays(s, 7 * by)
  return addMonths(s, by * (kind.value === 'month' ? 1 : kind.value === 'quarter' ? 3 : 12))
}
const isNow = computed(() => range.value[0] <= now && now <= range.value[1])
function go(k: Kind, ymd: string) {
  localStorage.setItem(KIND_KEY, k)
  const s = startOf(k, ymd)
  router.replace({ query: s === startOf(k, now) ? { p: k } : { p: k, at: s } })
}
const yearText = (y: string) => new Intl.DateTimeFormat(tag(locale.value), { year: 'numeric' }).format(asDate(`${y}-07-01`))
const label = computed(() => {
  const [s, e] = range.value
  if (kind.value === 'week') return `${dayName(s, locale.value)} – ${dayName(e, locale.value, { year: s.slice(0, 4) !== now.slice(0, 4) })}`
  if (kind.value === 'month') return monthName(s.slice(0, 7), locale.value)
  if (kind.value === 'quarter') return t('overview.quarter', { year: yearText(s.slice(0, 4)), q: Math.floor(Number(s.slice(5, 7)) / 3) + 1 })
  return yearText(s.slice(0, 4))
})
const back = computed(() => t(`overview.back_${kind.value}`))

// ── 数据：/v2/overview（跨时段的事、税率、每月收到的）与这段时间（连同平均线往前看的那一截）的全部条目
const WINDOW = { day: 7, week: 4, month: 3 } as const
const grain = computed<'day' | 'week' | 'month'>(() => (kind.value === 'week' || kind.value === 'month' ? 'day' : kind.value === 'quarter' ? 'week' : 'month'))
const fetchFrom = computed(() => {
  const s = range.value[0]
  if (grain.value === 'day') return addDays(s, -(WINDOW.day - 1))
  if (grain.value === 'week') return addDays(mondayOf(s), -7 * (WINDOW.week - 1))
  return addMonths(s, -(WINDOW.month - 1))
})
const data = ref<Overview | null>(null)
const entries = ref<Entry[] | null>(null)
const error = ref<ApiError | null>(null)
const loading = ref(false)
let seq = 0
async function load() {
  const mine = ++seq
  loading.value = true
  error.value = null
  const [, end] = range.value
  try {
    const lastMonth = (end < now ? end : now).slice(0, 7)
    const ov = get<Overview>('/v2/overview', { month: lastMonth, today: now })
    const all: Entry[] = []
    let cursor: string | null = null
    do {
      const page: { items: Entry[]; next_cursor: string | null } = await get('/v2/entries', { from: fetchFrom.value, to: end, limit: 500, cursor: cursor ?? undefined })
      all.push(...page.items)
      cursor = page.next_cursor
    } while (cursor && mine === seq)
    const d = await ov
    if (mine === seq) {
      data.value = d
      entries.value = all
    }
  } catch (e) {
    if (mine === seq) error.value = e as ApiError
  } finally {
    if (mine === seq) loading.value = false
  }
}
watch(() => `${kind.value}|${range.value[0]}`, load, { immediate: true })

// ── 加总
const n = (c: string | null | undefined) => (c ? Number(c) : 0)
const inRange = computed(() => (entries.value ?? []).filter((e) => e.date >= range.value[0] && e.date <= range.value[1]))
interface DayFig { services: number; estimated: number; expenses: number; minutes: number; entries: number; pending: number }
const byDay = computed(() => {
  const m = new Map<string, DayFig>()
  for (const e of entries.value ?? []) {
    const f = m.get(e.date) ?? { services: 0, estimated: 0, expenses: 0, minutes: 0, entries: 0, pending: 0 }
    f.services += n(e.pay)
    if (e.pay_basis === 'estimate') f.estimated += n(e.pay)
    f.expenses += n(e.expense)
    f.minutes += e.minutes
    f.entries += 1
    if (e.pay === null) f.pending += 1
    m.set(e.date, f)
  }
  return m
})
const totals = computed(() => {
  const x = { services: 0, estimated: 0, expenses: 0, minutes: 0, priced: 0, entries: 0, days: new Set<string>() }
  for (const e of inRange.value) {
    x.services += n(e.pay)
    if (e.pay_basis === 'estimate') x.estimated += n(e.pay)
    x.expenses += n(e.expense)
    x.minutes += e.minutes
    if (e.pay !== null) x.priced += e.minutes
    x.entries += 1
    x.days.add(e.date)
  }
  return x
})
const bps = computed(() => data.value?.tax_bps ?? 0)
// 付款方按服务报酬代扣（报销不扣）；与发票上的算法一致：四舍五入到分
const withheld = computed(() => Math.round((totals.value.services * bps.value) / 10000))
const net = computed(() => totals.value.services - withheld.value)
const takeHome = computed(() => net.value + totals.value.expenses)
const rate = computed(() => (totals.value.priced ? Math.round((totals.value.services * 60) / totals.value.priced) : null))
const pct = (b: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(b / 100)
const short = (cents: number | string) => new Intl.NumberFormat(tag(locale.value), { maximumFractionDigits: 0 }).format(Math.round(Number(cents) / 100))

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

// ── 走势：周、月按日；季按周；年按月（年时旁边是每月收到的）
function rolling(values: (number | null)[], w: number, upto: number) {
  return values.map((_, i) => {
    if (i < w - 1 || i > upto) return undefined
    const win = values.slice(i - w + 1, i + 1)
    return win.some((v) => v === null) ? undefined : String(Math.round(win.reduce<number>((a, v) => a + (v ?? 0), 0) / w))
  })
}
const buckets = computed<Bucket[]>(() => {
  if (!entries.value) return []
  const [s, e] = range.value
  const w = WINDOW[grain.value]
  const out: Bucket[] = []
  const series: (number | null)[] = []
  const keys: string[] = []
  const sum = (a: string, b: string) => {
    let services = 0
    let estimated = 0
    for (let x = a; x <= b; x = addDays(x, 1)) {
      const f = byDay.value.get(x)
      if (f) {
        services += f.services
        estimated += f.estimated
      }
    }
    return { services, estimated }
  }
  // 平均线往前看的那一截不画柱子，只进序列
  const lead = (x: string) => x < s
  if (grain.value === 'day') {
    for (let x = fetchFrom.value; x <= e; x = addDays(x, 1)) {
      const f = sum(x, x)
      series.push(f.services)
      keys.push(x)
      if (!lead(x)) out.push({ key: x, label: kind.value === 'week' ? new Intl.DateTimeFormat(tag(locale.value), { weekday: 'short' }).format(asDate(x)) : String(Number(x.slice(8))), long: dayName(x, locale.value, { weekday: true, year: true }), services: String(f.services), estimated: String(f.estimated) })
    }
  } else if (grain.value === 'week') {
    for (let x = fetchFrom.value; x <= e; x = addDays(x, 7)) {
      const end = addDays(x, 6)
      // 落在时段两端的周只算时段里的日子，柱子加起来与上面的账对得上
      const a = x < s ? s : x
      const b = end > e ? e : end
      const shown = end >= s
      const f = shown ? sum(a, b) : sum(x, end)
      series.push(f.services)
      keys.push(x)
      if (shown) out.push({ key: x, label: dayName(a, locale.value), long: `${dayName(a, locale.value)} – ${dayName(b, locale.value, { year: true })}`, services: String(f.services), estimated: String(f.estimated) })
    }
  } else {
    const received = new Map((data.value?.months ?? []).map((m) => [m.month, m.received]))
    for (let x = fetchFrom.value; x <= e; x = addMonths(x, 1)) {
      const ym = x.slice(0, 7)
      const f = sum(x, monthRange(ym)[1])
      series.push(f.services)
      keys.push(ym)
      if (!lead(x)) out.push({ key: ym, label: monthName(ym, locale.value, true), long: monthName(ym, locale.value), services: String(f.services), estimated: String(f.estimated), received: received.get(ym) ?? '0' })
    }
  }
  const cur = trendCurrent.value
  const upto = keys.reduce((k, x, i) => (x <= cur ? i : k), -1)
  const avg = rolling(series, w, upto).slice(series.length - out.length)
  return out.map((b, i) => ({ ...b, avg: avg[i] }))
})
const trendCurrent = computed(() => (grain.value === 'month' ? now.slice(0, 7) : grain.value === 'day' ? now : mondayOf(now)))
function pickTrend(key: string) {
  if (grain.value === 'month') go('month', `${key}-01`)
  else if (grain.value === 'week') go('week', key)
}

// ── 日历（周、月）：周一开头，每周一行加合计
const weekdays = computed(() => Array.from({ length: 7 }, (_, i) => new Intl.DateTimeFormat(tag(locale.value), { weekday: 'narrow' }).format(new Date(2024, 0, 1 + i))))
const weeks = computed(() => {
  const [first, last] = range.value
  const out: { start: string; pay: number; expenses: number; days: { date: string; inside: boolean; pay: number; expenses: number; entries: number; estimated: boolean }[] }[] = []
  for (let w = mondayOf(first); w <= last; w = addDays(w, 7)) {
    const days = Array.from({ length: 7 }, (_, i) => {
      const x = addDays(w, i)
      const f = byDay.value.get(x)
      return { date: x, inside: x >= first && x <= last, pay: f?.services ?? 0, expenses: f?.expenses ?? 0, entries: f?.entries ?? 0, estimated: !!f && f.estimated > 0 }
    })
    const inside = days.filter((d) => d.inside)
    out.push({ start: w, days, pay: inside.reduce((a, d) => a + d.pay, 0), expenses: inside.reduce((a, d) => a + d.expenses, 0) })
  }
  return out
})

// ── 全年热力图（年）：列是周、行是周一到周日；颜色按当天税前工资分四档（同一个色相由浅到深）
const heat = computed(() => {
  if (kind.value !== 'year') return null
  const [s, e] = range.value
  const vals = [...byDay.value.entries()].filter(([d, f]) => d >= s && d <= e && f.services > 0).map(([, f]) => f.services).sort((a, b) => a - b)
  const q = (p: number) => vals[Math.min(vals.length - 1, Math.floor(p * vals.length))] ?? 0
  const cuts = [q(0.25), q(0.5), q(0.75)]
  const level = (v: number) => (v <= 0 ? 0 : v <= cuts[0] ? 1 : v <= cuts[1] ? 2 : v <= cuts[2] ? 3 : 4)
  const cols: { key: string; month: string; cells: { date: string; inside: boolean; level: number; pay: number; future: boolean }[] }[] = []
  for (let w = mondayOf(s); w <= e; w = addDays(w, 7)) {
    const cells = Array.from({ length: 7 }, (_, i) => {
      const x = addDays(w, i)
      const pay = byDay.value.get(x)?.services ?? 0
      return { date: x, inside: x >= s && x <= e, level: level(pay), pay, future: x > now }
    })
    // 这一列里出现某月 1 号，就在上面标这个月
    const first = cells.find((c) => c.inside && c.date.slice(8) === '01')
    cols.push({ key: w, month: first ? monthName(first.date.slice(0, 7), locale.value, true) : '', cells })
  }
  return cols
})

// ── 按工作类型、按星期、按工作线
const byJob = computed(() => {
  const m = new Map<string, { names: Map<string, number>; count: number; minutes: number; priced: number; pay: number }>()
  for (const e of inRange.value) {
    const k = e.job.trim().replace(/\s+/g, ' ').toLowerCase() || '—'
    const x = m.get(k) ?? { names: new Map(), count: 0, minutes: 0, priced: 0, pay: 0 }
    x.names.set(e.job.trim() || '—', (x.names.get(e.job.trim() || '—') ?? 0) + 1)
    x.count += 1
    x.minutes += e.minutes
    if (e.pay !== null) x.priced += e.minutes
    x.pay += n(e.pay)
    m.set(k, x)
  }
  const rows = [...m.entries()].map(([k, x]) => ({
    key: k,
    name: [...x.names.entries()].sort((a, b) => b[1] - a[1])[0][0],
    count: x.count,
    minutes: x.minutes,
    pay: x.pay,
    rate: x.priced ? Math.round((x.pay * 60) / x.priced) : null,
  }))
  rows.sort((a, b) => b.pay - a.pay || b.count - a.count)
  return rows
})
const HEAT_C = 11 // 格子边长
const HEAT_S = 14 // 格子 + 间隙
const HEAT_L = 30 // 左边星期标签
const HEAT_T = 16 // 上面月份标签
const JOBS_SHOWN = 6
const showAllJobs = ref(false)
const jobMax = computed(() => Math.max(1, ...byJob.value.map((j) => j.pay)))
const byWeekday = computed(() => {
  const out = Array.from({ length: 7 }, () => ({ pay: 0, days: new Set<string>() }))
  for (const e of inRange.value) {
    const i = (asDate(e.date).getDay() + 6) % 7
    out[i].pay += n(e.pay)
    out[i].days.add(e.date)
  }
  return out.map((x, i) => ({ i, pay: x.pay, days: x.days.size }))
})
const weekdayMax = computed(() => Math.max(1, ...byWeekday.value.map((x) => x.pay)))
const weekdayLong = (i: number) => new Intl.DateTimeFormat(tag(locale.value), { weekday: 'long' }).format(new Date(2024, 0, 1 + i))
const weekdayShort = (i: number) => new Intl.DateTimeFormat(tag(locale.value), { weekday: 'short' }).format(new Date(2024, 0, 1 + i))
const byStream = computed(() => {
  const m = new Map<string, { count: number; minutes: number; pay: number; expenses: number }>()
  for (const e of inRange.value) {
    const x = m.get(e.stream_id) ?? { count: 0, minutes: 0, pay: 0, expenses: 0 }
    x.count += 1
    x.minutes += e.minutes
    x.pay += n(e.pay)
    x.expenses += n(e.expense)
    m.set(e.stream_id, x)
  }
  return [...m.entries()].map(([id, x]) => ({ id, ...x })).sort((a, b) => b.pay - a.pay)
})

const syncing = ref(false)
const empty = computed(() => book.streams.length === 0)
const workMonth = computed(() => (kind.value === 'month' ? range.value[0].slice(0, 7) : undefined))
</script>

<template>
  <AppHead :title="t('nav.overview')">
    <button v-if="book.sheets.length" type="button" class="pill" @click="syncing = true">{{ t('overview.sync_all') }}</button>
  </AppHead>

  <div class="page">
    <!-- 时段：种类（分段控件）+ 前后翻 + 点名字直接选 -->
    <div class="page-bar period-bar">
      <div class="seg kinds" role="radiogroup" :aria-label="t('overview.period_kind')" :style="{ '--i': KINDS.indexOf(kind), '--n': 4 }">
        <span class="seg-thumb" aria-hidden="true" />
        <button v-for="k in KINDS" :key="k" type="button" role="radio" :aria-checked="kind === k" :class="{ on: kind === k }" @click="go(k, isNow ? now : range[0])">
          {{ t(`overview.period.${k}`) }}
        </button>
      </div>
      <div class="stepper">
        <button type="button" class="icon-btn" :aria-label="t('common.previous')" @click="go(kind, shift(-1))">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <PeriodPicker :at="range[0]" :mode="kind" :label="label" :today="now" @pick="(d) => go(kind, kind === 'week' ? (d.slice(0, 7) === now.slice(0, 7) ? now : d) : d)" />
        <button type="button" class="icon-btn" :aria-label="t('common.next')" :disabled="shift(1) > now" @click="go(kind, shift(1))">
          <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
      <button v-if="!isNow" type="button" class="link" @click="go(kind, now)">{{ back }}</button>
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
      <!-- 这段时间的账：一个大数（税后到账），右边是一张小票，从税前工资一路算到它 -->
      <section class="section" :aria-busy="loading">
        <div class="list summary">
          <div class="hero">
            <span class="hero-label">{{ t('overview.take_home', { month: label }) }}</span>
            <span v-if="entries" class="hero-value money">{{ money(takeHome, locale) }}</span><span v-else class="skeleton" style="height: 2.75rem; width: 70%" />
            <span v-if="entries" class="hero-sub">
              <span>{{ t('overview.entries', { n: totals.entries }, totals.entries) }}</span> · <span>{{ t('overview.work_days', { n: totals.days.size }, totals.days.size) }}</span> · <span>{{ hours(totals.minutes, locale) }}</span><template v-if="rate"> · <span>{{ t('overview.rate', { rate: money(rate, locale) }) }}</span></template>
            </span>
          </div>
          <dl v-if="entries && data" class="ledger">
            <div>
              <dt>{{ t('overview.gross') }}<small v-if="totals.estimated">{{ t('overview.of_which_estimated', { amount: money(totals.estimated, locale) }) }}</small></dt>
              <dd class="money">{{ money(totals.services, locale) }}</dd>
            </div>
            <div>
              <dt>{{ bps > 0 ? t('overview.withheld', { pct: pct(bps) }) : t('overview.withheld_off') }}</dt>
              <dd class="money neg">−{{ money(withheld, locale) }}</dd>
            </div>
            <div>
              <dt>{{ t('overview.net') }}</dt>
              <dd class="money">{{ money(net, locale) }}</dd>
            </div>
            <div>
              <dt>{{ t('overview.expenses') }}<small>{{ t('overview.expenses_sub') }}</small></dt>
              <dd class="money">+{{ money(totals.expenses, locale) }}</dd>
            </div>
            <div class="sum">
              <dt>{{ t('overview.received_est') }}</dt>
              <dd class="money">{{ money(takeHome, locale) }}</dd>
            </div>
          </dl>
        </div>
      </section>

      <!-- 跨时段的：待开票、未收款，以及需要处理的事 -->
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

      <!-- 走势：柱子是每段税前工资（斜纹是估算的部分），折线是滚动平均；年时旁边是每月收到的 -->
      <section v-if="entries" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.chart.title') }}</h2>
          <span class="section-note">{{ t(`overview.chart.by_${grain}`) }}</span>
        </div>
        <div class="list">
          <TrendBars :items="buckets" :current="trendCurrent" :caption="t('overview.chart.title')" :avg-label="t(`overview.chart.avg_${grain}`)" @pick="pickTrend" />
        </div>
      </section>

      <!-- 日历（周、月）：周一到周日一行，右边（手机上是下面）是这一周的合计；格子里是税前工资，报销另列 -->
      <section v-if="entries && (kind === 'month' || kind === 'week')" class="section">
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
                           :class="{ out: !c.inside, has: c.entries > 0 && c.inside, today: c.date === now }"
                           :to="{ path: '/work', query: { month: c.date.slice(0, 7) } }" :tabindex="c.inside && c.entries ? 0 : -1"
                           :aria-label="`${dayName(c.date, locale, { weekday: true })}${c.entries ? ' · ' + t('overview.entries', { n: c.entries }, c.entries) + ' · ' + money(c.pay, locale) : ''}`">
                <span class="cal-n">{{ Number(c.date.slice(8)) }}</span>
                <template v-if="c.entries && c.inside">
                  <span class="cal-amt">{{ short(c.pay) }}<i v-if="c.estimated" class="cal-est" :title="t('overview.chart.estimated')" /></span>
                  <span v-if="c.expenses" class="cal-count">+{{ short(c.expenses) }}</span>
                </template>
              </router-link>
              <div class="wk" role="gridcell">
                <template v-if="w.pay || w.expenses">
                  <span class="wk-label">{{ t('overview.week_total') }}</span>
                  <span class="wk-pay money">{{ money(w.pay, locale) }}</span>
                  <span v-if="w.expenses" class="wk-exp money">+{{ money(w.expenses, locale) }}</span>
                </template>
              </div>
            </template>
          </div>
        </div>
      </section>

      <!-- 全年每天（年）：一格一天，颜色越深当天税前工资越多 -->
      <section v-if="heat" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.heat.title') }}</h2>
          <span class="section-note heat-legend" aria-hidden="true">{{ t('overview.heat.less') }}<i v-for="l in [0, 1, 2, 3, 4]" :key="l" class="hc" :class="'l' + l" />{{ t('overview.heat.more') }}</span>
        </div>
        <div class="list heat">
          <div class="heat-scroll">
            <!-- SVG 等比缩放：格子永远是正方形；手机上不小于每格 10px，横向可滑 -->
            <svg class="heat-svg" :viewBox="`0 0 ${HEAT_L + heat.length * HEAT_S} ${HEAT_T + 7 * HEAT_S}`" :style="{ minWidth: `${HEAT_L + heat.length * 12}px` }" role="img" :aria-label="t('overview.heat.title')">
              <text v-for="i in [0, 2, 4, 6]" :key="'w' + i" class="heat-t" :x="0" :y="HEAT_T + i * HEAT_S + HEAT_C - 2">{{ weekdayShort(i) }}</text>
              <g v-for="(col, ci) in heat" :key="col.key">
                <text v-if="col.month" class="heat-t" :x="HEAT_L + ci * HEAT_S" :y="HEAT_T - 6">{{ col.month }}</text>
                <template v-for="(c, ri) in col.cells" :key="c.date">
                  <a v-if="c.inside && !c.future" :href="router.resolve({ query: { p: 'week', at: mondayOf(c.date) } }).href" class="hc-link" @click.prevent="go('week', c.date)">
                    <rect :x="HEAT_L + ci * HEAT_S" :y="HEAT_T + ri * HEAT_S" :width="HEAT_C" :height="HEAT_C" rx="2" class="hc" :class="'l' + c.level">
                      <title>{{ dayName(c.date, locale, { weekday: true, year: true }) }} · {{ money(c.pay, locale) }}</title>
                    </rect>
                  </a>
                </template>
              </g>
            </svg>
          </div>
        </div>
      </section>

      <div v-if="entries && inRange.length" class="duo">
        <!-- 按工作类型：金额长条；下面一行是条数、工时、时薪 -->
        <section class="section">
          <div class="section-head"><h2 class="section-title">{{ t('overview.by_job') }}</h2></div>
          <div class="list">
            <div v-for="j in (showAllJobs ? byJob : byJob.slice(0, JOBS_SHOWN))" :key="j.key" class="row job">
              <div class="row-main">
                <div class="job-top">
                  <span class="row-title">{{ j.name }}</span>
                  <span class="money">{{ money(j.pay, locale) }}</span>
                </div>
                <div class="meter" aria-hidden="true"><i :style="{ width: `${Math.max(1.5, (j.pay / jobMax) * 100)}%` }" /></div>
                <div class="row-sub">
                  {{ t('overview.entries', { n: j.count }, j.count) }} · {{ hours(j.minutes, locale) }}<template v-if="j.rate"> · {{ t('overview.rate', { rate: money(j.rate, locale) }) }}</template>
                </div>
              </div>
            </div>
            <button v-if="byJob.length > JOBS_SHOWN" type="button" class="row more" @click="showAllJobs = !showAllJobs">
              {{ showAllJobs ? t('overview.fewer') : t('overview.all_jobs', { n: byJob.length }) }}
            </button>
          </div>
        </section>

        <!-- 按星期：七根柱子，上面是金额，下面是星期几与几天 -->
        <section class="section">
          <div class="section-head"><h2 class="section-title">{{ t('overview.by_weekday') }}</h2></div>
          <div class="list wd">
            <div class="wd-chart" role="list">
              <div v-for="d in byWeekday" :key="d.i" class="wd-col" role="listitem" :aria-label="`${weekdayLong(d.i)} · ${money(d.pay, locale)} · ${t('overview.work_days', { n: d.days }, d.days)}`">
                <span class="wd-amt" aria-hidden="true">{{ d.pay ? short(d.pay) : '' }}</span>
                <span class="wd-track" aria-hidden="true"><i :style="{ height: d.pay ? `max(3px, ${(d.pay / weekdayMax) * 100}%)` : '0' }" /></span>
                <span class="wd-name" aria-hidden="true">{{ weekdays[d.i] }}</span>
                <span class="wd-days" aria-hidden="true">{{ d.days ? t('overview.days_short', { n: d.days }) : '' }}</span>
              </div>
            </div>
          </div>
        </section>
      </div>

      <section v-if="byStream.length > 1" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('overview.by_stream') }}</h2></div>
        <div class="list">
          <router-link v-for="s in byStream" :key="s.id" class="row" :to="{ path: '/work', query: { stream: s.id, month: workMonth } }">
            <div class="row-main">
              <div class="row-title">{{ streamName(s.id) }}</div>
              <div class="row-sub">{{ t('overview.entries', { n: s.count }, s.count) }} · {{ hours(s.minutes, locale) }}</div>
            </div>
            <div class="row-end">
              <span class="money">{{ money(s.pay, locale) }}</span>
              <span v-if="s.expenses" class="row-sub num">+ {{ money(s.expenses, locale) }}</span>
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
.seg { position: relative; display: grid; grid-template-columns: repeat(var(--n, 3), 1fr); padding: 2px; border-radius: .5rem; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 14%, transparent); min-width: 10.5rem; }
.seg button { position: relative; z-index: 1; border: 0; background: none; font: inherit; font-size: max(11px, .8125rem); padding: .3rem .75rem; min-height: 1.75rem; color: var(--jus-color-global-neutrals-text-primary); cursor: pointer; border-radius: .375rem; }
.seg button.on { font-weight: 600; }
.seg button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
.seg button::before { content: ''; position: absolute; inset: -8px 0; }
.seg-thumb { position: absolute; top: 2px; bottom: 2px; left: 2px; width: calc((100% - 4px) / var(--n, 3)); border-radius: .375rem; background: var(--jus-color-global-neutrals-pure-white); box-shadow: 0 1px 3px rgb(0 0 0 / .12), 0 0 0 .5px rgb(0 0 0 / .04); transform: translateX(calc(var(--i) * 100%)); transition: transform .25s cubic-bezier(.3, .7, .4, 1); }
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
/* 时段栏：分段控件在左，翻页与名字在中，回到现在在右；窄屏分两行 */
.period-bar { display: flex; align-items: center; gap: .75rem 1.25rem; flex-wrap: wrap; }
.kinds { min-width: 14rem; }
.period-bar .stepper { gap: .5rem; }

/* 全年热力图：53 列 × 7 行的小方格；同一色相四档，0 是空格的底色 */
.heat { padding: .875rem calc(1.25rem - 1px) 1rem; }
.heat-scroll { overflow-x: auto; scrollbar-width: thin; }
.heat-svg { display: block; width: 100%; height: auto; }
.heat-t { font-size: 10px; fill: var(--jus-color-global-neutrals-text-secondary); }
.hc { fill: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 14%, transparent); }
.hc.l1 { fill: #c6d5f5; }
.hc.l2 { fill: #8fadeb; }
.hc.l3 { fill: #5a84dc; }
.hc.l4 { fill: #2f58b8; }
[data-theme="dark"] .hc.l1 { fill: #23345c; }
[data-theme="dark"] .hc.l2 { fill: #31508f; }
[data-theme="dark"] .hc.l3 { fill: #4a72c8; }
[data-theme="dark"] .hc.l4 { fill: #7fa3f0; }
.hc-link:focus-visible { outline: none; }
.hc-link:focus-visible .hc { stroke: var(--jus-color-global-icon-blue); stroke-width: 2; }
.hc-link:hover .hc { stroke: var(--jus-color-global-neutrals-text-primary); stroke-width: 1; }
/* 图例的小方块（HTML） */
i.hc { display: inline-block; width: .625rem; height: .625rem; border-radius: 2px; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 14%, transparent); }
i.hc.l1 { background: #c6d5f5; } i.hc.l2 { background: #8fadeb; } i.hc.l3 { background: #5a84dc; } i.hc.l4 { background: #2f58b8; }
[data-theme="dark"] i.hc.l1 { background: #23345c; } [data-theme="dark"] i.hc.l2 { background: #31508f; } [data-theme="dark"] i.hc.l3 { background: #4a72c8; } [data-theme="dark"] i.hc.l4 { background: #7fa3f0; }
.heat-legend { display: inline-flex; align-items: center; gap: 3px; }
.heat-legend .hc:first-of-type { margin-left: .25rem; }
.heat-legend .hc:last-of-type { margin-right: .25rem; }

/* 两张并排的卡：按工作类型、按星期；窄屏上下排 */
.duo { display: grid; grid-template-columns: minmax(0, 3fr) minmax(0, 2fr); gap: 0 1.5rem; align-items: start; margin-top: 2.25rem; }
.duo > .section { margin-top: 0; }
.job { align-items: stretch; }
.job-top { display: flex; align-items: baseline; justify-content: space-between; gap: .75rem; }
.job-top .row-title { font-size: max(11px, .9375rem); }
.meter { height: 4px; border-radius: 2px; margin: .375rem 0 .3125rem; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 12%, transparent); overflow: hidden; }
.meter i { display: block; height: 100%; border-radius: 2px; background: #3B68C8; }
[data-theme="dark"] .meter i { background: #5b8cf0; }
.row.more { justify-content: center; color: var(--jus-color-global-icon-blue); min-height: 2.75rem; font-size: max(11px, .875rem); }
.wd { padding: 1rem calc(1.25rem - 1px) .875rem; }
.wd-chart { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .375rem; height: 12rem; }
.wd-col { display: grid; grid-template-rows: 1rem 1fr auto auto; justify-items: center; gap: .25rem; min-width: 0; }
.wd-amt { font-size: max(11px, .75rem); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.wd-track { width: 100%; max-width: 1.75rem; display: flex; align-items: flex-end; border-bottom: 1px solid var(--jus-color-global-neutrals-text-dividers); }
.wd-track i { display: block; width: 100%; border-radius: 4px 4px 0 0; background: #3B68C8; }
[data-theme="dark"] .wd-track i { background: #5b8cf0; }
.wd-name { font-size: max(11px, .8125rem); }
.wd-days { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; min-height: 1em; }
@media (max-width: 979px) {
  .duo { grid-template-columns: minmax(0, 1fr); }
  .duo > .section + .section { margin-top: 2.25rem; }
}
@media (max-width: 767px) {
  .period-bar { gap: .5rem; }
  .kinds { width: 100%; }
  .period-bar .stepper { flex: 1; justify-content: space-between; }
  .heat { padding: .75rem calc(1rem - 1px) .875rem; }
  .wd { padding: .875rem calc(1rem - 1px) .75rem; }
  .wd-chart { height: 10rem; }
}
</style>
