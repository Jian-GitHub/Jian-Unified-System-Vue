<script setup lang="ts">
// 同步：先预览（读表格、与账本比较，不写入），看清新增、变更（逐字段前后值）、消失与读不懂的行，再应用。
// 应用时带回预览的哈希；表格或账本在中间变了，后端拒绝，这里自动重新预览一次请所有者再看。
// 每一项都能取消勾选（不照表格改）：新增的进回收站、以后不再提；变更保留现在的值；消失的改为手工记录。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import { ApiError, book, explain, loadBook, patch, post, streamName, type Mapping, type Plan, type Sheet } from '@/api'
import { day, hours, localDay, money, today } from '@/format'

const props = defineProps<{ modelValue: boolean; sheetId?: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; done: [] }>()
const { t, locale } = useI18n()

interface Item {
  sheet: Sheet
  plan: Plan | null
  error: string
  state: 'loading' | 'ready' | 'applying' | 'applied' | 'failed'
  result: string
  open: boolean
  /** 取消勾选的项：a:<行键>、u:<条目 id>、g:<条目 id> */
  skip: Record<string, boolean>
}
const items = ref<Item[]>([])
const targets = computed(() => book.sheets.filter((s) => !props.sheetId || s.id === props.sheetId))

function describe(e: unknown) {
  if (e instanceof ApiError && e.status === 409 && /connect/i.test(e.message)) return t('sheet.connect_first')
  return explain(e, t, locale.value)
}
async function preview(it: Item) {
  it.state = 'loading'
  it.error = ''
  try {
    it.plan = await post<Plan>(`/v2/sheets/${it.sheet.id}/preview?today=${today()}`)
    it.state = 'ready'
  } catch (e) {
    it.error = describe(e)
    it.state = 'failed'
  }
}
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    items.value = targets.value.map((sheet) => reactive<Item>({ sheet, plan: null, error: '', state: 'loading', result: '', open: false, skip: {} }))
    items.value.forEach(preview)
  },
  { immediate: true },
)

const changes = (p: Plan | null) => (p ? p.added.length + p.updated.length + p.gone.length : 0)
const pending = computed(() => items.value.filter((i) => i.state === 'ready' && changes(i.plan) > 0))
// 只算当前计划里还在的项（重新预览后，旧的取消可能已不对应任何一项）
function skipped(it: Item) {
  const p = it.plan
  if (!p) return []
  const keys = [...p.added.map((a) => 'a:' + a.key), ...p.updated.map((u) => 'u:' + u.id), ...p.gone.map((g) => 'g:' + g.id)]
  return keys.filter((k) => it.skip[k])
}
function toggle(it: Item, k: string) {
  it.skip[k] = !it.skip[k]
}
function toggleAll(it: Item) {
  const p = it.plan!
  const keys = [...p.added.map((a) => 'a:' + a.key), ...p.updated.map((u) => 'u:' + u.id), ...p.gone.map((g) => 'g:' + g.id)]
  const none = skipped(it).length === 0
  for (const k of keys) it.skip[k] = none
}
const busy = computed(() => items.value.some((i) => i.state === 'loading' || i.state === 'applying'))

async function apply() {
  for (const it of pending.value) {
    it.state = 'applying'
    try {
      const r = await post<{ added: number; updated: number; gone: number; skipped: number }>(`/v2/sheets/${it.sheet.id}/apply?today=${today()}`, {
        hash: it.plan!.hash,
        skip: skipped(it),
      })
      it.result = t('sync.applied', { added: r.added, updated: r.updated, gone: r.gone }) + (r.skipped ? t('sync.applied_skipped', { n: r.skipped }) : '')
      it.state = 'applied'
    } catch (e) {
      if (e instanceof ApiError && e.status === 409) {
        // 409 也可能是“先连接 Google”：只有重新预览成功了，才说是表格刚变过
        await preview(it)
        if ((it.state as Item['state']) === 'ready') it.error = t('sync.changed_meanwhile')
      } else {
        it.error = describe(e)
        it.state = 'failed'
      }
    }
  }
  await loadBook().catch(() => {})
  emit('done')
}

