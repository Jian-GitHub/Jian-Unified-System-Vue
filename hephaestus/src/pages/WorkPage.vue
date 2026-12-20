<script setup lang="ts">
// 工作：按日分组的条目（日期倒序，游标分页）。筛选：工作线、状态、月份、搜索；回收站。
// 筛选写在地址栏里，概览里的“待定价”“与表格不一致”直接链到这里。点一行打开编辑。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import EntryDialog from '@/components/EntryDialog.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import { ApiError, book, explain, get, post, streamName, type Entry } from '@/api'
import { hours, money, month as monthName, monthRange, shiftMonth, tag, today } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const states = ['', 'pending', 'unbilled', 'drafted', 'billed', 'paid', 'changed'] as const
const q = (k: string) => (typeof route.query[k] === 'string' ? (route.query[k] as string) : '')
const filters = computed(() => ({
  stream: q('stream'),
  state: (states as readonly string[]).includes(q('state')) ? q('state') : '',
  month: /^\d{4}-\d{2}$/.test(q('month')) ? q('month') : '',
  q: q('q'),
  deleted: q('trash') === '1',
}))
function setFilter(k: string, v: string) {
  const next: Record<string, string> = { ...(route.query as Record<string, string>), [k]: v }
  for (const key of Object.keys(next)) if (!next[key]) delete next[key]
  router.replace({ query: next })
}

const search = ref(filters.value.q)
let timer = 0
watch(search, (v) => {
  clearTimeout(timer)
  timer = window.setTimeout(() => setFilter('q', v.trim()), 300)
})

const items = ref<Entry[]>([])
const next = ref<string | null>(null)
const loading = ref(false)
const loaded = ref(false)
const error = ref<ApiError | null>(null)

// 只采用最新一次请求的结果：筛选连续变化或“更多”还在路上时，旧响应一律丢弃
let seq = 0
async function load(more = false) {
  const mine = ++seq
  loading.value = true
  error.value = null
  const f = filters.value
  const [from, to] = f.month ? monthRange(f.month) : ['', '']
  try {
    const page = await get<{ items: Entry[]; next_cursor: string | null }>('/v2/entries', {
      from, to, stream: f.stream, state: f.state, q: f.q, deleted: f.deleted || undefined, cursor: more ? next.value : undefined, limit: 100,
    })
    if (mine !== seq) return
    items.value = more ? [...items.value, ...page.items] : page.items
    next.value = page.next_cursor
    loaded.value = true
  } catch (e) {
    if (mine === seq) error.value = e as ApiError
  } finally {
    if (mine === seq) loading.value = false
  }
}
watch(filters, () => load(), { immediate: true, deep: true })

// 按月分组（一天常常只有一条），日期放在每一行的最前面
const groups = computed(() => {
  const out: { month: string; items: Entry[] }[] = []
  for (const e of items.value) {
    const last = out[out.length - 1]
    if (last && last.month === e.date.slice(0, 7)) last.items.push(e)
    else out.push({ month: e.date.slice(0, 7), items: [e] })
  }
  return out
})
const meta = (e: Entry) =>
  [e.minutes ? hours(e.minutes, locale.value) : '', e.team > 1 ? `×${e.team}` : '', e.expense && e.expense !== '0' ? `+${money(e.expense, locale.value)}` : '']
    .filter(Boolean)
    .join(' · ')
const dayNum = (d: string) => Number(d.slice(8, 10))
const weekday = (d: string) => new Intl.DateTimeFormat(tag(locale.value), { weekday: 'short' }).format(new Date(d + 'T00:00:00'))

const editing = ref<Entry | null>(null)
const dialog = ref(false)
const syncing = ref(false)
function open(e: Entry | null) {
  editing.value = e
  dialog.value = true
}
function onSaved(e: Entry | null) {
  if (!e) items.value = items.value.filter((x) => x.id !== editing.value?.id)
  else {
    const i = items.value.findIndex((x) => x.id === e.id)
    if (i >= 0) items.value[i] = e
    else load()
  }
}
const restoring = ref('')
async function restore(e: Entry) {
  restoring.value = e.id
  try {
    await post(`/v2/entries/${e.id}/restore`, {}, e.version)
    items.value = items.value.filter((x) => x.id !== e.id)
  } catch (err) {
    error.value = err as ApiError
    if ((err as ApiError).stale) load() // 版本已变：换上最新的列表，再点一次即可
  } finally {
    restoring.value = ''
  }
}

