// 数字、容量、时间的写法。容量按 1024 进位（内存与磁盘的惯例），速率按 1000（网络的惯例，与告警规则的 MB/s 一致）。

const LANG: Record<string, string> = { zh: 'zh-CN', en: 'en-NZ', ja: 'ja-JP', ko: 'ko-KR' }
export const tag = (locale: string) => LANG[locale] ?? locale

const UNITS = ['B', 'KB', 'MB', 'GB', 'TB', 'PB']
function scale(v: number, base: number) {
  let i = 0
  let n = Math.max(0, v)
  while (n >= base * 0.9995 && i < UNITS.length - 1) {
    n /= base
    i++
  }
  // 三位有效数字：9.53、95.3、953
  return `${i === 0 ? Math.round(n) : n >= 100 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2)} ${UNITS[i]}`
}
/** 整数容量不带多余的零：16 GB 而不是 16.0 GB。 */
export const bytes = (v: number) => scale(v, 1024).replace(/\.0+ /, ' ')
export const speed = (v: number) => `${scale(v, 1000)}/s`

/** 满了就写 100%，不写 100.0%。 */
export const percent = (v: number, digits = 1) => v >= 100 ? '100%' : `${v.toFixed(digits)}%`
export const share = (used: number, total: number) => (total > 0 ? Math.min(100, (used / total) * 100) : 0)
/** 可用率：不到 100 就不写成 100；没到两位小数的零头舍去。 */
export const uptime = (ok: number, bad: number) => (bad === 0 ? '100%' : `${(Math.floor((ok / (ok + bad)) * 10_000) / 100).toFixed(2)}%`)
export const ms = (v: number) => (v === 0 ? '0 ms' : v >= 1000 ? `${(v / 1000).toFixed(2)} s` : v >= 10 ? `${Math.round(v)} ms` : `${v.toFixed(1)} ms`)
export const plain = (v: number) => (Math.abs(v) >= 100 ? v.toFixed(0) : v.toFixed(1).replace(/\.0$/, ''))

/** 一段时间，只写最大的单位（“12 天”“3 小时”），由浏览器按语言写。 */
export function span(seconds: number, locale: string, style: 'long' | 'short' = 'short') {
  const s = Math.max(0, Math.round(seconds))
  const [n, unit] = s >= 86_400 ? [Math.floor(s / 86_400), 'day'] : s >= 3600 ? [Math.floor(s / 3600), 'hour'] : s >= 60 ? [Math.floor(s / 60), 'minute'] : [s, 'second']
  return new Intl.NumberFormat(tag(locale), { style: 'unit', unit: unit as string, unitDisplay: style }).format(n as number)
}

/** 一件事持续了多久，写到第二个单位（“1 小时 20 分钟”）。 */
export function lasted(seconds: number, locale: string) {
  const s = Math.round(seconds)
  const rest = s >= 86_400 ? s % 86_400 - (s % 3600) : s >= 3600 ? s % 3600 - (s % 60) : 0
  return span(s, locale) + (rest ? ` ${span(rest, locale)}` : '')
}

const cache = new Map<string, Intl.DateTimeFormat>()
export function when(at: number, locale: string, o: Intl.DateTimeFormatOptions) {
  const key = locale + JSON.stringify(o)
  let f = cache.get(key)
  if (!f) cache.set(key, (f = new Intl.DateTimeFormat(tag(locale), { hourCycle: 'h23', ...o })))
  return f.format(at * 1000)
}
export const clock = (at: number, locale: string) => when(at, locale, { hour: '2-digit', minute: '2-digit', second: '2-digit' })
export const moment = (at: number, locale: string) => when(at, locale, { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
export const date = (iso: string, locale: string) =>
  new Intl.DateTimeFormat(tag(locale), { year: 'numeric', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(iso + 'T00:00:00Z'))
/** 到某个日期还有几天（本地日历）。 */
export function daysUntil(iso: string) {
  const [y, m, d] = iso.split('-').map(Number)
  const n = new Date()
  return Math.round((Date.UTC(y, m - 1, d) - Date.UTC(n.getFullYear(), n.getMonth(), n.getDate())) / 86_400_000)
}

export function regionName(code: string, locale: string) {
  try {
    return new Intl.DisplayNames([tag(locale)], { type: 'region' }).of(code) ?? code
  } catch {
    return code
  }
}

/** 卡片上的规格：12G、7.6G、1.5T。 */
export function size(v: number): string {
  const g = v / 1024 ** 3
  const [n, unit] = g >= 999.5 ? [g / 1024, 'T'] : [g, 'G']
  return `${n >= 9.95 ? Math.round(n) : Number(n.toFixed(1))}${unit}`
}
/** 2C4T；不知道几个物理核心就只写线程。 */
export const cores = (h: { cores: number; physical?: number }) => `${h.physical ? `${h.physical}C` : ''}${h.cores}T`
