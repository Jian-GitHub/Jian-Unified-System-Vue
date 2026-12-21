<script setup lang="ts">
// 概览：按周、月、季、年看一段时间。数字与图都由这段时间里的工作条目在前端加总（一个人的账，几百条）；
// 跨时段的待开票、未收款、需要处理，以及每月收到的钱，来自后端的 /v2/overview。
// 一张小票（税前 → 预扣 → 税后 → 报销 → 到账）；走势（柱子 + 滚动平均线）；
// 月与周：周一开头的日历带周合计；年：全年每天的热力图；再加按星期、按工作线。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import TrendBars, { type Bucket } from '@/components/TrendBars.vue'
import PeriodPicker from '@/components/PeriodPicker.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import HDialog from '@/components/HDialog.vue'
import EntryDialog from '@/components/EntryDialog.vue'
import EntryRow from '@/components/EntryRow.vue'
import CountUp from '@/components/CountUp.vue'
import IncomeRing from '@/components/IncomeRing.vue'
import ReceiptDialog from '@/components/ReceiptDialog.vue'
import { ApiError, book, explain, get, streamName, type Entry, type Overview, type Receipt } from '@/api'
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
const prevStart = computed(() => startOf(kind.value, shift(-1)))
const fetchFrom = computed(() => {
  const lead = leadFrom.value
  return lead < prevStart.value ? lead : prevStart.value
})
const leadFrom = computed(() => {
  const s = range.value[0]
  if (grain.value === 'day') return addDays(s, -(WINDOW.day - 1))
  if (grain.value === 'week') return addDays(mondayOf(s), -7 * (WINDOW.week - 1))
  return addMonths(s, -(WINDOW.month - 1))
})
const data = ref<Overview | null>(null)
const receipts = ref(new Map<string, Receipt>())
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
    // 每月实收取不到（例如后端还没升级）不拖垮整页：当作还没填
    const rc = get<Receipt[]>('/v2/receipts').catch(() => [] as Receipt[])
    const all: Entry[] = []
    let cursor: string | null = null
    do {
      const page: { items: Entry[]; next_cursor: string | null } = await get('/v2/entries', { from: fetchFrom.value, to: end, limit: 500, cursor: cursor ?? undefined })
      all.push(...page.items)
      cursor = page.next_cursor
    } while (cursor && mine === seq)
    const [d, r] = await Promise.all([ov, rc])
    if (mine === seq) {
      data.value = d
      receipts.value = new Map(r.map((x) => [x.month, x]))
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
// 上一段（上周、上月、上季、去年）同样加总，卡片上比一比
const prevTotals = computed(() => {
  const s = prevStart.value
  const e = addDays(range.value[0], -1)
  let services = 0
  let minutes = 0
  for (const x of entries.value ?? []) if (x.date >= s && x.date <= e) { services += n(x.pay); minutes += x.minutes }
  return { services, minutes }
})
const delta = (now: number, before: number) => (before > 0 ? Math.round(((now - before) / before) * 100) : null)
const grossDelta = computed(() => delta(totals.value.services, prevTotals.value.services))
const perDay = computed(() => (totals.value.days.size ? Math.round(totals.value.services / totals.value.days.size) : 0))
const bestDay = computed(() => {
  let best: { date: string; pay: number } | null = null
  for (const [d, f] of byDay.value) if (d >= range.value[0] && d <= range.value[1] && (!best || f.services > best.pay)) best = { date: d, pay: f.services }
  return best
})
const bps = computed(() => data.value?.tax_bps ?? 0)
// 付款方按服务报酬代扣（报销不扣）；与发票上的算法一致：四舍五入到分
const tax = (cents: number) => Math.round((cents * bps.value) / 10000)
const withheld = computed(() => tax(totals.value.services))
const net = computed(() => totals.value.services - withheld.value)
const takeHome = computed(() => net.value + totals.value.expenses)
const rate = computed(() => (totals.value.priced ? Math.round((totals.value.services * 60) / totals.value.priced) : null))
const netRate = computed(() => (rate.value === null ? null : rate.value - tax(rate.value)))
const m = (cents: number) => money(cents, locale.value)
const ringParts = computed(() => [
  { key: 'net', value: net.value, label: t('overview.net') },
  { key: 'tax', value: withheld.value, label: bps.value > 0 ? t('overview.withheld', { pct: pct(bps.value) }) : t('overview.withheld_off') },
  { key: 'exp', value: totals.value.expenses, label: t('overview.expenses') },
])
const netShare = computed(() => (totals.value.services > 0 ? `${Math.round((net.value / totals.value.services) * 100)}%` : '—'))
// 走势与“钱去了哪里”并排时（≥980）一样高：图高 = 右边卡的高度 − 图例与内边距
const whereBox = ref<HTMLElement | null>(null)
const chartH = ref(168)
const wide = window.matchMedia('(min-width: 980px)')
let whereRo: ResizeObserver | null = null
watch(whereBox, (el) => {
  whereRo?.disconnect()
  if (!el) return
  whereRo = new ResizeObserver(([e]) => (chartH.value = wide.matches ? Math.round(e.borderBoxSize[0].blockSize - 52) : 168))
  whereRo.observe(el)
})
onBeforeUnmount(() => whereRo?.disconnect())
const pct = (b: number) => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format(b / 100)
const short = (cents: number | string) => new Intl.NumberFormat(tag(locale.value), { maximumFractionDigits: 0 }).format(Math.round(Number(cents) / 100))

// 需要处理：每一行都是一件要动手的事，数为 0 的不列
const actions = computed(() => {
  const d = data.value
  if (!d) return []
  const out: { key: string; title: string; sub?: string; amount?: string; to: string | { path: string; query?: Record<string, string> } }[] = []
  const u = d.unbilled
  if (u.ready) out.push({ key: 'ready', title: t('overview.bill_ready'), sub: t('overview.bill_ready_sub', { n: u.ready }, u.ready), amount: money(u.ready_amount, locale.value), to: '/invoices' })
  if (u.waiting) out.push({ key: 'waiting', title: t('overview.todo_waiting', { n: u.waiting }, u.waiting), to: { path: '/work', query: { state: 'unbilled' } } })
  if (d.outstanding.invoices) out.push({ key: d.outstanding.overdue ? 'overdue' : 'outstanding', title: t('overview.outstanding'), sub: d.outstanding.overdue ? t('overview.overdue_amount', { amount: money(d.outstanding.overdue_amount, locale.value) }) : t('overview.invoices', { n: d.outstanding.invoices }, d.outstanding.invoices), amount: money(d.outstanding.amount, locale.value), to: '/invoices' })
  if (d.pending) out.push({ key: 'pending', title: t('overview.todo_pending', { n: d.pending }, d.pending), to: { path: '/work', query: { state: 'pending' } } })
  if (d.changed) out.push({ key: 'changed', title: t('overview.todo_changed', { n: d.changed }, d.changed), to: { path: '/work', query: { state: 'changed' } } })
  if (d.drafts) out.push({ key: 'drafts', title: t('overview.todo_drafts', { n: d.drafts }, d.drafts), to: '/invoices' })
  return out
})

// ── 走势：周、月按日；季按周；年按月。实际到账不画在这里（税前对税后没法比），在“每月实收”里对账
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
    for (let x = leadFrom.value; x <= e; x = addDays(x, 1)) {
      const f = sum(x, x)
      series.push(f.services)
      keys.push(x)
      if (!lead(x)) out.push({ key: x, label: kind.value === 'week' ? new Intl.DateTimeFormat(tag(locale.value), { weekday: 'short' }).format(asDate(x)) : String(Number(x.slice(8))), long: dayName(x, locale.value, { weekday: true, year: true }), services: String(f.services), estimated: String(f.estimated) })
    }
  } else if (grain.value === 'week') {
    for (let x = leadFrom.value; x <= e; x = addDays(x, 7)) {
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
    for (let x = leadFrom.value; x <= e; x = addMonths(x, 1)) {
      const ym = x.slice(0, 7)
      const f = sum(x, monthRange(ym)[1])
      series.push(f.services)
      keys.push(ym)
      if (!lead(x)) out.push({ key: ym, label: monthName(ym, locale.value, true), long: monthName(ym, locale.value), services: String(f.services), estimated: String(f.estimated) })
    }
  }
  const cur = trendCurrent.value
  const upto = keys.reduce((k, x, i) => (x <= cur ? i : k), -1)
  const avg = rolling(series, w, upto).slice(series.length - out.length)
  return out.map((b, i) => ({ ...b, avg: avg[i] }))
})
const trendCurrent = computed(() => (grain.value === 'month' ? now.slice(0, 7) : grain.value === 'day' ? now : mondayOf(now)))
function pickTrend(key: string) {
  if (grain.value === 'day') openDay(key)
  else if (grain.value === 'month') go('month', `${key}-01`)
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

const HEAT_C = 11 // 格子边长
const HEAT_S = 14 // 格子 + 间隙
const HEAT_L = 30 // 左边星期标签
const HEAT_T = 16 // 上面月份标签

// ── 按星期、按工作线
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

// ── 每月实收（月、季、年）：每个工作月一行，账本算的税后应收对上手填的实际到账；本月还在进行，不催
const thisMonth = now.slice(0, 7)
const receiptRows = computed(() => {
  if (!entries.value || kind.value === 'week') return []
  const out: { ym: string; expected: number; receipt: Receipt | null; diff: number | null; current: boolean }[] = []
  for (let x = range.value[0]; x <= range.value[1] && x.slice(0, 7) <= thisMonth; x = addMonths(x, 1)) {
    const ym = x.slice(0, 7)
    const [a, b] = monthRange(ym)
    let services = 0
    let expenses = 0
    for (const [d, f] of byDay.value) if (d >= a && d <= b) { services += f.services; expenses += f.expenses }
    const expected = services - tax(services) + expenses
    const receipt = receipts.value.get(ym) ?? null
    // 没工作也没填的月份不列
    if (!receipt && expected === 0) continue
    out.push({ ym, expected, receipt, diff: receipt ? receipt.received_cents - expected : null, current: ym === thisMonth })
  }
  return out.reverse()
})
// 合计只算填了实收的月份：两个以上才有意义（例如一笔钱付了两个月，分开看各差一截，合起来对得上）
const receiptTotal = computed(() => {
  const done = receiptRows.value.filter((r) => r.receipt)
  if (done.length < 2) return null
  const expected = done.reduce((a, r) => a + r.expected, 0)
  const received = done.reduce((a, r) => a + (r.receipt?.received_cents ?? 0), 0)
  return { n: done.length, expected, received, diff: received - expected }
})
const receiptOpen = ref(false)
const receiptAt = ref<(typeof receiptRows.value)[number] | null>(null)
function openReceipt(r: (typeof receiptRows.value)[number]) {
  receiptAt.value = r
  receiptOpen.value = true
}
function receiptSaved(ym: string, r: Receipt | null) {
  const next = new Map(receipts.value)
  if (r) next.set(ym, r)
  else next.delete(ym)
  receipts.value = next
}
// 月视图：这个月填了实收，税后到账卡片下面直接对照
const monthReceipt = computed(() => (kind.value === 'month' ? receipts.value.get(range.value[0].slice(0, 7)) ?? null : null))
const signed = (c: number) => money(c, locale.value, { sign: true })

const syncing = ref(false)
const empty = computed(() => book.streams.length === 0)
// ── 点某一天：弹出当天的工作（不跳走）；点一条再打开编辑
const dayOpen = ref(false)
const dayDate = ref('')
const dayItems = computed(() => (entries.value ?? []).filter((e) => e.date === dayDate.value))
const daySum = computed(() => dayItems.value.reduce((a, e) => ({ pay: a.pay + n(e.pay), exp: a.exp + n(e.expense) }), { pay: 0, exp: 0 }))
function openDay(d: string) {
  if (!(entries.value ?? []).some((e) => e.date === d)) return
  dayDate.value = d
  dayOpen.value = true
}
const editing = ref<Entry | null>(null)
const editOpen = ref(false)
function edit(e: Entry) {
  dayOpen.value = false
  editing.value = e
  editOpen.value = true
}

// ── 底部：这段时间的工作，日期倒序；多了只列前面一部分，其余去工作页看
const LIST_MAX = 60
const listed = computed(() => [...inRange.value].sort((a, b) => (a.date === b.date ? Number(b.id) - Number(a.id) : a.date < b.date ? 1 : -1)))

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
      <!-- 这段时间的账：设计稿的卡片（315×130，标题左上、图标右上、摘要在底），一卡一个数；数字滚动进来 -->
      <section class="section" :aria-busy="loading" :aria-label="label">
        <div class="cards">
          <article v-reveal="0" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ t('overview.take_home_short') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 6.5h12a1.5 1.5 0 0 1 1.5 1.5v7a1.5 1.5 0 0 1-1.5 1.5h-11A1.5 1.5 0 0 1 3 15V5.5A1.5 1.5 0 0 1 4.5 4H14"/><circle cx="13.5" cy="11.5" r="1"/></svg></span></div>
            <CountUp v-if="entries" class="card-value" :value="takeHome" :text="m" /><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub"><template v-if="monthReceipt">{{ monthReceipt.received_cents === takeHome ? t('receipt.card_ok') : t('receipt.card', { amount: m(monthReceipt.received_cents) }) }}</template><template v-else>{{ t('overview.stat.pre_tax', { amount: m(totals.services) }) }}</template></span>
          </article>
          <article v-reveal="60" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ t('overview.gross') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 16.5h14"/><path d="M5.5 13.5v-3M9 13.5V7M12.5 13.5v-5M16 13.5V4.5"/></svg></span></div>
            <CountUp v-if="entries" class="card-value" :value="totals.services" :text="m" /><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub"><template v-if="totals.estimated">{{ t('overview.stat.estimated', { amount: m(totals.estimated) }) }}</template><template v-else-if="grossDelta !== null"><span :class="grossDelta >= 0 ? 'up' : 'down'">{{ grossDelta >= 0 ? '▲' : '▼' }} {{ Math.abs(grossDelta) }}%</span> {{ t(`overview.stat.vs_${kind}`) }}</template><template v-else>{{ t('overview.entries', { n: totals.entries }, totals.entries) }}</template></span>
          </article>
          <article v-reveal="120" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ bps > 0 ? t('overview.stat.tax_title', { pct: pct(bps) }) : t('overview.withheld_off') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><path d="M7.5 12.5l5-5"/><circle cx="7.75" cy="7.75" r=".75"/><circle cx="12.25" cy="12.25" r=".75"/></svg></span></div>
            <CountUp v-if="entries" class="card-value" :value="withheld" :text="m" /><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub">{{ t('overview.stat.after_tax', { amount: m(net) }) }}</span>
          </article>
          <article v-reveal="180" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ t('overview.expenses') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h10v14l-2-1.25L11 17l-2-1.25L7 17l-2-1.25z"/><path d="M7.5 7h5M7.5 10h5"/></svg></span></div>
            <CountUp v-if="entries" class="card-value" :value="totals.expenses" :text="m" /><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub">{{ t('overview.stat.untaxed') }}</span>
          </article>
          <article v-reveal="240" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ t('overview.hours') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><circle cx="10" cy="10" r="7"/><path d="M10 6.5V10l2.5 1.5"/></svg></span></div>
            <span v-if="entries" class="card-value">{{ hours(totals.minutes, locale) }}</span><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub">{{ t('overview.work_days', { n: totals.days.size }, totals.days.size) }}</span>
          </article>
          <article v-reveal="300" v-spotlight class="card">
            <div class="card-head"><h3 class="card-title">{{ t('overview.stat.rate_title') }}</h3><span class="card-icon" aria-hidden="true"><svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M3 14l4.5-4.5 3 3L17 6"/><path d="M13 6h4v4"/></svg></span></div>
            <CountUp v-if="entries && rate" class="card-value" :value="rate" :text="m" /><span v-else-if="entries" class="card-value muted">—</span><span v-else class="skeleton card-skel" />
            <span v-if="entries" class="card-sub">{{ rate ? t('overview.stat.rate_net', { amount: m(netRate ?? 0) }) : '' }}</span>
          </article>
        </div>
      </section>

      <!-- 需要处理：只列真要动手的事；什么都没有，整节不出现。开票在月初：以前的工作填了实际才提示 -->
      <section v-if="data && actions.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('overview.todo') }}</h2></div>
        <div v-reveal="0" class="list">
          <router-link v-for="x in actions" :key="x.key" :to="x.to" class="row">
            <span class="dot" :class="x.key" aria-hidden="true" />
            <div class="row-main">
              <div class="row-title">{{ x.title }}</div>
              <div v-if="x.sub" class="row-sub">{{ x.sub }}</div>
            </div>
            <span v-if="x.amount" class="money">{{ x.amount }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
        </div>
      </section>

      <!-- 走势在左，钱去了哪里在右（手机上上下排） -->
      <div v-if="entries" class="section pair">
      <!-- 走势：柱子是每段税前工资（斜纹是估算的部分），折线是滚动平均 -->
        <section class="trend-col">
          <div class="section-head">
            <h2 class="section-title">{{ t('overview.chart.title') }}</h2>
          </div>
          <div v-reveal="0" v-spotlight class="list">
            <TrendBars :items="buckets" :current="trendCurrent" :caption="t('overview.chart.title')" :avg-label="t(`overview.chart.avg_${grain}`)" :height="chartH" @pick="pickTrend" />
          </div>
        </section>
        <!-- 钱去了哪里（最初版的收入环）：环 + 从税前算到到账的小票，每行一个色点对上环里的一段 -->
        <section class="where-col">
          <div class="section-head"><h2 class="section-title">{{ t('overview.stat.where') }}</h2></div>
          <div ref="whereBox" v-reveal="90" v-spotlight class="list where">
            <IncomeRing :parts="ringParts" :center="netShare" :caption="t('overview.stat.ring_caption')"
                        :aria="t('overview.stat.ring_aria', { pct: netShare })" />
            <ul class="legend">
              <li v-for="p in ringParts" :key="p.key"><i class="key" :class="p.key" aria-hidden="true" /><span>{{ p.label }}</span><b class="money">{{ m(p.value) }}</b></li>
            </ul>
            <p class="where-foot">
              <span>{{ t('overview.stat.per_day', { amount: m(perDay) }) }}</span>
              <button v-if="bestDay && bestDay.pay" type="button" class="link" @click="openDay(bestDay.date)">{{ t('overview.stat.best_day', { day: dayName(bestDay.date, locale), amount: m(bestDay.pay) }) }}</button>
            </p>
          </div>
        </section>
      </div>

      <!-- 每月实收：一行一个工作月；左边是账本算的税后应收，右边是手填的实际到账与差额。点一行填写或修改 -->
      <section v-if="receiptRows.length" class="section">
        <div class="section-head"><h2 class="section-title">{{ t('receipt.section') }}</h2></div>
        <div v-reveal="0" class="list receipts">
          <button v-for="r in receiptRows" :key="r.ym" type="button" class="row" @click="openReceipt(r)">
            <div class="row-main">
              <div class="row-title">{{ kind === 'month' ? monthName(r.ym, locale) : monthName(r.ym, locale, true) }}</div>
              <div class="row-sub">{{ t('receipt.expected_short', { amount: m(r.expected) }) }}</div>
            </div>
            <div class="row-end">
              <span v-if="r.receipt" class="money">{{ m(r.receipt.received_cents) }}</span>
              <span v-else class="muted">{{ r.current ? t('receipt.current') : t('receipt.fill') }}</span>
              <span v-if="r.diff !== null" class="row-sub" :class="{ ok: r.diff === 0 }">{{ r.diff === 0 ? t('receipt.matches_short') : t('receipt.diff', { amount: signed(r.diff) }) }}</span>
            </div>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <div v-if="receiptTotal" class="row total">
            <div class="row-main">
              <div class="row-title">{{ t('receipt.total', { n: receiptTotal.n }) }}</div>
              <div class="row-sub">{{ t('receipt.expected_short', { amount: m(receiptTotal.expected) }) }}</div>
            </div>
            <div class="row-end">
              <span class="money">{{ m(receiptTotal.received) }}</span>
              <span class="row-sub" :class="{ ok: receiptTotal.diff === 0 }">{{ receiptTotal.diff === 0 ? t('receipt.matches_short') : t('receipt.diff', { amount: signed(receiptTotal.diff) }) }}</span>
            </div>
            <span class="row-chevron" aria-hidden="true" />
          </div>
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
              <button v-for="c in w.days" :key="c.date" type="button" role="gridcell" class="cal-day"
                      :class="{ out: !c.inside, has: c.entries > 0 && c.inside, today: c.date === now }"
                      :tabindex="c.inside && c.entries ? 0 : -1" :disabled="!c.inside || !c.entries" @click="openDay(c.date)"
                      :aria-label="`${dayName(c.date, locale, { weekday: true })}${c.entries ? ' · ' + t('overview.entries', { n: c.entries }, c.entries) + ' · ' + money(c.pay, locale) : ''}`">
                <span class="cal-n">{{ Number(c.date.slice(8)) }}</span>
                <template v-if="c.entries && c.inside">
                  <span class="cal-amt">{{ short(c.pay) }}<i v-if="c.estimated" class="cal-est" :title="t('overview.chart.estimated')" /></span>
                  <span v-if="c.expenses" class="cal-count">+{{ short(c.expenses) }}</span>
                </template>
              </button>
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
                  <a v-if="c.inside && !c.future" :href="c.pay ? '#' : undefined" class="hc-link" :tabindex="c.pay ? 0 : -1" @click.prevent="c.pay && openDay(c.date)" @keydown.enter.prevent="c.pay && openDay(c.date)">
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

      <!-- 按星期只在季、年时看：周和月已经有日历 -->
      <template v-if="entries && inRange.length && (kind === 'quarter' || kind === 'year')">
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
      </template>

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

      <!-- 这段时间的工作：和工作页一样的行，点一条打开编辑 -->
      <section v-if="entries && listed.length" class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('overview.period_work') }}</h2>
          <router-link v-if="kind === 'month'" class="link" :to="{ path: '/work', query: { month: workMonth } }">{{ t('overview.open_work') }}</router-link>
        </div>
        <div class="list">
          <EntryRow v-for="(e, i) in listed.slice(0, LIST_MAX)" :key="e.id" :e="e" :same-day="i > 0 && listed[i - 1].date === e.date" @click="edit(e)" />
        </div>
        <p v-if="listed.length > LIST_MAX" class="section-note foot">{{ t('overview.list_more', { n: listed.length - LIST_MAX }) }}</p>
      </section>
    </template>
  </div>

  <HDialog v-model="dayOpen" :title="dayDate ? dayName(dayDate, locale, { weekday: true, year: true }) : ''"
           :subtitle="dayItems.length ? `${t('overview.entries', { n: dayItems.length }, dayItems.length)} · ${t('overview.stat.pre_tax', { amount: m(daySum.pay) })} · ${t('overview.stat.after_tax', { amount: m(daySum.pay - tax(daySum.pay)) })}${daySum.exp ? ' · ' + t('overview.stat.plus_expenses', { amount: m(daySum.exp) }) : ''}` : ''">
    <div class="h-scroll day-list">
      <EntryRow v-for="e in dayItems" :key="e.id" :e="e" hide-date @click="edit(e)" />
    </div>
  </HDialog>
  <EntryDialog v-model="editOpen" :entry="editing" @saved="load" @stale="load" />
  <ReceiptDialog v-if="receiptAt" v-model="receiptOpen" :month="receiptAt.ym" :receipt="receiptAt.receipt" :expected="receiptAt.expected" @saved="receiptSaved" />
  <SyncDialog v-model="syncing" @done="load" />
