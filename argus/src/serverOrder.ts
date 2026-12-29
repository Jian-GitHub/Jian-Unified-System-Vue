import type { Server } from './api'
import { share } from './format'

export const SORTS = ['default', 'custom', 'name', 'os', 'uptime', 'cpu', 'mem', 'disk', 'up', 'down', 'total_up', 'total_down', 'total'] as const
export type Sort = (typeof SORTS)[number]
export type Direction = 'asc' | 'desc'

export function defaultDirection(by: Sort): Direction {
  return by === 'default' || by === 'custom' || by === 'name' || by === 'os' ? 'asc' : 'desc'
}

function usage(used: number, total = 0) {
  if (total > 0 && Number.isFinite(total) && Number.isFinite(used)) return share(used, total)
}

/** 与 ServerCard 显示的列一致。未上报的读数留空，零用量仍参与排序。 */
function valueOf(s: Server, by: Exclude<Sort, 'default' | 'custom'>) {
  if (by === 'name') return s.name?.trim() || undefined
  const { state, host } = s
  if (!state) return
  switch (by) {
    case 'os': return host?.os?.split(' ')[0] || undefined
    // 开机越早，运行越久。用负时间戳比较，无需在排序时读取时钟。
    case 'uptime': return host && host.boot > 0 ? -host.boot : undefined
    case 'cpu': return state.cpu
    case 'mem': return usage(state.mem, host?.mem_total)
    case 'disk': return usage(state.disk, host?.disk_total)
    case 'up': return state.net_out_speed
    case 'down': return state.net_in_speed
    case 'total_up': return state.net_out
    case 'total_down': return state.net_in
    case 'total':
      if (Number.isFinite(state.net_out) && Number.isFinite(state.net_in)) return state.net_out + state.net_in
      return
  }
}

export function orderedServers(
  list: readonly Server[], by: Sort, direction: Direction, custom: readonly number[], locale: string,
): Server[] {
  if (by === 'default') return [...list]
  if (by === 'custom') {
    // 首次出现的位置优先。新增服务器用同一末位，稳定排序保留它们的上报顺序。
    const rank = new Map<number, number>()
    for (const id of custom) if (!rank.has(id)) rank.set(id, rank.size)
    return [...list].sort((a, b) => (rank.get(a.id) ?? rank.size) - (rank.get(b.id) ?? rank.size))
  }

  const sign = direction === 'asc' ? 1 : -1
  const collator = by === 'name' || by === 'os' ? new Intl.Collator(locale) : null
  const rows = list.map((server) => {
    const value = valueOf(server, by)
    return { server, value: typeof value === 'number' && !Number.isFinite(value) ? undefined : value }
  })
  rows.sort(({ value: a }, { value: b }) => {
    // 先处理空值，再应用方向，保证升降序都将空值排到末尾。
    if (a == null || b == null) return Number(a == null) - Number(b == null)
    return sign * (collator ? collator.compare(String(a), String(b)) : Number(a) - Number(b))
  })
  return rows.map(({ server }) => server)
}

/** 在当前显示的行中移动，再按原槽位写回。拖动过程中数据失效时保留完整顺序。 */
export function moveServer(all: readonly number[], visible: readonly number[], from: number, to: number): number[] {
  const start = visible.indexOf(from), end = visible.indexOf(to)
  if (start < 0 || end < 0 || start === end) return [...all]
  const ids = new Set(all), shown = new Set(visible)
  if (ids.size !== all.length || shown.size !== visible.length || visible.some((id) => !ids.has(id))) return [...all]

  const next = [...visible]
  next.splice(start, 1)
  next.splice(end, 0, from)
  let i = 0
  return all.map((id) => shown.has(id) ? next[i++] : id)
}
