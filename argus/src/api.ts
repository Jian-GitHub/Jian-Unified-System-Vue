// 与 Argus 后端（/api，Pages Functions 代理）的往来：请求、错误、数据形状、登录态，以及实时画面。
// 实时画面（live.snap）由服务器每 2 秒推一帧（SSE），全应用共用一份；断了自动重连。

import { computed, reactive, ref, shallowRef } from 'vue'

// ───────────────────────────── 数据形状 ─────────────────────────────

export interface Host {
  os: string
  kernel: string
  arch: string
  cpu: string
  /** 线程数。 */
  cores: number
  /** 物理核心数；旧探针没有这一项。 */
  physical?: number
  mem_total: number
  swap_total: number
  disk_total: number
  boot: number
  agent: string
}

/** 此刻的读数。容量是字节，速率是字节每秒，net_in / net_out 是开机以来的累计。 */
export interface Reading {
  cpu: number
  mem: number
  swap: number
  disk: number
  load: [number, number, number]
  net_in: number
  net_out: number
  net_in_speed: number
  net_out_speed: number
  tcp: number
  udp: number
  procs: number
  temp: number | null
}

export interface Server {
  id: number
  /** 给人看的名字：有别名就是别名，原名在 original。 */
  name: string
  original: string
  sort: number
  region: string
  plan: string
  expires_on: string | null
  online: boolean
  /** Unix 秒；0 = 从未上报。 */
  last_seen: number
  host: Host | null
  state: Reading | null
}

export type Kind = 'http' | 'tcp' | 'ping' | 'metric'
export type Health = 'waiting' | 'up' | 'partial' | 'down'

export interface Service {
  id: number
  name: string
  original: string
  kind: Kind
  target: string
  expect: string
  every_s: number
  timeout_s: number
  tolerance: number
  panel: boolean
  servers: number[]
  notify: boolean
  paused: boolean
  sort: number
  health: Health
  latency_ms: number | null
  cert_days: number | null
  /** 各探测点最近一次的结果；from 0 = 面板自己。 */
  eyes: { from: number; up: boolean; at: number; latency_ms: number; detail: string }[]
}

export interface Snapshot {
  now: number
  servers: Server[]
  services: Service[]
  open_incidents: number
}

export interface Point {
  at: number
  cpu: number
  mem: number
  swap: number
  disk: number
  load: number
  net_in: number
  net_out: number
  tcp: number
  udp: number
  procs: number
}

export type Range = 'live' | '1d' | '7d' | '30d'

/** 一天：[几天前, 成功, 失败, 平均毫秒] */
export type Day = [number, number, number, number]
export type Uptime = Record<string, Day[]>

export interface Latency {
  step: number
  series: { service: number; prober: number; points: [number, number | null, number][] }[]
}

export type Metric = 'offline' | 'cpu' | 'memory' | 'disk' | 'load' | 'net_in' | 'net_out' | 'connections' | 'temperature'
export const METRICS: Metric[] = ['offline', 'cpu', 'memory', 'disk', 'load', 'net_in', 'net_out', 'connections', 'temperature']

export interface Rule {
  id: number
  metric: Metric
  above: number
  for_s: number
  servers: number[]
  enabled: boolean
}

export interface Channel {
  id: number
  name: string
  kind: 'mail' | 'webhook'
  url: string
  body: string
  enabled: boolean
}

/** 登录过 iOS 应用的手机；bell：开着通知。 */
export type CloudflareProblem = 'token' | 'scope' | 'unreachable'
export interface Cloudflare {
  connected: boolean
  problem: CloudflareProblem | null
  synced: number | null
  /** 近三十天它看见的域名。gateway：入口网关已经记着，不重复算；nginx：算在同名的站点上；off：人关掉的。 */
  hosts: { host: string; hits: number; state: 'on' | 'off' | 'nginx' | 'gateway' }[]
}

export interface Phone {
  id: number
  name: string
  seen_at: number
  bell: boolean
}

export interface Incident {
  id: number
  kind: 'rule' | 'service' | 'cert'
  subject_id: number
  subject: string
  metric: Metric | ''
  above: number | null
  value: number | null
  detail: string
  opened_at: number
  closed_at: number | null
}

// ── 流量图（后端 traffic.rs）

export type Span = '5m' | '1h' | '6h' | '1d' | '7d'
export const SPANS: Span[] = ['5m', '1h', '6h', '1d', '7d']
/** 只有“从哪里来”留得这么久。 */
export type Reach = Span | '30d'
export const REACHES: Reach[] = [...SPANS, '30d']