</template>

<style scoped>
.dot { width: .5rem; height: .5rem; border-radius: 50%; flex: none; background: var(--jus-color-global-icon-blue); }
.dot.pending, .dot.waiting { background: var(--jus-color-global-functional-warning); }
.dot.ready { background: var(--money-exp); }
.dot.outstanding { background: var(--money-net); }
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
.cal-day { border: 0; font: inherit; text-align: left; cursor: pointer; background: none; display: flex; flex-direction: column; align-items: flex-start; gap: .125rem; min-height: 4rem; padding: .375rem .5rem; border-radius: .5rem; text-decoration: none; color: var(--jus-color-global-neutrals-text-secondary); pointer-events: none; font-variant-numeric: tabular-nums; min-width: 0; }
.cal-day.has { pointer-events: auto; background: color-mix(in srgb, var(--jus-color-global-icon-blue) calc(8% + 0%), transparent); color: var(--jus-color-global-neutrals-text-primary); }
.cal-day:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
.cal-day:disabled { cursor: default; }
.day-list { max-height: min(26rem, 60dvh); }
/* 弹窗里的行贴着弹窗的文字线，不再缩进 */
.day-list :deep(.row) { padding-left: 0; padding-right: 0; }
.day-list :deep(.row + .row)::before { left: 0; }
.day-list :deep(.row:focus-visible) { outline-offset: 2px; }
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
/* 卡片：沿用设计稿的 .card；这里只补图标、骨架、涨跌色 */
.page { --money-net: #3B68C8; --money-tax: #D46F2E; --money-exp: #00A080; }
[data-theme="dark"] .page { --money-net: #5B8CF0; --money-tax: #F0904A; --money-exp: #00A888; }
.card-title { margin: 0; }
.card-icon { display: flex; align-items: center; justify-content: flex-end; width: 2.5rem; height: 2.5rem; flex: none; color: var(--jus-color-global-icon-blue); }
.card-icon svg { width: 1.25rem; height: 1.25rem; }
.card-skel { display: block; height: 2.25rem; width: 60%; }
.card-sub .up { color: var(--money-exp); }
.card-sub .down { color: var(--money-tax); }
.card .card-value { color: var(--jus-color-global-neutrals-text-primary); }
.cards > .card:first-child .card-value { color: var(--money-net); }
@media (max-width: 767px) {
  .card-head { align-items: flex-start; }
  .card-icon { width: 1.25rem; height: 1.25rem; }
}
/* 走势与“钱去了哪里”并排；中屏以下上下排 */
.pair { display: grid; grid-template-columns: minmax(0, 1.75fr) minmax(0, 1fr); gap: 1.25rem; align-items: start; }
.pair > section { min-width: 0; }
.where { display: flex; flex-direction: column; align-items: center; gap: .75rem; padding: 1rem calc(1.25rem - 1px) .75rem; }
.legend { list-style: none; margin: 0; padding: 0; align-self: stretch; display: flex; flex-direction: column; font-size: max(11px, .875rem); }
.legend li { white-space: nowrap; display: flex; align-items: baseline; gap: .5rem; padding: .4375rem 0; }
.legend li + li { border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.legend b { margin-left: auto; font-weight: 500; }
.where-foot { align-self: stretch; margin: 0; display: flex; flex-wrap: wrap; justify-content: space-between; gap: .25rem .75rem; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); border-top: 1px solid var(--jus-color-global-neutrals-text-dividers); padding-top: .625rem; }
.where-foot .link { font-size: inherit; padding: 0; }
.key { display: inline-block; width: .5rem; height: .5rem; border-radius: 2px; margin-right: .4375rem; vertical-align: .0625rem; }
.key.net { background: var(--money-net); }
.key.tax { background: var(--money-tax); }
.key.exp { background: var(--money-exp); }
@media (max-width: 979px) {
  .pair { grid-template-columns: minmax(0, 1fr); gap: 1.75rem; }
  .where { display: grid; grid-template-columns: auto minmax(0, 1fr); column-gap: 1.5rem; }
  .where .ring { grid-row: span 2; }
}
/* 手机：环在上，图例与脚注在下，各占一整行，不挤成两行字 */
@media (max-width: 559px) {
  .where { display: flex; flex-direction: column; }
  .where-foot { flex-direction: column; align-items: flex-start; }
}

/* 周合计：桌面上是第八列；手机上占满一行，在这一周下面 */
.cal-grid { grid-template-columns: repeat(7, minmax(0, 1fr)) minmax(5.5rem, 1.15fr); }
.wk { display: flex; flex-direction: column; align-items: flex-end; justify-content: flex-start; gap: .125rem; padding: .375rem .25rem; font-variant-numeric: tabular-nums; min-width: 0; border-left: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.wk-label { display: none; }
.wk-pay { font-size: max(11px, .875rem); font-weight: 600; }
.wk-exp { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); font-weight: 400; }
.wk-head { text-align: right; padding-right: .25rem; }
@media (max-width: 767px) {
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

.wd { padding: 1rem calc(1.25rem - 1px) .875rem; }
.wd-chart { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: .375rem; height: 12rem; }
.wd-col { display: grid; grid-template-rows: 1rem 1fr auto auto; justify-items: center; gap: .25rem; min-width: 0; }
.wd-amt { font-size: max(11px, .75rem); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.wd-track { width: 100%; max-width: 1.75rem; display: flex; align-items: flex-end; border-bottom: 1px solid var(--jus-color-global-neutrals-text-dividers); }
.wd-track i { display: block; width: 100%; border-radius: 4px 4px 0 0; background: #3B68C8; }
[data-theme="dark"] .wd-track i { background: #5b8cf0; }
.wd-name { font-size: max(11px, .8125rem); }
.wd-days { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; min-height: 1em; }
@media (max-width: 767px) {
  .period-bar { gap: .5rem; }
  .kinds { width: 100%; }
  .period-bar .stepper { flex: 1; justify-content: space-between; }
  .heat { padding: .75rem calc(1rem - 1px) .875rem; }
  .wd { padding: .875rem calc(1rem - 1px) .75rem; }
  .wd-chart { height: 10rem; }
}
/* 每月实收：沿用列表行；合计一行不可点，字重压一点，右边留出箭头的位置保持对齐 */
.receipts .row-end .row-sub { margin: 0; }
.receipts .ok { color: var(--money-net); }
.receipts .total { cursor: default; }
.receipts .total .row-chevron { visibility: hidden; }
.receipts .total .row-title { font-weight: 600; }
</style>
