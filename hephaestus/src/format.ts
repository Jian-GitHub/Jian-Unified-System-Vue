// 显示与输入：金额、时长、日期按界面语言格式化；输入的金额、时长换回后端的“分”“分钟”。

import { currency } from '@/api'
import { useSessionStore } from '@/appearance'

const tags: Record<string, string> = { zh: 'zh-CN', en: 'en-NZ', ja: 'ja-JP', ko: 'ko-KR' }
export const tag = (locale: string) => tags[locale] ?? locale

/** 分 → `$1,234.50`（币种取开票人的设置，不换汇）。 */
export function money(cents: string | number | null | undefined, locale: string, opts: { sign?: boolean } = {}) {
  if (cents === null || cents === undefined || cents === '') return '—'
  const n = Number(cents) / 100
  return new Intl.NumberFormat(tag(locale), {
    style: 'currency',
    currency: currency(),
    currencyDisplay: 'narrowSymbol',
    signDisplay: opts.sign ? 'exceptZero' : 'auto',
  }).format(n)
}

/** 分 → 输入框里的 `1234.5`。 */
export function centsToInput(cents: string | null | undefined) {
  if (cents === null || cents === undefined || cents === '') return ''
  const n = Number(cents)
  return (n / 100).toFixed(2).replace(/\.00$/, '')
}

/** 与后端 MAX_CENTS 一致（999,999,999.99）。 */
export const MAX_CENTS = 99_999_999_999

/**
 * 输入框里的金额 → 分（字符串）；空 = 未知；看不懂 → undefined。
 * 接受 `1234.5`、`1,234.50`、`$12`、`NZ$12`、`¥12`（即 money() 的输出）。
 * 逗号只认千分位（`12,50` 这种小数逗号视为看不懂，绝不悄悄放大一百倍）。
 */
export function inputToCents(raw: string): string | null | undefined {
  const t = raw.trim().replace(/^[A-Z]{0,3}\s?[$¥￥€£₩]?\s?/, '')
  if (t === '') return null
  if (!/^(\d+|\d{1,3}(,\d{3})+)(\.\d{1,2})?$/.test(t)) return undefined
  const [whole, frac = ''] = t.replace(/,/g, '').split('.')
  const cents = Number(whole) * 100 + Number(frac.padEnd(2, '0'))
  return cents > MAX_CENTS ? undefined : String(cents)
}

/** 分钟 → `2.5 h` / `2.5 小时`。 */
export function hours(minutes: number, locale: string) {
  const h = minutes / 60
  const n = new Intl.NumberFormat(tag(locale), { maximumFractionDigits: 2 }).format(h)
  return locale === 'zh' ? `${n} 小时` : locale === 'ja' ? `${n} 時間` : locale === 'ko' ? `${n}시간` : `${n} h`
}

/** `1.5` → 90；空 = 0；看不懂 → undefined。 */
export function hoursToMinutes(raw: string): number | undefined {
  const t = raw.trim()
  if (t === '') return 0
  if (!/^\d+(\.\d+)?$/.test(t)) return undefined
  return Math.round(Number(t) * 60)
}

const asDate = (ymd: string) => new Date(ymd + 'T00:00:00')

/**
 * `2026-11-03` → `11月3日 周二` / `Tue 3 Nov`（跟随语言）；
 * 设置里选了日期写法时是数字：`03/11/2026`、`11/03/2026`、`2026-11-03`（不带年时省去年份），星期仍按语言。
 */
export function day(ymd: string, locale: string, opts: { year?: boolean; weekday?: boolean } = {}) {
  const order = useSessionStore().dateFormat
  if (order && /^\d{4}-\d{2}-\d{2}$/.test(ymd)) {
    const [y, m, d] = ymd.split('-')
    const text =
      order === 'ymd' ? (opts.year ? `${y}-${m}-${d}` : `${m}-${d}`) : [...(order === 'dmy' ? [d, m] : [m, d]), ...(opts.year ? [y] : [])].join('/')
    if (!opts.weekday) return text
    const wd = new Intl.DateTimeFormat(tag(locale), { weekday: 'short' }).format(asDate(ymd))
    return `${wd} ${text}`
  }
  return new Intl.DateTimeFormat(tag(locale), {
    year: opts.year ? 'numeric' : undefined,
    month: 'short',
    day: 'numeric',
    weekday: opts.weekday ? 'short' : undefined,
  }).format(asDate(ymd))
}

/** `2026-11` → `2026年11月` / `November 2026`。 */
export function month(ym: string, locale: string, short = false) {
  return new Intl.DateTimeFormat(tag(locale), { year: short ? undefined : 'numeric', month: short ? 'short' : 'long' }).format(
    asDate(ym + '-01'),
  )
}

/** 浏览器的本地日期（不是 UTC）：编号、逾期、“今天”都以它为准。 */
export function today(d = new Date()) {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`
}

/** Postgres timestamptz 文本（`2026-12-20 08:12:33.1+00`）→ 本地日期 `YYYY-MM-DD`；直接截前 10 位在新西兰常差一天。 */
export function localDay(ts: string) {
  const d = new Date(ts.replace(' ', 'T').replace(/([+-]\d{2})$/, '$1:00'))
  return Number.isNaN(d.getTime()) ? ts.slice(0, 10) : today(d)
}

export function shiftMonth(ym: string, by: number) {
  const [y, m] = ym.split('-').map(Number)
  const d = new Date(y, m - 1 + by, 1)
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`
}

/** 某月的第一天与最后一天。 */
export function monthRange(ym: string): [string, string] {
  const [y, m] = ym.split('-').map(Number)
  const last = new Date(y, m, 0).getDate()
  return [`${ym}-01`, `${ym}-${String(last).padStart(2, '0')}`]
}