function show(field: string, v: string) {
  if (v === '') return '—'
  if (field === 'pay' || field === 'expense') return money(v, locale.value)
  if (field === 'minutes') return hours(Number(v), locale.value)
  if (field === 'date') return day(v, locale.value, { year: true })
  return v
}
// 建议的金额列：工资、报销（核对后），以及没核对时用的估计列；用列字母说给人听
const letter = (i: number): string => (i >= 26 ? letter(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const colsOf = (m: Mapping, k: string, fb = false) => ((fb ? m.fallback : m.columns)?.[k] ?? []).map(letter).join('+') || '—'
async function adopt(it: Item) {
  const m = it.plan?.advice
  if (!m) return
  it.state = 'applying'
  it.error = ''
  try {
    const s = it.sheet
    const saved = await patch<Sheet>(`/v2/sheets/${s.id}`, { stream_id: s.stream_id, spreadsheet: s.spreadsheet, tab: s.tab, mapping: m }, s.version)
    book.sheets = book.sheets.map((x) => (x.id === saved.id ? saved : x))
    it.sheet = saved
    it.skip = {}
    await preview(it)
  } catch (e) {
    it.error = describe(e)
    it.state = 'ready'
  }
}
const synced = (s: Sheet) => (s.synced_at ? t('sync.last', { when: day(localDay(s.synced_at), locale.value, { year: true }) }) : t('sync.never'))
</script>

<template>
  <HDialog :model-value="modelValue" :title="t('sync.title')" :subtitle="t('sync.subtitle')" wide @update:model-value="emit('update:modelValue', $event)">
    <div class="h-scroll sync-list">
      <p v-if="items.length === 0" class="h-hint">{{ t('sync.no_sheets') }}</p>
      <article v-for="it in items" :key="it.sheet.id" class="sheet">
        <header class="sheet-head">
          <div class="sheet-name">
            <strong>{{ streamName(it.sheet.stream_id) }}</strong>
            <span class="h-hint">{{ it.sheet.tab || t('sync.first_tab') }} · {{ synced(it.sheet) }}</span>
          </div>
          <span v-if="it.state === 'loading'" class="badge">{{ t('sync.reading') }}</span>
          <span v-else-if="it.state === 'applying'" class="badge blue">{{ t('sync.applying') }}</span>
          <span v-else-if="it.state === 'applied'" class="badge green">{{ t('sync.done') }}</span>
          <span v-else-if="it.state === 'failed'" class="badge red">{{ t('common.failed') }}</span>
          <span v-else-if="changes(it.plan) === 0 && !it.plan?.advice" class="badge green">{{ t('sync.up_to_date') }}</span>
        </header>
        <p v-if="it.error" class="h-error" role="alert">
          {{ it.error }} <button v-if="it.state === 'failed'" type="button" class="link" @click="preview(it)">{{ t('common.retry') }}</button>
        </p>
        <p v-if="it.state === 'applied'" class="h-hint">{{ it.result }}</p>
        <template v-if="it.plan && it.state === 'ready'">
          <div v-if="it.plan.advice" class="notice info advice" role="status">
            <span>
              <strong>{{ t('sync.advice_title') }}</strong>
              {{ t('sync.advice_body', { pay: colsOf(it.plan.advice, 'pay'), expense: colsOf(it.plan.advice, 'expense'), estimate: colsOf(it.plan.advice, 'expense', true), was_pay: colsOf(it.sheet.mapping, 'pay'), was_expense: colsOf(it.sheet.mapping, 'expense') }) }}
            </span>
            <button type="button" class="btn primary" @click="adopt(it)">{{ t('sync.advice_action') }}</button>
          </div>
          <p class="counts">
            <span>{{ t('sync.added', { n: it.plan.added.length }) }}</span>
            <span>{{ t('sync.updated', { n: it.plan.updated.length }) }}</span>
            <span>{{ t('sync.gone', { n: it.plan.gone.length }) }}</span>
            <span class="muted">{{ t('sync.unchanged', { n: it.plan.unchanged }) }}</span>
            <span v-if="skipped(it).length" class="muted">{{ t('sync.skipped', { n: skipped(it).length }) }}</span>
            <span v-if="it.plan.problems.length" class="warn">{{ t('sync.problems', { n: it.plan.problems.length }, it.plan.problems.length) }}</span>
          </p>
          <button v-if="changes(it.plan) + it.plan.problems.length > 0" type="button" class="link" :aria-expanded="it.open" @click="it.open = !it.open">
            {{ it.open ? t('sync.hide') : t('sync.show') }}
          </button>
          <div v-if="it.open" class="detail">
            <div v-if="changes(it.plan) > 0" class="detail-head">
              <span class="h-hint">{{ t('sync.uncheck_hint') }}</span>
              <button type="button" class="link" @click="toggleAll(it)">{{ skipped(it).length ? t('sync.check_all') : t('sync.uncheck_all') }}</button>
            </div>
            <label v-for="a in it.plan.added" :key="'a' + a.key" class="line pick" :class="{ off: it.skip['a:' + a.key] }">
              <input type="checkbox" :checked="!it.skip['a:' + a.key]" @change="toggle(it, 'a:' + a.key)" />
              <span class="badge green">{{ t('sync.new') }}</span>
              <span class="what">
                {{ day(a.facts.date, locale) }}<span v-if="a.date_guessed" class="muted">{{ t('sync.guessed') }}</span> · {{ a.facts.title || a.facts.job }}
                <span v-if="it.skip['a:' + a.key]" class="diff">{{ t('sync.skip_added') }}</span>
              </span>
              <span class="meta">{{ [hours(a.facts.minutes, locale), a.facts.pay ? money(a.facts.pay, locale) : '', a.facts.expense ? '+' + money(a.facts.expense, locale) : ''].filter(Boolean).join(' · ') }}</span>
            </label>
            <label v-for="u in it.plan.updated" :key="'u' + u.id" class="line pick" :class="{ off: it.skip['u:' + u.id] }">
              <input type="checkbox" :checked="!it.skip['u:' + u.id]" @change="toggle(it, 'u:' + u.id)" />
              <span class="badge blue">{{ u.returned ? t('sync.returned') : t('sync.changed') }}</span>
              <span class="what">
                {{ day(u.date, locale) }} · {{ u.title }}
                <span v-for="d in u.diffs" :key="d.field" class="diff">
                  {{ t(`entry.f.${d.field}`) }}: <s>{{ show(d.field, d.before) }}</s> → {{ show(d.field, d.after) }}
                </span>
                <span v-if="it.skip['u:' + u.id]" class="diff">{{ u.diffs.length ? t('sync.skip_updated') : t('sync.skip_returned') }}</span>
              </span>
            </label>
            <label v-for="g in it.plan.gone" :key="'g' + g.id" class="line pick" :class="{ off: it.skip['g:' + g.id] }">
              <input type="checkbox" :checked="!it.skip['g:' + g.id]" @change="toggle(it, 'g:' + g.id)" />
              <span class="badge amber">{{ t('sync.missing') }}</span>
              <span class="what">
                {{ day(g.date, locale) }} · {{ g.title }}
                <span v-if="it.skip['g:' + g.id]" class="diff">{{ t('sync.skip_gone') }}</span>
              </span>
            </label>
            <div v-for="p in it.plan.problems" :key="'p' + p.row" class="line problem">
              <span class="badge red">{{ t('sync.row', { n: p.row }) }}</span>
              <span class="what">{{ p.label }} — {{ p.message }}</span>
            </div>
          </div>
        </template>
      </article>
    </div>
    <p v-if="pending.length" class="h-hint gone-note">{{ t('sync.note') }}</p>
    <template #footer>
      <!-- 没有可应用的（全部最新或已同步）时只留一个“完成”，不摆一个灰掉的“应用” -->
      <button type="button" class="btn" :class="{ primary: !pending.length && !busy }" @click="emit('update:modelValue', false)">
        {{ pending.length || busy ? t('common.close') : t('common.done') }}
      </button>
      <button v-if="pending.length || busy" type="button" class="btn primary" :disabled="busy" @click="apply">
        {{ t('sync.apply', { n: pending.length }, pending.length) }}
      </button>
    </template>
  </HDialog>
</template>

<style scoped>
.advice { margin-top: .75rem; font-size: max(11px, .8125rem); line-height: 1.5; }
.advice strong { display: block; font-weight: 600; margin-bottom: .125rem; }
.sync-list { max-height: min(26rem, 55dvh); display: flex; flex-direction: column; gap: 1.25rem; }
.sheet + .sheet { border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); padding-top: 1.25rem; }
.sheet-head { display: flex; align-items: flex-start; justify-content: space-between; gap: .75rem; }
.sheet-name { display: flex; flex-direction: column; gap: .125rem; min-width: 0; }
.sheet-name strong { font-weight: 600; }
.counts { display: flex; flex-wrap: wrap; gap: .25rem 1rem; margin: .625rem 0 .375rem; font-size: max(11px, .875rem); font-variant-numeric: tabular-nums; }
.counts .warn { color: var(--jus-color-global-functional-error-text); }
.detail { margin-top: .625rem; display: flex; flex-direction: column; gap: .5rem; font-size: max(11px, .8125rem); }
.line { display: flex; align-items: flex-start; gap: .625rem; }
.line .badge { flex: none; margin-top: .0625rem; }
.what { flex: 1; min-width: 0; overflow-wrap: anywhere; line-height: 1.45; }
.diff { display: block; color: var(--jus-color-global-neutrals-text-secondary); }
.diff s { opacity: .7; }
.meta { flex: none; color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; }
.gone-note { margin-top: 1rem; }
.detail-head { display: flex; align-items: baseline; justify-content: space-between; gap: 1rem; flex-wrap: wrap; }
/* 整行可点；勾选框与 HDialog 的 .check 同一套样子 */
.pick { cursor: pointer; }
.pick input { width: 1rem; height: 1rem; margin: .125rem 0 0; flex: none; accent-color: var(--jus-color-global-icon-blue); }
.pick.off .badge, .pick.off .meta, .pick.off .what > :not(.diff:last-child) { opacity: .5; }
.pick.off .what { color: var(--jus-color-global-neutrals-text-secondary); }
.problem { padding-left: 1.625rem; }
/* 手机上金额排到标题下面，不挤标题 */
@media (max-width: 767px) {
  .pick { display: grid; grid-template-columns: auto auto minmax(0, 1fr); column-gap: .625rem; row-gap: .125rem; }
  .pick .meta { grid-column: 3; white-space: normal; }
}
</style>
