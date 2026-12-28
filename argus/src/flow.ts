// 流量图的公用部分：点与线的地址、名字、读数的写法，以及布局（dagre 分层，命名空间成框）。

import { Graph, layout } from '@dagrejs/dagre'
import type { FlowEdge, FlowNode, Pod } from '@/api'
import type { Pt } from '@/charts'
import { ms, percent, speed } from '@/format'

type T = (key: string, args?: Record<string, unknown>) => string

export const nodeLink = (id: string, range?: string) => ({ path: '/traffic/node', query: { id, range } })
export const edgeLink = (e: { from: string; to: string }, range?: string) => ({ path: '/traffic/edge', query: { from: e.from, to: e.to, range } })

/** Istio 自己的几个特别名字换成人话。 */
export function nodeName(n: Pick<FlowNode, 'kind' | 'name'> & { original?: string }, t: T) {
  if (n.original !== undefined && n.name !== n.original) return n.name
  if (n.kind === 'unknown') return t('traffic.unknown')
  if (n.kind === 'visitors') return t('traffic.visitors')
  if (n.name === 'PassthroughCluster') return t('traffic.passthrough')
  if (n.name === 'BlackHoleCluster') return t('traffic.blackhole')
  return n.name
}

/** 每秒不到一次就按分钟说，再少按小时说：“12 次/分”比“0.2 次/秒”像人话。 */
export function rate(v: number, t: T, like = v) {
  const [k, unit] = like >= 1 || like === 0 ? [1, 's'] : like * 60 >= 1 ? [60, 'min'] : [3600, 'h']
  const n = v * k
  return t(`traffic.per.${unit}`, { n: n >= 100 || n === 0 ? n.toFixed(0) : n >= 10 ? n.toFixed(1) : n.toFixed(2).replace(/\.?0+$/, '') })
}
/** 有好坏可说的点：工作负载与 nginx 的站点。 */
export const healthOf = (n: FlowNode) => (n.kind === 'workload' || n.kind === 'site' || n.kind === 'group' ? n.health : null)
export const failing = (e: FlowEdge) => (e.rps > 0 ? e.failed / e.rps : 0)
/** 与后端 mesh::verdict 同一条线：一成是坏了，百分之一是有异样。 */
export const tone = (share: number) => (share >= 0.1 ? 'down' : share >= 0.01 ? 'partial' : 'up')
export const errors = (share: number) => (share === 0 ? '0%' : share > 0 && share < 0.0005 ? '<0.1%' : percent(share * 100))
export const plainTcp = (e: FlowEdge) => e.rps === 0

export const LABELS = ['rate', 'latency', 'errors', 'bytes'] as const
export type Label = (typeof LABELS)[number]
/** 线上写什么。纯 TCP 的线没有请求可数，总是写流量。 */
export function edgeText(e: FlowEdge, label: Label, t: T) {
  if (label === 'bytes' || plainTcp(e)) return speed(e.bytes)
  if (label === 'latency') return e.p95 === null ? '—' : ms(e.p95)
  if (label === 'errors') return errors(failing(e))
  return rate(e.rps, t)
}

export const image = (p: Pod) => p.images.map((i) => i.replace(/^docker\.io\/(library\/)?/, '').replace(/@sha256:(\w{12}).*/, '@$1')).join(', ')

// ───────────────────────────── 布局 ─────────────────────────────

export interface Placed {
  width: number
  height: number
  nodes: (FlowNode & { x: number; y: number; w: number })[]
  edges: (FlowEdge & { key: string; d: string; lx: number; ly: number })[]
  spaces: { ns: string; x: number; y: number; w: number; h: number }[]
}

/** 过折点的圆滑线：在相邻折点的中点之间画二次曲线。 */
function bend(p: Pt[]) {
  const at = ([x, y]: Pt) => `${x.toFixed(1)},${y.toFixed(1)}`
  if (p.length < 3) return `M${p.map(at).join('L')}`
  let d = `M${at(p[0])}`
  for (let i = 1; i < p.length - 1; i++) {
    const end: Pt = i === p.length - 2 ? p[i + 1] : [(p[i][0] + p[i + 1][0]) / 2, (p[i][1] + p[i + 1][1]) / 2]
    d += `Q${at(p[i])} ${at(end)}`
  }
  return d
}

export const NODE_H = 48

/** 分层布局看给它的顺序，排出来的大小能差两成：正着、反着各排一次，留小的。 */
export function arrange(nodes: FlowNode[], edges: FlowEdge[], down: boolean, name: (n: FlowNode) => string): Placed {
  const [a, b] = [nodes, [...nodes].reverse()].map((n) => lay(n, edges, down, name))
  return a.width * a.height <= b.width * b.height ? a : b
}

/** 宽屏从左往右流，窄屏从上往下。点有多宽看它的名字，名字才不会被截断。 */
function lay(nodes: FlowNode[], edges: FlowEdge[], down: boolean, name: (n: FlowNode) => string): Placed {
  const h = NODE_H
  const pen = document.createElement('canvas').getContext('2d')!
  pen.font = `600 13px ${getComputedStyle(document.body).fontFamily}`
  const width = new Map(nodes.map((n) => [n.id, Math.round(Math.min(240, Math.max(108, pen.measureText(name(n)).width + 40)))]))
  const g = new Graph({ compound: true, multigraph: false })
  g.setGraph({ rankdir: down ? 'TB' : 'LR', nodesep: down ? 12 : 16, ranksep: down ? 36 : 20, edgesep: 8, marginx: 10, marginy: 12 })
  g.setDefaultEdgeLabel(() => ({}))
  const spaces = [...new Set(nodes.map((n) => n.ns).filter(Boolean))]
  for (const ns of spaces) g.setNode(`ns:${ns}`, {})
  for (const n of nodes) {
    g.setNode(n.id, { width: width.get(n.id)!, height: h })
    if (n.ns) g.setParent(n.id, `ns:${n.ns}`)
  }
  for (const e of edges) if (e.from !== e.to) g.setEdge(e.from, e.to, { width: 56, height: 20, labelpos: 'c' })
  layout(g)
  const size = g.graph()
  return {
    width: size.width ?? 0,
    height: size.height ?? 0,
    nodes: nodes.map((n) => ({ ...n, w: width.get(n.id)!, x: g.node(n.id).x - width.get(n.id)! / 2, y: g.node(n.id).y - h / 2 })),
    edges: edges.map((e) => {
      const key = `${e.from}>${e.to}`
      if (e.from === e.to) {
        // 自己找自己：右上角绕一个小圈
        const n = g.node(e.from)
        const [x, y] = [n.x + width.get(e.from)! / 2, n.y - h / 2]
        return { ...e, key, d: `M${x - 22},${y}C${x - 22},${y - 26} ${x + 26},${y - 4} ${x},${y + 18}`, lx: x, ly: y - 14 }
      }
      const l = g.edge(e.from, e.to) as { points: { x: number; y: number }[]; x: number; y: number }
      return { ...e, key, d: bend(l.points.map((p) => [p.x, p.y])), lx: l.x, ly: l.y }
    }),
    spaces: spaces.map((ns) => {
      const b = g.node(`ns:${ns}`)
      return { ns, x: b.x - b.width / 2, y: b.y - b.height / 2, w: b.width, h: b.height }
    }),
  }
}
