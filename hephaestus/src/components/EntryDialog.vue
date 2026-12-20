<script setup lang="ts">
// 记一笔 / 改一笔。手工条目直接改；表格来的条目，改动记成“覆盖”，字段下面显示表格里的值，可一键恢复。
// 报酬留空 = 未知：有费率卡就按它估算，没有就是“待定价”，不进发票。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { ApiError, book, del, explain as describe, patch, post, type Entry, type Facts } from '@/api'
import { centsToInput, hours, hoursToMinutes, inputToCents, money, today } from '@/format'

const props = defineProps<{ modelValue: boolean; entry?: Entry | null; streamId?: string }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [Entry | null]; stale: [] }>()
const { t, locale } = useI18n()

const form = reactive({ stream_id: '', date: '', title: '', job: '', detail: '', hours: '', team: '1', pay: '', expense: '', expense_note: '', note: '' })
const errors = reactive<Record<string, string>>({})
const failure = ref('')
const saving = ref(false)
const confirmDelete = ref(false)

const editing = computed(() => !!props.entry)
const streams = computed(() => book.streams.filter((s) => !s.archived || s.id === form.stream_id).map((s) => ({ value: s.id, label: s.name })))

function fill() {
  const e = props.entry
  const first = book.streams.find((s) => !s.archived)?.id ?? ''
  Object.assign(form, {
    stream_id: e?.stream_id ?? props.streamId ?? first,
    date: e?.date ?? today(),
    title: e?.title ?? '',
    job: e?.job ?? '',
    detail: e?.detail ?? '',
    hours: e ? String(Math.round((e.minutes / 60) * 100) / 100) : '',
    team: String(e?.team ?? 1),
    pay: e && e.pay_basis !== 'estimate' ? centsToInput(e.pay) : '',
    expense: centsToInput(e?.expense ?? null),
    expense_note: e?.expense_note ?? '',
    note: e?.note ?? '',
  })
  if (e?.minutes === 0) form.hours = ''
  for (const k of Object.keys(errors)) delete errors[k]
  failure.value = ''
  confirmDelete.value = false
}
watch(() => props.modelValue, (open) => open && fill(), { immediate: true })

/** 表单 → 事实（字符串写法，和后端 `entry::field` 一致）；有错返回 null。 */
function facts(): Record<keyof Facts, string> | null {
  for (const k of Object.keys(errors)) delete errors[k]
  const minutes = hoursToMinutes(form.hours)
  const pay = inputToCents(form.pay)
  const expense = inputToCents(form.expense)
  const team = Number(form.team)
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.date)) errors.date = t('entry.err.date')
  if (minutes === undefined || minutes > 1440) errors.hours = t('entry.err.hours')
  if (!Number.isInteger(team) || team < 1 || team > 100) errors.team = t('entry.err.team')
  if (pay === undefined) errors.pay = t('entry.err.money')
  if (expense === undefined) errors.expense = t('entry.err.money')
  if (!form.title.trim() && !form.job.trim()) errors.title = t('entry.err.title')
  if (!form.stream_id) errors.stream_id = t('entry.err.stream')
  if (Object.keys(errors).length) return null
  return {
    date: form.date,
    title: form.title.trim(),
    job: form.job.trim(),
    detail: form.detail.trim(),
    minutes: String(minutes),
    team: String(team),
    pay: pay ?? '',
    expense: expense ?? '',
    expense_note: form.expense_note.trim(),
  }
}

/** 条目现在的值（字符串写法）。估算出来的报酬不算所有者填的：表单里空着，保存时也不当成修改。 */
function current(e: Entry): Record<keyof Facts, string> {
  return {
    date: e.date,
    title: e.title,
    job: e.job,
    detail: e.detail,
    minutes: String(e.minutes),
    team: String(e.team),
    pay: e.pay_basis === 'estimate' || e.pay === null ? '' : e.pay,
    expense: e.expense ?? '',
    expense_note: e.expense_note,
  }
}

const explain = (e: unknown) => describe(e, t, locale.value)

async function save() {
  if (saving.value) return // 回车与按钮可能连按
  const f = facts()
  if (!f) return
  saving.value = true
  failure.value = ''
  try {
    let saved: Entry
    if (!props.entry) {
      saved = await post<Entry>('/v2/entries', { stream_id: form.stream_id, facts: { ...f, minutes: Number(f.minutes), team: Number(f.team) }, note: form.note.trim() })
    } else {
      const was = current(props.entry)
      const changes: Record<string, string> = {}
      for (const k of Object.keys(f) as (keyof Facts)[]) if (f[k] !== was[k]) changes[k] = f[k]
      const body: Record<string, unknown> = { changes }
      if (form.note.trim() !== props.entry.note) body.note = form.note.trim()
      if (form.stream_id !== props.entry.stream_id) body.stream_id = form.stream_id
      saved = await patch<Entry>(`/v2/entries/${props.entry.id}`, body, props.entry.version)
    }
    emit('saved', saved)
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e)
    if (e instanceof ApiError && e.stale) emit('stale') // 让列表换上新版本，重开即可再改
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!props.entry || saving.value) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  saving.value = true
  try {
    await del(`/v2/entries/${props.entry.id}`, props.entry.version)
    emit('saved', null)
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e)
    if (e instanceof ApiError && e.stale) emit('stale')
  } finally {
    saving.value = false
  }
}