export interface FlowNode {
  id: string
  /** service：只知道服务名；outside：集群外面；unknown：没有边车的来客。
      site：某台机器上 nginx 的站点；port：那台机器本机的端口；visitors：nginx 前面的来客。后三样的 ns 是机器的名字。
      group：图上收成一个的一组（filter.ts），后端没有它。 */
  kind: 'workload' | 'service' | 'outside' | 'unknown' | 'site' | 'port' | 'visitors' | 'group'
  /** group 里有几个点。 */
  members?: number
  ns: string
  /** 站点与端口在哪台服务器上。 */
  server: number | null
  /** 在哪几台机器上：面板里的名字，没登记的集群节点用节点名。 */
  on: string[]
  name: string
  original: string
  rps_in: number
  failed_in: number
  refused_in: number
  bytes_in: number
  rps_out: number
  failed_out: number
  bytes_out: number
  /** [就绪, 全部]；k8s 里查不到就是 null。 */
  replicas: [number, number] | null
  restarts: number
  meshed: boolean | null
  health: 'up' | 'partial' | 'down'
}

/** 速率都是每秒；refused = 4xx，failed = 5xx 与没有答话。 */
export interface FlowEdge {
  from: string
  to: string
  protocols: string[]
  rps: number
  codes: Record<string, number>
  refused: number
  failed: number
  p50: number | null
  p95: number | null
  p99: number | null
  bytes: number
  secure: boolean | null
}

export interface Flow {
  at: number
  configured: boolean
  /** 集群是这个账户的：图里有 Istio 的一段；别的账户只有自己机器上的 nginx。 */
  cluster: boolean
  kubernetes: boolean
  nodes: FlowNode[]
  edges: FlowEdge[]
}

/** 请求从哪里来。nodes 是谁接待的，places 是地方；说不出地方的用 0（查不出）、-1（内网）、-2（只看得到 Cloudflare 的机房）。 */
export interface Origins {
  at: number
  configured: boolean
  /** 入口网关的日志没读到，只有 nginx 的那一半。 */
  partial: boolean
  /** 接上了 Cloudflare 才有；有毛病时这里只剩别处记着的与它上次说的。 */
  cloudflare: { problem: CloudflareProblem | null; synced: number | null } | null
  nodes: FlowNode[]
  places: { id: number; country: string; names: { en?: string | null; zh?: string | null; ja?: string | null }; lat: number; lon: number }[]
  homes: { name: string; lat: number; lon: number }[]
  /** [nodes 里的第几个, 地方, 次数, 其中答了 4xx、5xx 的] */
  hits: [number, number, number, number][]
}

export interface Curve {
  from: number
  to: number
  step: number
  points: { at: number; ok: number; refused: number; failed: number; p50: number | null; p95: number | null; p99: number | null; bytes: number }[]
}

export interface Pod {
  name: string
  phase: string
  ready: boolean
  restarts: number
  since: number
  node: string
  images: string[]
  trouble: string
}

type PodLine = { pod: string; points: [number, number][] }
export interface NodeDetail {
  at: number
  node: FlowNode
  peers: FlowNode[]
  edges: FlowEdge[]
  /** 曲线画的是进来的流量；没有进来的，画出去的。 */
  inward: boolean
  curve: Curve
  usage: { cpu: PodLine[]; mem: PodLine[] } | null
  pods: Pod[]
}
export interface EdgeDetail {
  at: number
  from: FlowNode
  to: FlowNode
  edge: FlowEdge | null
  curve: Curve
}

export interface Session {
  display_name: string
  name: { given: string; middle: string; family: string }
  csrf_token: string
  agent_url: string
  install_url: string
  /** 接了指标库，而且集群是这个账户的：才有“指标”探测。 */
  metrics: boolean
}

// ───────────────────────────── 请求 ─────────────────────────────

/** 后端的错误；网络不通时 status 为 0。 */
export class ApiError extends Error {
  constructor(readonly status: number) {
    super(`HTTP ${status}`)
  }
}

type T = (key: string) => string

/** 把任何错误变成给人看的一句话。 */
export function explain(e: unknown, t: T): string {
  const s = e instanceof ApiError ? e.status : -1
  if (s === 0 || s >= 500) return t('common.offline_body')
  if (s === 404) return t('common.not_found')
  if (s === 429) return t('common.rate_limited')
  if (s === 400 || s === 422) return t('common.invalid')
  return t('common.failed')
}

let csrf = ''
let onSignedOut: () => void = () => {}
export const whenSignedOut = (fn: () => void) => (onSignedOut = fn)

