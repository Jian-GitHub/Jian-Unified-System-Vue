// 与 Hephaestus 后端（/api，Pages Functions 代理到账本服务）的全部往来：请求、错误、数据形状，以及应用启动时
// 取回的设置（book）。金额一律是“分”的十进制字符串，id 与版本也是字符串（int64 在浏览器里会丢精度）。

import { reactive, ref } from 'vue'

// ───────────────────────────── 数据形状 ─────────────────────────────

export type Cents = string | null

export interface Session {
  owner_id: string
  display_name: string
  /** 名字三段（旧后端没有）。 */
  name?: { given: string; middle: string; family: string }
  csrf_token: string
  expires_at: string
}

export interface Profile {
  name: string
  address: string
  phone: string
  email: string
  terms_days: number
  currency: string
  tax_bps: number
  version: string
}

export interface Client {
  id: string
  name: string
  address: string
  terms_days: number | null
  archived: boolean
  version: string
}

export interface Rule {
  match: string[]
  since: string | null
  flat: Cents
  hourly: Cents
  included: number
  min: number
  /** 最多计多少分钟；0 = 不封顶（旧后端没有这个字段） */
  max?: number
  note: string
}

export interface Stream {
  id: string
  name: string
  client_id: string | null
  service_label: string
  expense_label: string
  billable: boolean
  rates: { rules: Rule[] }
  position: number
  archived: boolean
  version: string
}

export interface Mapping {
  header_row: number
  date_format: 'dmy' | 'mdy' | 'iso'
  hours: boolean
  columns: Record<string, number[]>
  /** 只导入满足这些条件的行（界面暂不编辑，原样保留） */
  filters?: { column: number; op: 'is' | 'is_not' | 'filled' | 'empty'; value: string }[]
  /** 没有类型列时每行的类型 */
  job_label?: string
  /** 金额后备列：pay / expense 的主列（核对后的值）全空时改用这些列 */
  fallback?: Record<string, number[]>
}

/** 表格里读出的一行；date_guessed 表示这一行没写日期，取自同一块里的邻行。 */
export interface ParsedRow {
  row: number
  key: string
  facts: Facts
  date_guessed: boolean
}

export interface Sheet {
  id: string
  stream_id: string
  spreadsheet: string
  tab: string
  mapping: Mapping
  synced_at: string | null
  version: string
}

export interface Book {
  profile: Profile
  clients: Client[]
  streams: Stream[]
  sheets: Sheet[]
}

export type EntryState = 'pending' | 'unbilled' | 'drafted' | 'billed' | 'paid'
export type PayBasis = 'source' | 'manual' | 'estimate' | 'pending'

/** 一次工作的事实（手工条目的全部，或同步条目在表格里的值）。 */
export interface Facts {
  date: string
  title: string
  job: string
  detail: string
  minutes: number
  team: number
  pay: Cents
  expense: Cents
  expense_note: string
}

export interface Entry extends Facts {
  id: string
  version: string
  stream_id: string
  pay_basis: PayBasis
  note: string
  state: EntryState
  invoice_id: string | null
  invoice_number: string | null
  /** 来自表格（否则是手工记的）。 */
  sourced: boolean
  /** 所有者改过的字段 → 表格里的值。 */
  changed: Record<string, string>
  missing: boolean
  deleted: boolean
}

export interface Figures {
  services: string
  estimated: string
  expenses: string
  minutes: number
  priced_minutes: number
  entries: number
  pending: number
}

export interface Overview {
  month: string
  figures: Figures
  set_aside: string
  tax_bps: number
  /** 付款方代扣（这个月服务报酬 × 税率）与到手（服务 − 代扣 + 报销） */
  withheld?: string
  take_home?: string
  /** 所选月份最后一天往前 26 周的第一天；days 只列有工作的日子 */
  from?: string
  days?: Day[]
  streams: { stream_id: string; figures: Figures }[]
  /** ready：本月以前、已填实际，可以开票；waiting：本月以前、还是估算；current：本月进行中（月初再开） */
  unbilled: { entries: number; amount: string; ready: number; ready_amount: string; waiting: number; current: number; current_amount: string }
  outstanding: { invoices: number; amount: string; overdue: number; overdue_amount: string }
  pending: number
  changed: number
  drafts: number
  months: { month: string; services: string; estimated: string; expenses?: string; received: string }[]
}