const streamOptions = computed(() => book.streams.map((s) => ({ value: s.id, label: s.name })))
const thisMonth = today().slice(0, 7)
const months = computed(() => Array.from({ length: 24 }, (_, i) => shiftMonth(thisMonth, -i)))
const filtered = computed(() => !!(filters.value.stream || filters.value.state || filters.value.month || filters.value.q))
const canCreate = computed(() => book.streams.some((s) => !s.archived))
const title = (e: Entry) => e.title || e.job || t('work.untitled')
const sub = (e: Entry) => {
  const stream = filters.value.stream ? '' : streamName(e.stream_id)
  const job = e.title && e.job.toLowerCase() !== stream.toLowerCase() ? e.job : ''
  return [stream, job, e.detail].filter(Boolean).join(' · ')
}
</script>

<template>
  <AppHead :title="filters.deleted ? t('work.trash') : t('nav.work')">
    <button v-if="!filters.deleted" type="button" class="pill" :disabled="!canCreate" @click="open(null)">{{ t('work.new') }}</button>
  </AppHead>

  <div class="page">
    <div class="page-bar filters">
      <label class="popup" :class="{ active: filters.stream }">
        <span class="visually-hidden">{{ t('work.filter_stream') }}</span>
        <select :value="filters.stream" @change="setFilter('stream', ($event.target as HTMLSelectElement).value)">
          <option value="">{{ t('work.all_streams') }}</option>
          <option v-for="o in streamOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
        </select>
      </label>
      <label v-if="!filters.deleted" class="popup" :class="{ active: filters.state }">
        <span class="visually-hidden">{{ t('work.filter_state') }}</span>
        <select :value="filters.state" @change="setFilter('state', ($event.target as HTMLSelectElement).value)">
          <option v-for="s in states" :key="s" :value="s">{{ s ? t(`state.${s}`) : t('work.all_states') }}</option>
        </select>
      </label>
      <label class="popup" :class="{ active: filters.month }">
        <span class="visually-hidden">{{ t('work.filter_month') }}</span>
        <select :value="filters.month" @change="setFilter('month', ($event.target as HTMLSelectElement).value)">
          <option value="">{{ t('work.all_months') }}</option>
          <option v-if="filters.month && !months.includes(filters.month)" :value="filters.month">{{ monthName(filters.month, locale) }}</option>
          <option v-for="m in months" :key="m" :value="m">{{ monthName(m, locale) }}</option>
        </select>
      </label>
      <label class="search grow">
        <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="8.5" cy="8.5" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8" /><path d="m13 13 4 4" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" /></svg>
        <input v-model="search" type="search" :placeholder="t('work.search')" :aria-label="t('work.search')" />
      </label>
    </div>
    <div class="page-bar tools">
      <button v-if="book.sheets.length && !filters.deleted" type="button" class="link" @click="syncing = true">{{ t('work.sync') }}</button>
      <a v-if="!filters.deleted" class="link" href="/api/v2/entries.csv" download>{{ t('work.export') }}</a>
      <span class="grow" />
      <button type="button" class="link" @click="setFilter('trash', filters.deleted ? '' : '1')">
        {{ filters.deleted ? t('work.back_to_work') : t('work.trash') }}
      </button>
    </div>

    <div v-if="error" class="notice error section" role="alert">
      <span>{{ explain(error, t, locale) }}</span>
      <button type="button" class="btn" @click="load()">{{ t('common.retry') }}</button>
    </div>

    <div v-if="!loaded && loading" class="section list" aria-busy="true">
      <div v-for="n in 5" :key="n" class="row"><div class="row-main"><span class="skeleton" style="height: 1rem; width: 40%" /><span class="skeleton" style="height: .75rem; width: 65%; margin-top: .375rem" /></div></div>
    </div>

    <div v-else-if="loaded && items.length === 0" class="empty section">
      <template v-if="filters.deleted"><h3>{{ t('work.trash_empty') }}</h3></template>
      <template v-else-if="filtered">
        <h3>{{ t('work.no_match') }}</h3>
        <p>{{ t('work.no_match_body') }}</p>
        <button type="button" class="btn" @click="router.replace({ query: {} }); search = ''">{{ t('work.clear_filters') }}</button>
      </template>
      <template v-else>
        <h3>{{ t('work.empty_title') }}</h3>
        <p>{{ book.streams.length ? t('work.empty_body') : t('work.empty_no_stream') }}</p>
        <button v-if="canCreate" type="button" class="btn primary" @click="open(null)">{{ t('work.new') }}</button>
        <router-link v-else to="/settings" class="btn primary">{{ t('overview.welcome_action') }}</router-link>
      </template>
    </div>

    <section v-for="g in groups" :key="g.month" class="section">
      <div class="section-head"><h2 class="section-title">{{ monthName(g.month, locale) }}</h2></div>
      <div class="list">
        <component :is="filters.deleted ? 'div' : 'button'" v-for="(e, i) in g.items" :key="e.id" :type="filters.deleted ? undefined : 'button'" class="row" @click="!filters.deleted && open(e)">
          <div class="date" :class="{ same: i > 0 && g.items[i - 1].date === e.date }"><span class="num">{{ dayNum(e.date) }}</span><small>{{ weekday(e.date) }}</small></div>
          <div class="row-main">
            <div class="row-title">{{ title(e) }}</div>
            <div class="row-sub">{{ sub(e) }}</div>
            <div v-if="meta(e)" class="row-sub num meta-phone">{{ meta(e) }}</div>
            <div v-if="e.missing || Object.keys(e.changed).length || e.state !== 'unbilled'" class="flags">
              <span v-if="e.state === 'pending'" class="badge amber">{{ t('state.pending') }}</span>
              <span v-else-if="e.state !== 'unbilled'" class="badge" :class="{ green: e.state === 'paid', blue: e.state === 'drafted' }">
                {{ t(`state.${e.state}`) }}{{ e.invoice_number ? ` · ${e.invoice_number}` : '' }}
              </span>
              <span v-if="Object.keys(e.changed).length" class="badge blue">{{ t('work.edited') }}</span>
              <span v-if="e.missing" class="badge amber">{{ t('entry.missing') }}</span>
            </div>
          </div>
          <div class="row-end">
            <span class="money" :class="{ est: e.pay_basis === 'estimate' }">
              {{ e.pay === null ? '—' : money(e.pay, locale) }}<abbr v-if="e.pay_basis === 'estimate'" class="est-mark" :title="t('work.estimate')">{{ t('work.estimate_short') }}</abbr>
            </span>
            <span v-if="meta(e)" class="row-sub num meta-wide">{{ meta(e) }}</span>
          </div>
          <button v-if="filters.deleted" type="button" class="btn" :disabled="restoring === e.id" @click.stop="restore(e)">{{ t('work.restore') }}</button>
        </component>
      </div>
    </section>

    <div v-if="next" class="more">
      <button type="button" class="btn" :disabled="loading" @click="load(true)">{{ loading ? t('common.loading') : t('work.more') }}</button>
    </div>
  </div>

  <EntryDialog v-model="dialog" :entry="editing" :stream-id="filters.stream || undefined" @saved="onSaved" @stale="load()" />
  <SyncDialog v-model="syncing" @done="load()" />
