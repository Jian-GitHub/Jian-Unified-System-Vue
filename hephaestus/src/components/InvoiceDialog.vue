<script setup lang="ts">
// 一张发票的全部操作。没有 id 时先选付款方与服务期间，生成草稿（后端占住期间内可开票的条目），然后就是这张草稿。
// 草稿：换抬头、改期间（新期间里可开票的条目一并加进来）、改行文字、加减其它行、拿下条目、预览 PDF、开出（或补录）、删除。
// 已开出：PDF、记收款、作废（可接替为新草稿）。已收款：PDF、撤销收款。作废：PDF（带 VOID）、看接替它的草稿。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { ApiError, book, clientName, del, explain as describe, get, patch, post, streamName, type Entry, type InvoiceDetail, type Line } from '@/api'
import { centsToInput, day, inputToCents, money, monthRange, shiftMonth, today } from '@/format'

const props = defineProps<{ modelValue: boolean; invoiceId?: string | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; changed: []; open: [string] }>()
const { t, locale } = useI18n()

const inv = ref<InvoiceDetail | null>(null)
const loading = ref(false)
const busy = ref(false)
const failure = ref('')
const panel = ref<'' | 'issue' | 'pay' | 'void' | 'discard'>('')

// ── 新草稿
const clients = computed(() => book.clients.filter((c) => !c.archived).map((c) => ({ value: c.id, label: c.name })))
const fresh = reactive({ client_id: '', from: '', to: '', earlier: false })
function resetNew() {
  const billable = book.streams.find((s) => s.billable && s.client_id && !s.archived)
  const [from, to] = monthRange(shiftMonth(today().slice(0, 7), -1))
  Object.assign(fresh, { client_id: billable?.client_id ?? clients.value[0]?.value ?? '', from, to, earlier: false })
}

const explain = (e: unknown) => describe(e, t, locale.value)
async function run(fn: () => Promise<void>) {
  if (busy.value) return // 回车与按钮可能连按：同一时间只跑一个动作
  busy.value = true
  failure.value = ''
  try {
    await fn()
  } catch (e) {
    failure.value = explain(e)
    // 版本过期：重新取回发票，让下一个动作用新版本，而不是一直撞同一堵墙
    if (e instanceof ApiError && e.stale && inv.value) {
      const msg = failure.value
      await load(inv.value.id)
      failure.value = msg
    }
  } finally {
    busy.value = false
  }
}

async function load(id: string) {
  loading.value = true
  failure.value = ''
  try {
    inv.value = await get<InvoiceDetail>(`/v2/invoices/${id}`)
    syncForms()
  } catch (e) {
    failure.value = explain(e)
  } finally {
    loading.value = false
  }
}
watch(
  () => [props.modelValue, props.invoiceId],
  () => {
    if (!props.modelValue) return
    panel.value = ''
    inv.value = null
    failure.value = ''
    if (props.invoiceId) load(props.invoiceId)
    else resetNew()
  },
  { immediate: true },
)

const create = () =>
  run(async () => {
    inv.value = await post<InvoiceDetail>('/v2/invoices', { client_id: fresh.client_id, period_from: fresh.from, period_to: fresh.to, include_earlier: fresh.earlier })
    syncForms()
    emit('changed')
    emit('open', inv.value.id)
  })

// ── 草稿的编辑
const head = reactive({ client_id: '', from: '', to: '' })
const lines = ref<{ kind: Line['kind']; stream: string | null; label: string; amount: string }[]>([])
function syncForms() {
  const i = inv.value
  if (!i) return
  Object.assign(head, { client_id: i.client_id, from: i.period_from, to: i.period_to })
  lines.value = i.lines.map((l) => ({ ...l, amount: l.kind === 'other' ? money(l.amount, locale.value) : '' }))
}
const draft = computed(() => inv.value?.status === 'draft')
// 只有草稿里有“其它行”时，行表才需要一列删除按钮
const removable = computed(() => draft.value && lines.value.some((l) => l.kind === 'other'))
const headDirty = computed(() => !!inv.value && (head.client_id !== inv.value.client_id || head.from !== inv.value.period_from || head.to !== inv.value.period_to))
const linesDirty = computed(() => {
  const i = inv.value
  if (!i) return false
  const now = lines.value.map((l) => `${l.kind}|${l.stream}|${l.label}|${l.kind === 'other' ? inputToCents(l.amount) : ''}`)
  const was = i.lines.map((l) => `${l.kind}|${l.stream}|${l.label}|${l.kind === 'other' ? l.amount : ''}`)
  return now.join('\n') !== was.join('\n')
})

