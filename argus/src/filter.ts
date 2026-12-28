// 流量图的筛选与归并。条件之间是“并且”，一个条件里选几样是“或者”；全记在网址里。

import type { FlowEdge, FlowNode } from '@/api'
import { failing } from '@/flow'

export const PICKS = ['server', 'ns', 'svc', 'source', 'proto', 'state'] as const
export type Pick = (typeof PICKS)[number]
export type Picked = Record<Pick, string[]>
export const FOLDS = ['none', 'ns', 'server'] as const
export type Fold = (typeof FOLDS)[number]

/** 前三个条件说的是点：一条线只要有一头合格就留下，看得见它与外面的往来。 */
const ofNode: Record<'server' | 'ns' | 'svc', (n: FlowNode) => string[]> = {
  server: (n) => n.on,
  // 站点与端口的 ns 写的是机器，不是命名空间
  ns: (n) => (n.ns && !n.server ? [n.ns] : []),
  svc: (n) => [n.id],
}
/** 后三个说的是线。 */
const ofEdge: Record<'source' | 'proto' | 'state', (e: FlowEdge) => string[]> = {
  source: (e) => [e.from === 'visitors' || e.from.startsWith('web:') ? 'nginx' : 'mesh'],
  proto: (e) => e.protocols,
  state: (e) => [e.failed > 0 && failing(e) >= 0.01 ? 'failing' : 'fine'],
}
const any = (want: string[], have: string[]) => !want.length || have.some((v) => want.includes(v))

export function sift(nodes: FlowNode[], edges: FlowEdge[], p: Picked): FlowEdge[] {
  const inside = new Set(nodes.filter((n) => (['server', 'ns', 'svc'] as const).every((k) => any(p[k], ofNode[k](n)))).map((n) => n.id))
  return edges.filter((e) => (inside.has(e.from) || inside.has(e.to)) && (['source', 'proto', 'state'] as const).every((k) => any(p[k], ofEdge[k](e))))
}
export const matches = (n: FlowNode, p: Picked) => (['server', 'ns', 'svc'] as const).every((k) => any(p[k], ofNode[k](n)))

/** 每个条件里有哪些可选：这张图上真的有的。 */
export function choices(nodes: FlowNode[], edges: FlowEdge[]): Record<Pick, string[]> {
  const sorted = (all: string[]) => [...new Set(all)].sort((a, b) => a.localeCompare(b))
  const busy = new Set(edges.flatMap((e) => [e.from, e.to]))
  return {
    server: sorted(nodes.flatMap(ofNode.server)),
    ns: sorted(nodes.flatMap(ofNode.ns)),
    svc: nodes.filter((n) => busy.has(n.id) && n.kind !== 'visitors' && n.kind !== 'unknown').sort((a, b) => a.name.localeCompare(b.name)).map((n) => n.id),
    source: sorted(edges.flatMap(ofEdge.source)),
    proto: sorted(edges.flatMap(ofEdge.proto)),
    state: sorted(edges.flatMap(ofEdge.state)),
  }
}

// ───────────────────────────── 归并 ─────────────────────────────

export const GROUP = 'group:'

/** 把同一组的点收成一个，点开的组照原样画在一个框里。组里只有一个点就不收：收了反而少说了话。 */
export function fold(nodes: FlowNode[], edges: FlowEdge[], by: Fold, open: string[]): { nodes: FlowNode[]; edges: FlowEdge[] } {
  if (by === 'none') return { nodes, edges }
  const label = (n: FlowNode) => (by === 'ns' ? n.ns : n.on.join(' + '))
  const groups = new Map<string, FlowNode[]>()
  for (const n of nodes) if (label(n)) groups.set(label(n), [...(groups.get(label(n)) ?? []), n])
  const home = new Map<string, string>()
  const out: FlowNode[] = nodes.filter((n) => !label(n)).map((n) => ({ ...n, ns: '' }))
  for (const [name, all] of groups) {
    if (open.includes(name) || all.length === 1) {
      out.push(...all.map((n) => ({ ...n, ns: name })))
      continue
    }
    const id = GROUP + name
    for (const n of all) home.set(n.id, id)
    out.push({
      ...all[0], id, kind: 'group', name, original: name, ns: '', server: null, on: [], replicas: null, meshed: null, members: all.length,
      health: all.some((n) => n.health === 'down') ? 'down' : all.some((n) => n.health === 'partial') ? 'partial' : 'up',
      rps_in: 0, failed_in: 0, refused_in: 0, bytes_in: 0, rps_out: 0, failed_out: 0, bytes_out: 0, restarts: 0,
    })
  }
  const at = new Map(out.map((n) => [n.id, n]))
  const lines = new Map<string, FlowEdge>()
  for (const e of edges) {
    const [from, to] = [home.get(e.from) ?? e.from, home.get(e.to) ?? e.to]
    // 组内自己的往来，点开才看得见
    if (from === to && home.has(e.from)) continue
    const key = `${from}>${to}`
    const was = lines.get(key)
    lines.set(key, was ? join(was, e) : { ...e, from, to })
    const [a, b] = [at.get(from), at.get(to)]
    if (a?.kind === 'group') (a.rps_out += e.rps), (a.failed_out += e.failed), (a.bytes_out += e.bytes)
    if (b?.kind === 'group') (b.rps_in += e.rps), (b.failed_in += e.failed), (b.refused_in += e.refused), (b.bytes_in += e.bytes)
  }
  return { nodes: out, edges: [...lines.values()] }
}

function join(a: FlowEdge, b: FlowEdge): FlowEdge {
  const codes = { ...a.codes }
  for (const [c, v] of Object.entries(b.codes)) codes[c] = (codes[c] ?? 0) + v
  // 百分位数不能相加，取慢的那条：归并后的线说的是“最慢到多慢”
  const worst = (x: number | null, y: number | null) => (x === null ? y : y === null ? x : Math.max(x, y))
  return {
    ...a, codes, protocols: [...new Set([...a.protocols, ...b.protocols])],
    rps: a.rps + b.rps, refused: a.refused + b.refused, failed: a.failed + b.failed, bytes: a.bytes + b.bytes,
    p50: worst(a.p50, b.p50), p95: worst(a.p95, b.p95), p99: worst(a.p99, b.p99),
    secure: a.secure === b.secure ? a.secure : null,
  }
}

/** 从一个点出发 `depth` 步之内够得着的，两个方向都算；值是步数。 */
export function reach(edges: Line[], from: string, depth: number): Map<string, number> {
  const seen = new Map([[from, 0]])
  for (let d = 1; d <= depth; d++) {
    const edge = [...seen].filter(([, at]) => at === d - 1).map(([id]) => id)
    for (const e of edges) {
      if (edge.includes(e.from) && !seen.has(e.to)) seen.set(e.to, d)
      if (edge.includes(e.to) && !seen.has(e.from)) seen.set(e.from, d)
    }
  }
  return seen
}
type Line = { from: string; to: string }