/** 每月实收：某个工作月（YYYY-MM）实际到账多少（已被代扣过税），由所有者手填。 */
export interface Receipt {
  month: string
  received_cents: number
  received_on: string | null
  note: string
  version: string
}

export interface Day {
  date: string
  services: string
  estimated: string
  expenses: string
  minutes: number
  entries: number
  pending: number
}

export type InvoiceStatus = 'draft' | 'issued' | 'paid' | 'void'

export interface Line {
  kind: 'service' | 'expense' | 'other'
  stream: string | null
  label: string
  amount: string
}

export interface Invoice {
  id: string
  client_id: string
  status: InvoiceStatus
  number: string | null
  period_from: string
  period_to: string
  lines: Line[]
  total: string
  issue_date: string | null
  due_date: string | null
  imported: boolean
  paid: Cents
  paid_on: string | null
  void_reason: string | null
  replaces_id: string | null
  version: string
}

export interface InvoiceDetail extends Invoice {
  entries: Entry[]
  pending?: number
  earlier?: number
  out_of_sync?: boolean
  replacement_id?: string | null
  /** 付款方代扣的税（只算服务行）与应到账（合计减代扣）；旧后端没有这两个字段 */
  withholding?: string
  expected?: string
}

export interface Problem {
  row: number
  label: string
  message: string
}

export interface Peek {
  rows: string[][]
  total_rows: number
  mapping: Mapping
  parsed: ParsedRow[]
  problems: Problem[]
}

export interface Plan {
  added: ParsedRow[]
  updated: { id: string; row: number; title: string; date: string; diffs: { field: string; before: string; after: string }[]; returned: boolean }[]
  gone: { id: string; title: string; date: string }[]
  unchanged: number
  problems: Problem[]
  hash: string
  /** 保存的金额列不合先估后核的规则时，后端给出改好的映射（只动金额列）。 */
  advice?: Mapping | null
}

export interface Connection {
  url: string
  bound: boolean
  connected: boolean
}

// ───────────────────────────── 请求 ─────────────────────────────

/** 后端的错误：HTTP 状态与 `{code, message}`；网络不通时 status 为 0。 */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message)
  }
  get offline() {
    return this.status === 0 || this.code === 'UNAVAILABLE' || this.status >= 500
  }
  /** 乐观锁失败（版本不符 409 / 缺版本 428）。 */
  get stale() {
    return this.code === 'VERSION_CONFLICT' || this.status === 428
  }
}

type T = (key: string, args?: Record<string, unknown>) => string

/**
 * 把任何错误变成给人看的一句话（当前语言）。已知的错误码有自己的译文；
 * 其余是服务器的具体原因（英文），非英文界面里套一句译好的前缀，不假装翻译。
 */
export function explain(e: unknown, t: T, locale: string): string {
  if (!(e instanceof ApiError)) return t('common.failed')
  if (e.stale) return t('common.stale')
  if (e.offline) return t('common.offline_body')
  if (e.code === 'NOT_FOUND') return t('common.not_found')
  if (e.code === 'RATE_LIMITED') return t('common.rate_limited')
  if (e.code === 'TOO_LARGE') return t('common.too_large')
  if (!e.message) return t('common.failed')
  return locale === 'en' ? e.message.charAt(0).toUpperCase() + e.message.slice(1) + (/[.!?]$/.test(e.message) ? '' : '.') : t('common.rejected', { m: e.message })
}

let csrf = ''
let onSignedOut: () => void = () => {}
export const whenSignedOut = (fn: () => void) => (onSignedOut = fn)