/** 某付款方名下可开票、未上发票的条目（日期在 [from, to]）。 */
async function openEntries(clientId: string, from: string, to: string) {
  const ids: string[] = []
  for (const s of book.streams.filter((x) => x.client_id === clientId && x.billable)) {
    let cursor: string | null = null
    do {
      const page: { items: Entry[]; next_cursor: string | null } = await get('/v2/entries', { stream: s.id, state: 'unbilled', from, to, cursor, limit: 500 })
      ids.push(...page.items.map((e) => e.id))
      cursor = page.next_cursor
    } while (cursor)
  }
  return ids
}

const saveHead = () =>
  run(async () => {
    const i = inv.value!
    if (head.to < head.from) throw new ApiError(422, 'INVALID', t('invoice.err.period'))
    const add = await openEntries(head.client_id, head.from, head.to)
    inv.value = await patch<InvoiceDetail>(`/v2/invoices/${i.id}`, { client_id: head.client_id, period_from: head.from, period_to: head.to, add }, i.version)
    syncForms()
    emit('changed')
  })

const saveLines = () =>
  run(async () => {
    const i = inv.value!
    const body = lines.value.map((l) => {
      const amount = l.kind === 'other' ? inputToCents(l.amount) : i.lines.find((x) => x.kind === l.kind && x.stream === l.stream)?.amount
      if (amount === undefined || amount === null) throw new ApiError(422, 'INVALID', t('invoice.err.amount'))
      return { kind: l.kind, stream: l.stream, label: l.label.trim(), amount }
    })
    inv.value = await patch<InvoiceDetail>(`/v2/invoices/${i.id}`, { lines: body }, i.version)
    syncForms()
    emit('changed')
  })
// 行文字可能很长（发票上本来就会折行）：编辑框随内容长高，不横向截断
const grow = (e: { target: EventTarget | null }) => {
  const el = e.target as HTMLTextAreaElement
  el.style.height = 'auto'
  el.style.height = `${el.scrollHeight}px`
}
const linesTable = ref<HTMLElement | null>(null)
watch(lines, () => {
  // 对话框打开的动画期间量不到高度：等它落定再量一次
  for (const delay of [0, 320]) setTimeout(() => linesTable.value?.querySelectorAll('textarea').forEach((el) => grow({ target: el })), delay)
}, { flush: 'post' })
/** 离开金额框时排成与其它行一致的货币格式；看不懂的输入原样留着，保存时再报错。 */
const tidy = (l: { amount: string }) => {
  const c = inputToCents(l.amount)
  if (c) l.amount = money(c, locale.value)
}
const addLine = () => lines.value.push({ kind: 'other', stream: null, label: '', amount: '' })

const addEarlier = () =>
  run(async () => {
    const i = inv.value!
    const before = new Date(i.period_from + 'T00:00:00')
    before.setDate(before.getDate() - 1)
    const to = `${before.getFullYear()}-${String(before.getMonth() + 1).padStart(2, '0')}-${String(before.getDate()).padStart(2, '0')}`
    const add = await openEntries(i.client_id, '', to)
    inv.value = await patch<InvoiceDetail>(`/v2/invoices/${i.id}`, { add }, i.version)
    syncForms()
    emit('changed')
  })
const removeEntry = (e: Entry) =>
  run(async () => {
    const i = inv.value!
    inv.value = await patch<InvoiceDetail>(`/v2/invoices/${i.id}`, { remove: [e.id] }, i.version)
    syncForms()
    emit('changed')
  })

// ── 开出、收款、作废、删除
const issue = reactive({ imported: false, number: '', date: '' })
const pay = reactive({ unknown: false, date: '', amount: '' })
const voiding = reactive({ reason: '', replace: true })
function openPanel(p: typeof panel.value) {
  failure.value = ''
  panel.value = p
  if (p === 'issue') Object.assign(issue, { imported: false, number: '', date: today() })
  if (p === 'pay') Object.assign(pay, { unknown: false, date: today(), amount: centsToInput(inv.value!.expected ?? inv.value!.total) })
  if (p === 'void') Object.assign(voiding, { reason: '', replace: true })
}
const doIssue = () =>
  run(async () => {
    const i = inv.value!
    inv.value = await post<InvoiceDetail>(`/v2/invoices/${i.id}/issue`, issue.imported ? { imported: true, number: issue.number.trim(), issue_date: issue.date } : { issue_date: today() }, i.version)
    syncForms()
    panel.value = ''
    emit('changed')
  })