async function call<R>(method: string, path: string, body?: unknown): Promise<R> {
  const headers: Record<string, string> = {}
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf
  if (body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch('/api/v1' + path, { method, headers, credentials: 'same-origin', body: body === undefined ? undefined : JSON.stringify(body) })
  } catch {
    throw new ApiError(0)
  }
  if (res.status === 401) onSignedOut()
  if (!res.ok) throw new ApiError(res.status)
  try {
    return (await res.json()).data as R
  } catch {
    throw new ApiError(502)
  }
}

export const get = <R>(path: string) => call<R>('GET', path)
export const post = <R>(path: string, body: unknown = {}) => call<R>('POST', path, body)
export const put = <R>(path: string, body: unknown) => call<R>('PUT', path, body)
export const del = <R>(path: string) => call<R>('DELETE', path)

// ───────────────────────────── 登录态 ─────────────────────────────

export const me = ref<Session | null>(null)

/** 没有登录返回 null。 */
export async function loadSession(): Promise<Session | null> {
  try {
    me.value = await get<Session>('/session')
    csrf = me.value.csrf_token
    return me.value
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) return null
    throw e
  }
}

/** 去 Apollo 登录，回来后落在 `returnTo`。 */
export function signIn(returnTo = location.pathname + location.search) {
  location.assign('/api/v1/auth/start?return_to=' + encodeURIComponent(returnTo))
}

export async function signOut() {
  await del('/session')
  live.stop()
  csrf = ''
  me.value = null
}

const CJK = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u

/** 按界面语言排名字（与 Apollo 一致）：中日韩姓在前，都是汉字/假名/谚文时不加空格。 */
export function personName(s: Session | null, locale: string) {
  if (!s) return ''
  const n = s.name
  const east = ['zh', 'ja', 'ko'].includes(locale)
  const parts = (east ? [n.family, n.middle, n.given] : [n.given, n.middle, n.family]).map((x) => (x ?? '').trim()).filter(Boolean)
  return parts.length ? parts.join(east && parts.every((x) => CJK.test(x)) ? '' : ' ') : s.display_name
}

/** Apollo 账户页（另一个站点）。 */
export function apolloUrl(path = '/user') {
  const configured = String(import.meta.env.VITE_APOLLO_URL || '').trim()
  const production = /(^|\.)jianunifiedsystem\.com$/i.test(location.hostname) ? 'https://account.jianunifiedsystem.com' : ''
  const base = configured || production || `${location.protocol}//${location.hostname}:20551`
  return new URL(path, base.endsWith('/') ? base : `${base}/`).href
}

// ───────────────────────────── 实时画面 ─────────────────────────────

const snap = shallowRef<Snapshot | null>(null)
/** 收到上一帧时本机的钟；与 snap.now 一起推算服务器此刻的时间，不信本机的钟准。 */
let heardAt = 0
const status = reactive({ stale: false })
let source: EventSource | null = null
let retry = 0
let wanted = false

function take(s: Snapshot) {
  snap.value = s
  heardAt = Date.now()
  status.stale = false
}

function connect() {
  clearTimeout(retry)
  source?.close()
  source = new EventSource('/api/v1/live')
  source.onmessage = (e) => take(JSON.parse(e.data))
  source.onerror = () => {
    // 网络断了浏览器自己会重连；服务器拒绝（会话失效、网关 5xx）时它就此放弃，由我们过几秒再来
    if (source?.readyState !== EventSource.CLOSED) return
    retry = window.setTimeout(() => {
      // 先走一次普通请求：会话失效会在那里转去登录
      get<Snapshot>('/snapshot').then(take, () => {}).finally(() => wanted && connect())
    }, 4000)
  }
}

function onVisible() {
  if (!wanted) return
  // 看不见的标签页不占着连接；回来立刻接上
  if (document.hidden) {
    clearTimeout(retry)
    source?.close()
  } else connect()
}

export const live = {
  snap,
  status,
  servers: computed(() => snap.value?.servers ?? []),
  services: computed(() => snap.value?.services ?? []),
  /** 服务器此刻的 Unix 秒。 */
  now: () => (snap.value ? snap.value.now + (Date.now() - heardAt) / 1000 : Date.now() / 1000),
  async start() {
    take(await get<Snapshot>('/snapshot'))
    wanted = true
    connect()
    document.addEventListener('visibilitychange', onVisible)
    window.setInterval(() => (status.stale = wanted && !document.hidden && Date.now() - heardAt > 10_000), 1000)
  },
  stop() {
    wanted = false
    clearTimeout(retry)
    source?.close()
    document.removeEventListener('visibilitychange', onVisible)
  },
  /** 改过设置之后立刻取一帧，不等下一次推送。 */
  async refresh() {
    take(await get<Snapshot>('/snapshot'))
  },
}

export const serverName = (id: number) => live.servers.value.find((s) => s.id === id)?.name ?? `#${id}`