interface Options {
  body?: unknown
  /** 乐观锁：要改的对象当前的版本。 */
  version?: string
  query?: Record<string, string | number | boolean | undefined | null>
}

export async function call<T>(method: string, path: string, opts: Options = {}): Promise<T> {
  const url = new URL('/api' + path, location.origin)
  for (const [k, v] of Object.entries(opts.query ?? {})) {
    if (v !== undefined && v !== null && v !== '') url.searchParams.set(k, String(v))
  }
  const headers: Record<string, string> = {}
  if (method !== 'GET') headers['X-CSRF-Token'] = csrf
  // 版本 0 = 还没有这一行（例如从未保存过的开票人资料）：不带前置条件
  if (opts.version && opts.version !== '0') headers['If-Match'] = `"${opts.version}"`
  if (opts.body !== undefined) headers['Content-Type'] = 'application/json'
  let res: Response
  try {
    res = await fetch(url, {
      method,
      headers,
      credentials: 'same-origin',
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    })
  } catch {
    throw new ApiError(0, 'OFFLINE', '')
  }
  if (res.status === 401) {
    csrf = ''
    onSignedOut()
  }
  const text = await res.text()
  let data: any = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  if (!res.ok) throw new ApiError(res.status, data?.code ?? 'UNAVAILABLE', data?.message ?? '')
  return data as T
}

export const get = <T>(path: string, query?: Options['query']) => call<T>('GET', path, { query })
export const post = <T>(path: string, body: unknown = {}, version?: string) => call<T>('POST', path, { body, version })
export const patch = <T>(path: string, body: unknown, version?: string) => call<T>('PATCH', path, { body, version })
export const put = <T>(path: string, body: unknown, version?: string) => call<T>('PUT', path, { body, version })
export const del = <T>(path: string, version?: string) => call<T>('DELETE', path, { version })

const CJK = /^[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}]+$/u

/** 按界面语言排名字（与 Apollo 一致）：中日韩姓在前，都是汉字/假名/谚文时不加空格；其他语言名在前。 */
export function personName(s: Session | null, locale: string) {
  const n = s?.name
  if (!n || !(n.given || n.middle || n.family)) return s?.display_name ?? ''
  const east = ['zh', 'ja', 'ko'].includes(locale)
  const parts = (east ? [n.family, n.middle, n.given] : [n.given, n.middle, n.family]).map((x) => x.trim()).filter(Boolean)
  return parts.join(east && parts.every((x) => CJK.test(x)) ? '' : ' ')
}

/** 当前登录的人（设置页显示名字）。 */
export const me = ref<Session | null>(null)

/** 登录态；没有登录返回 null（页面随后去 Apollo 登录）。 */
export async function loadSession(): Promise<Session | null> {
  try {
    const s = await get<Session>('/v1/session')
    csrf = s.csrf_token
    me.value = s
    return s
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
  await del('/v1/session')
  csrf = ''
  me.value = null
}

/** Apollo 账户页（另一个站点）。 */
export function apolloUrl(path = '/user') {
  const configured = String(import.meta.env.VITE_APOLLO_URL || '').trim()
  const production = /(^|\.)jianunifiedsystem\.com$/i.test(location.hostname) ? 'https://account.jianunifiedsystem.com' : ''
  const base = configured || production || `${location.protocol}//${location.hostname}:20551`
  return new URL(path, base.endsWith('/') ? base : `${base}/`).href
}

// ───────────────────────────── 设置（全应用共享） ─────────────────────────────

export const book = reactive({
  loaded: false,
  profile: null as Profile | null,
  clients: [] as Client[],
  streams: [] as Stream[],
  sheets: [] as Sheet[],
})

export async function loadBook() {
  const b = await get<Book>('/v2/book')
  Object.assign(book, b, { loaded: true })
}

export const streamName = (id: string | null) => book.streams.find((s) => s.id === id)?.name ?? ''
export const clientName = (id: string | null) => book.clients.find((c) => c.id === id)?.name ?? ''
export const currency = () => book.profile?.currency || 'NZD'