const doPay = (paid: boolean) =>
  run(async () => {
    const i = inv.value!
    const amount = paid ? inputToCents(pay.amount) : null
    if (amount === undefined) throw new ApiError(422, 'INVALID', t('invoice.err.amount'))
    const body = paid ? { paid: true, paid_on: pay.unknown ? '' : pay.date, amount: amount === (i.expected ?? i.total) ? null : amount } : { paid: false }
    inv.value = await post<InvoiceDetail>(`/v2/invoices/${i.id}/payment`, body, i.version)
    syncForms()
    panel.value = ''
    emit('changed')
  })
const doVoid = () =>
  run(async () => {
    const i = inv.value!
    const r = await post<InvoiceDetail>(`/v2/invoices/${i.id}/void`, { reason: voiding.reason.trim(), replace: voiding.replace }, i.version)
    emit('changed')
    panel.value = ''
    if (r.replacement_id) emit('open', r.replacement_id)
    else {
      inv.value = r
      syncForms()
    }
  })
const doDiscard = () =>
  run(async () => {
    const i = inv.value!
    await del(`/v2/invoices/${i.id}`, i.version)
    emit('changed')
    emit('update:modelValue', false)
  })

const pdfUrl = computed(() => (inv.value ? `/api/v2/invoices/${inv.value.id}/pdf?today=${today()}` : ''))
const title = computed(() => {
  const i = inv.value
  if (!i) return props.invoiceId ? t('invoice.title') : t('invoice.new')
  return i.number ? t('invoice.number', { n: i.number }) : t('invoice.draft')
})
const subtitle = computed(() => {
  const i = inv.value
  if (!i) return props.invoiceId ? '' : t('invoice.new_hint')
  return `${clientName(i.client_id)} · ${day(i.period_from, locale.value)} – ${day(i.period_to, locale.value, { year: true })}`
})
// 付款方代扣服务部分的税：发票照合计开，应到账 = 合计 − 代扣；实收与应到账不同才标差额
const withheld = computed(() => {
  const i = inv.value
  return i && i.status !== 'void' && i.withholding && i.withholding !== '0' ? i.withholding : null
})
const pct = computed(() => new Intl.NumberFormat(locale.value, { maximumFractionDigits: 2 }).format((book.profile?.tax_bps ?? 0) / 100))
const expected = computed(() => inv.value?.expected ?? inv.value?.total ?? '0')
const diff = computed(() => {
  const i = inv.value
  if (!i || i.status !== 'paid' || i.paid === null) return null
  const d = Number(i.paid) - Number(expected.value)
  return d === 0 ? null : String(d)
})
const overdue = computed(() => inv.value?.status === 'issued' && !!inv.value.due_date && inv.value.due_date < today())
</script>