</template>

<style scoped>
.filters { gap: .5rem; }
.filters .search { min-width: 12rem; }
.tools { min-height: 2.25rem; margin-top: .25rem; gap: 1.25rem; font-size: max(11px, .875rem); }
.date { flex: none; width: 2.25rem; display: flex; flex-direction: column; align-items: center; line-height: 1.1; align-self: flex-start; padding-top: .125rem; }
.date .num { font-size: 1.25rem; font-weight: 600; }
/* 同一天的第二条起不再重复日期（读屏仍然读得到） */
.date.same { opacity: 0; }
.date small { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); }
.flags { display: flex; flex-wrap: wrap; gap: .25rem; margin-top: .375rem; }
.money.est { color: var(--jus-color-global-neutrals-text-secondary); }
.est-mark { margin-left: .25rem; font-size: .6875rem; font-weight: 600; text-decoration: none; color: var(--jus-color-global-text-blue); vertical-align: super; }
.meta-phone { display: none; }
.more { display: flex; justify-content: center; margin-top: 1.5rem; }
.empty .btn { text-decoration: none; }
@media (max-width: 767px) {
  .filters .search { flex-basis: 100%; order: -1; }
  .filters .popup { flex: 1 1 auto; min-width: 0; }
  .filters .popup select { width: 100%; max-width: 100%; }
  /* 手机：右侧只留金额，时长、人数、报销换到左边第三行，标题不被挤掉 */
  .meta-wide { display: none; }
  .meta-phone { display: block; }
}
</style>
