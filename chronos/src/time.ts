// 两种历法的此刻。JUS 历从 1999-11-06 07:10:00 UTC 起算，一天 30 小时，一月 30 天，一年 31556736 秒，
// 首年是 0 年，月和日从 1 数起。旧的 Java 与 Go 后端把首年记作 1 年，年份比这里大 1。

export type Calendar = 'jus' | 'utc'

export interface Moment {
  year: number
  month: number
  day: number
  hour: number
  minute: number
  second: number
}

const EPOCH = Date.UTC(1999, 10, 6, 7, 10, 0)
const YEAR = 31_556_736
const DAY = 30 * 3600
const MONTH = 30 * DAY

export function jus(ms: number): Moment {
  const total = Math.floor((ms - EPOCH) / 1000)
  const inYear = total % YEAR
  const inMonth = inYear % MONTH
  const inDay = inMonth % DAY
  return {
    year: Math.floor(total / YEAR),
    month: Math.floor(inYear / MONTH) + 1,
    day: Math.floor(inMonth / DAY) + 1,
    hour: Math.floor(inDay / 3600),
    minute: Math.floor((inDay % 3600) / 60),
    second: inDay % 60,
  }
}

/** 某个时区的公历时间；不给时区，或时区名不认识，就用这台设备的。 */
export function localClock(zone?: string | null): (ms: number) => Moment {
  const options: Intl.DateTimeFormatOptions = {
    calendar: 'gregory',
    numberingSystem: 'latn',
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  }
  let format: Intl.DateTimeFormat
  try {
    format = new Intl.DateTimeFormat('en-US', { ...options, timeZone: zone || undefined })
  } catch {
    format = new Intl.DateTimeFormat('en-US', options)
  }
  return (ms) => Object.fromEntries(format.formatToParts(ms).map((p) => [p.type, Number(p.value)])) as unknown as Moment
}

export const two = (n: number) => String(n).padStart(2, '0')
export const dateText = (m: Moment) => `${m.year}-${two(m.month)}-${two(m.day)}`
export const timeText = (m: Moment) => `${two(m.hour)}:${two(m.minute)}:${two(m.second)}`