<template>
  <HDialog :model-value="modelValue" :title="title" :subtitle="subtitle" :wide="!!inv" @update:model-value="emit('update:modelValue', $event)">
    <!-- 新草稿 -->
    <form v-if="!invoiceId && !inv" class="h-grid" @submit.prevent="create">
      <Field v-model="fresh.client_id" class="span" type="select" :label="t('invoice.f.client')" :options="clients"
             :hint="clients.length ? undefined : t('invoice.no_clients')" />
      <Field v-model="fresh.from" type="date" :label="t('invoice.f.from')" />
      <Field v-model="fresh.to" type="date" :label="t('invoice.f.to')" />
      <label class="check span"><input v-model="fresh.earlier" type="checkbox" /> <span>{{ t('invoice.include_earlier') }}</span></label>
      <button type="submit" hidden />
    </form>

    <div v-else-if="loading && !inv" class="h-hint" aria-busy="true">{{ t('common.loading') }}</div>

    <template v-else-if="inv">
      <div class="status">
        <span v-if="!draft" class="badge" :class="{ blue: inv.status === 'issued' && !overdue, green: inv.status === 'paid', red: overdue }">
          {{ overdue ? t('invoice.overdue') : t(`invoice.s.${inv.status}`) }}
        </span>
        <span v-if="inv.imported" class="badge">{{ t('invoice.imported') }}</span>
        <span v-if="inv.issue_date" class="h-hint">{{ t('invoice.issued_on', { d: day(inv.issue_date, locale, { year: true }) }) }}</span>
        <span v-if="inv.due_date && inv.status === 'issued'" class="h-hint">· {{ t('invoice.due_on', { d: day(inv.due_date, locale, { year: true }) }) }}</span>
        <span v-if="inv.status === 'paid'" class="h-hint">{{ inv.paid_on ? t('invoice.paid_on', { d: day(inv.paid_on, locale, { year: true }) }) : t('invoice.paid_unknown') }}</span>
      </div>

      <p v-if="inv.out_of_sync" class="notice info">
        <span>{{ t('invoice.out_of_sync') }}</span>
      </p>
      <p v-if="inv.status === 'void'" class="notice">
        <span>{{ t('invoice.void_reason', { r: inv.void_reason }) }}</span>
      </p>

      <!-- 抬头与期间（草稿可改） -->
      <div v-if="draft" class="h-grid head-grid">
        <Field v-model="head.client_id" class="span-2" type="select" :label="t('invoice.f.client')" :options="clients" />
        <Field v-model="head.from" type="date" :label="t('invoice.f.from')" />
        <Field v-model="head.to" type="date" :label="t('invoice.f.to')" />
      </div>
      <div v-if="draft && headDirty" class="inline-actions">
        <span class="h-hint">{{ t('invoice.head_hint') }}</span>
        <button type="button" class="btn" @click="syncForms">{{ t('common.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="busy" @click="saveHead">{{ t('common.save') }}</button>
      </div>

      <!-- 行项目 -->
      <h3 class="h-group-title">{{ t('invoice.lines') }}</h3>
      <table ref="linesTable" class="h-table lines">
        <tbody>
          <tr v-for="(l, i) in lines" :key="i" :class="l.kind">
            <td>
              <textarea v-if="draft" v-model="l.label" class="cell" rows="1" :aria-label="t('invoice.f.label')" maxlength="200" :placeholder="t('invoice.f.label')"
                        @input="grow" />
              <span v-else>{{ l.label }}</span>
              <span v-if="l.stream" class="line-stream">{{ streamName(l.stream) }}</span>
            </td>
            <td class="r amount">
              <input v-if="draft && l.kind === 'other'" v-model="l.amount" class="cell num r" inputmode="decimal" :aria-label="t('invoice.f.amount')" placeholder="0.00"
                     @blur="tidy(l)" />
              <span v-else class="money">{{ money(inv.lines[i]?.amount ?? '0', locale) }}</span>
            </td>
            <td v-if="removable" class="r x">
              <button v-if="l.kind === 'other'" type="button" class="icon-btn" :aria-label="t('invoice.remove_line')" @click="lines.splice(i, 1)">
                <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="currentColor" /><path d="M6 10h8" stroke="#fff" stroke-width="1.8" stroke-linecap="round" /></svg>
              </button>
            </td>
          </tr>
          <tr v-if="lines.length === 0"><td :colspan="removable ? 3 : 2" class="muted">{{ t('invoice.no_lines') }}</td></tr>
          <tr class="total">
            <td>{{ t('invoice.total') }}</td>
            <td class="r"><span class="money">{{ money(inv.total, locale) }}</span></td>
            <td v-if="removable" />
          </tr>
          <template v-if="withheld">
            <tr class="sub">
              <td>{{ t('invoice.withheld', { pct: pct }) }}</td>
              <td class="r"><span class="money">−{{ money(withheld, locale) }}</span></td>
              <td v-if="removable" />
            </tr>
            <tr class="sub">
              <td>{{ t('invoice.expected') }}</td>
              <td class="r"><span class="money">{{ money(expected, locale) }}</span></td>
              <td v-if="removable" />
            </tr>
          </template>
          <tr v-if="inv.status === 'paid' && (diff || withheld)" class="sub">
            <td>{{ t('invoice.received') }}</td>
            <td class="r"><span class="money">{{ money(inv.paid, locale) }}</span> <span v-if="diff" class="badge amber">{{ money(diff, locale, { sign: true }) }}</span></td>
            <td v-if="removable" />
          </tr>
        </tbody>
      </table>
      <div v-if="draft" class="inline-actions">
        <button type="button" class="link" @click="addLine">{{ t('invoice.add_line') }}</button>
        <span class="grow" />
        <template v-if="linesDirty">
          <button type="button" class="btn" @click="syncForms">{{ t('common.cancel') }}</button>
          <button type="button" class="btn primary" :disabled="busy" @click="saveLines">{{ t('common.save') }}</button>
        </template>
      </div>

      <!-- 条目 -->
      <h3 class="h-group-title">{{ t('invoice.entries', { n: inv.entries.length }) }}</h3>
      <p v-if="draft && (inv.pending || inv.earlier)" class="hints">
        <router-link v-if="inv.pending" class="link" :to="{ path: '/work', query: { state: 'pending' } }" @click="emit('update:modelValue', false)">
          {{ t('invoice.pending', { n: inv.pending }) }}
        </router-link>
        <button v-if="inv.earlier" type="button" class="link" :disabled="busy" @click="addEarlier">{{ t('invoice.earlier', { n: inv.earlier }) }}</button>
      </p>
      <div class="h-scroll entries">
        <table class="h-table">
          <tbody>
            <tr v-for="e in inv.entries" :key="e.id">
              <td class="date num">{{ day(e.date, locale) }}</td>
              <td class="what">{{ e.title || e.job }}<span class="muted"> · {{ streamName(e.stream_id) }}</span></td>
              <td class="r"><span class="money">{{ money(e.pay, locale) }}</span><span v-if="e.expense && e.expense !== '0'" class="muted num"> +{{ money(e.expense, locale) }}</span></td>
              <td v-if="draft" class="r x">
                <button type="button" class="icon-btn" :aria-label="t('invoice.remove_entry')" :disabled="busy" @click="removeEntry(e)">
                  <svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="8" fill="currentColor" /><path d="M6 10h8" stroke="#fff" stroke-width="1.8" stroke-linecap="round" /></svg>
                </button>
              </td>
            </tr>
            <tr v-if="inv.entries.length === 0"><td class="muted">{{ t('invoice.no_entries') }}</td></tr>
          </tbody>
        </table>
      </div>

      <!-- 开出 / 收款 / 作废 / 删除：在原地展开，不再叠一层对话框 -->
      <section v-if="panel" class="panel">
        <template v-if="panel === 'issue'">
          <p class="h-hint">{{ t('invoice.issue_hint') }}</p>
          <label class="check"><input v-model="issue.imported" type="checkbox" /> <span>{{ t('invoice.import_toggle') }}</span></label>
          <div v-if="issue.imported" class="h-grid">
            <Field v-model="issue.number" :label="t('invoice.f.number')" :maxlength="40" />
            <Field v-model="issue.date" type="date" :label="t('invoice.f.issue_date')" />
          </div>
        </template>
        <template v-else-if="panel === 'pay'">
          <div class="h-grid">
            <Field v-model="pay.date" type="date" :label="t('invoice.f.paid_on')" :disabled="pay.unknown" />
            <Field v-model="pay.amount" type="money" :label="t('invoice.f.paid_amount')" :hint="t('invoice.paid_hint')" />
          </div>
          <label class="check"><input v-model="pay.unknown" type="checkbox" /> <span>{{ t('invoice.paid_date_unknown') }}</span></label>
        </template>
        <template v-else-if="panel === 'void'">
          <Field v-model="voiding.reason" :label="t('invoice.f.void_reason')" :maxlength="500" />
          <label class="check"><input v-model="voiding.replace" type="checkbox" /> <span>{{ t('invoice.void_replace') }}</span></label>
        </template>
        <p v-else-if="panel === 'discard'" class="h-hint">{{ t('invoice.discard_hint') }}</p>
      </section>
    </template>

    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>

    <template #footer>
      <template v-if="!invoiceId && !inv">
        <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="busy || !fresh.client_id || !fresh.from || !fresh.to" @click="create">{{ t('invoice.create') }}</button>
      </template>
      <template v-else-if="inv && panel">
        <span class="spacer" />
        <button type="button" class="btn" @click="panel = ''">{{ t('common.cancel') }}</button>
        <button v-if="panel === 'issue'" type="button" class="btn primary" :disabled="busy || headDirty || linesDirty || (issue.imported && (!issue.number.trim() || !issue.date))" @click="doIssue">
          {{ issue.imported ? t('invoice.record') : t('invoice.issue') }}
        </button>
        <button v-if="panel === 'pay'" type="button" class="btn primary" :disabled="busy" @click="doPay(true)">{{ t('invoice.mark_paid') }}</button>
        <button v-if="panel === 'void'" type="button" class="btn danger primary" :disabled="busy || !voiding.reason.trim()" @click="doVoid">{{ t('invoice.void') }}</button>
        <button v-if="panel === 'discard'" type="button" class="btn danger primary" :disabled="busy" @click="doDiscard">{{ t('invoice.discard') }}</button>
      </template>
      <template v-else-if="inv">
        <button v-if="draft" type="button" class="btn danger" @click="openPanel('discard')">{{ t('invoice.discard') }}</button>
        <button v-if="inv.status === 'issued'" type="button" class="btn danger" @click="openPanel('void')">{{ t('invoice.void') }}</button>
        <button v-if="inv.status === 'void' && inv.replacement_id" type="button" class="btn" @click="emit('open', inv.replacement_id!)">{{ t('invoice.see_replacement') }}</button>
        <span class="spacer" />
        <a class="btn" :href="pdfUrl" target="_blank" rel="noopener">{{ draft ? t('invoice.preview_pdf') : t('invoice.pdf') }}</a>
        <button v-if="draft" type="button" class="btn primary" :disabled="busy || headDirty || linesDirty || lines.length === 0" @click="openPanel('issue')">{{ t('invoice.issue') }}</button>
        <button v-if="inv.status === 'issued'" type="button" class="btn primary" @click="openPanel('pay')">{{ t('invoice.mark_paid') }}</button>
        <button v-if="inv.status === 'paid'" type="button" class="btn" :disabled="busy" @click="doPay(false)">{{ t('invoice.unpay') }}</button>
      </template>
    </template>
  </HDialog>
</template>

<style scoped>
.status { display: flex; flex-wrap: wrap; justify-content: center; align-items: center; gap: .375rem .5rem; margin: -1rem 0 1.25rem; }
.notice { margin-bottom: 1rem; }
.head-grid { grid-template-columns: 2fr 1fr 1fr; }
.head-grid .span-2 { grid-column: auto; }
.inline-actions { display: flex; align-items: center; gap: .75rem; flex-wrap: wrap; margin-top: .75rem; justify-content: flex-end; }
.inline-actions .grow { flex: 1; }
.inline-actions .h-hint { flex: 1; min-width: 12rem; }
.lines td:first-child { width: 100%; }
.lines .expense td:first-child { color: var(--jus-color-global-neutrals-text-secondary); font-size: max(11px, .8125rem); }
.line-stream { display: block; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.lines .total td { font-weight: 600; border-top-width: 1px; }
.lines .sub td { color: var(--jus-color-global-neutrals-text-secondary); font-size: max(11px, .875rem); }
.lines .sub + .sub td, .lines .total + .sub td { border-top: 0; }
.amount { min-width: 7rem; }
.x { width: 1.75rem; }
.x .icon-btn { margin: -.75rem -.75rem -.75rem 0; color: var(--jus-color-global-functional-error); }
.cell {
  display: block;
  field-sizing: content;
  resize: none;
  overflow: hidden;
  line-height: 1.35;
  width: 100%;
  box-sizing: border-box;
  border: 1px solid transparent;
  border-radius: .5rem;
  background: transparent;
  color: inherit;
  font: inherit;
  padding: .375rem .5rem;
  margin: -.375rem 0 -.375rem calc(-.5rem - 1px); /* 文字（不是框）与只读行对齐 */
}
.cell.r { text-align: right; margin: -.375rem calc(-.5rem - 1px) -.375rem auto; }
.cell:hover { border-color: var(--jus-color-global-neutrals-text-dividers); }
.cell:focus { outline: none; border-color: var(--jus-color-global-icon-blue); box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 25%, transparent); background: var(--jus-color-icarus-surface); }
.hints { display: flex; flex-wrap: wrap; gap: .5rem 1.5rem; margin: -.25rem 0 .75rem; font-size: max(11px, .875rem); }
.entries { max-height: min(14rem, 32dvh); }
.entries .date { white-space: nowrap; color: var(--jus-color-global-neutrals-text-secondary); width: 1%; }
.entries .what { overflow-wrap: anywhere; }
.panel { margin-top: 1.25rem; padding-top: 1.25rem; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); display: flex; flex-direction: column; gap: .875rem; }
a.btn { text-decoration: none; }
@media (max-width: 560px) {
  .head-grid { grid-template-columns: 1fr 1fr; }
  .head-grid .span-2 { grid-column: 1 / -1; }
}
</style>