// 表格里的值（只对改过的字段）
const sheetValue = (field: string) => (props.entry?.sourced ? props.entry.changed[field] : undefined)
function originalText(field: string) {
  const v = sheetValue(field)
  if (v === undefined) return null
  if (v === '') return t('entry.sheet_blank')
  if (field === 'pay' || field === 'expense') return money(v, locale.value)
  if (field === 'minutes') return hours(Number(v), locale.value)
  return v
}
function revert(field: string) {
  const v = sheetValue(field) ?? ''
  if (field === 'minutes') form.hours = v === '' || v === '0' ? '' : String(Math.round((Number(v) / 60) * 100) / 100)
  else if (field === 'pay' || field === 'expense') form[field] = centsToInput(v)
  else (form as any)[field] = v
}
const basis = computed(() => props.entry?.pay_basis)
const payHint = computed(() => {
  if (basis.value === 'estimate') return t('entry.estimated_as', { amount: money(props.entry!.pay, locale.value) })
  return t('entry.pay_hint')
})
</script>

<template>
  <HDialog :model-value="modelValue" :title="editing ? t('entry.edit') : t('entry.new')" @update:model-value="emit('update:modelValue', $event)">
    <div v-if="entry" class="status">
      <span v-if="entry.state === 'pending'" class="badge amber">{{ t('state.pending') }}</span>
      <span v-else-if="entry.state === 'unbilled'" class="badge blue">{{ t('state.unbilled') }}</span>
      <span v-else class="badge" :class="{ green: entry.state === 'paid' }">{{ t(`state.${entry.state}`) }}{{ entry.invoice_number ? ` · ${entry.invoice_number}` : '' }}</span>
      <span v-if="entry.sourced" class="badge">{{ t('entry.from_sheet') }}</span>
      <span v-if="entry.missing" class="badge amber">{{ t('entry.missing') }}</span>
    </div>
    <p v-if="entry && (entry.state === 'billed' || entry.state === 'paid')" class="h-hint lead">{{ t('entry.billed_hint') }}</p>
    <form class="h-grid" @submit.prevent="save">
      <Field v-model="form.stream_id" class="p-half" type="select" :label="t('entry.f.stream')" :options="streams" :error="errors.stream_id"
             :disabled="!!entry?.sourced" :hint="entry?.sourced ? t('entry.stream_locked') : undefined" />
      <Field v-model="form.date" class="p-half" type="date" :label="t('entry.f.date')" :error="errors.date" :original="originalText('date')" @revert="revert('date')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('date') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.title" :label="t('entry.f.title')" :maxlength="200" :error="errors.title" :original="originalText('title')" @revert="revert('title')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('title') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.job" :label="t('entry.f.job')" :maxlength="200" :original="originalText('job')" @revert="revert('job')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('job') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.detail" class="span" :label="t('entry.f.detail')" :maxlength="2000" :original="originalText('detail')" @revert="revert('detail')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('detail') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.hours" class="p-half" type="number" :label="t('entry.f.hours')" :error="errors.hours" :original="originalText('minutes')" @revert="revert('minutes')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('minutes') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.team" class="p-half" type="number" :label="t('entry.f.team')" :error="errors.team" :hint="t('entry.team_hint')" :original="originalText('team')" @revert="revert('team')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('team') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.pay" class="p-half" type="money" :label="t('entry.f.pay')" :error="errors.pay" :hint="payHint" :original="originalText('pay')" @revert="revert('pay')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('pay') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.expense" class="p-half" type="money" :label="t('entry.f.expense')" :error="errors.expense" :original="originalText('expense')" @revert="revert('expense')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('expense') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.expense_note" class="span" :label="t('entry.f.expense_note')" :maxlength="200" :original="originalText('expense_note')" @revert="revert('expense_note')">
        <template #original>{{ t('entry.in_sheet', { v: originalText('expense_note') }) }}</template><template #revert>{{ t('entry.revert') }}</template>
      </Field>
      <Field v-model="form.note" class="span" type="textarea" :rows="1" :label="t('entry.f.note')" :maxlength="2000" :hint="t('entry.note_hint')" />
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button v-if="entry" type="button" class="btn danger" :class="{ primary: confirmDelete }" :disabled="saving" @click="remove">
        {{ confirmDelete ? t('entry.confirm_delete') : t('entry.delete') }}
      </button>
      <span class="spacer" />
      <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </HDialog>
</template>

<style scoped>
/* 手机：短字段两两并排（日期与时长、类型与人数、报酬与报销），整张表单尽量一屏放下 */
@media (max-width: 560px) {
  .h-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem .625rem; }
  .h-grid > :not(.p-half) { grid-column: 1 / -1; }
  .h-grid :deep(.field-note) { margin-left: .5rem; }
}
.status { display: flex; flex-wrap: wrap; justify-content: center; gap: .375rem; margin: -1rem 0 1.25rem; }
.lead { text-align: center; margin: -.5rem 0 1.25rem; }
</style>
