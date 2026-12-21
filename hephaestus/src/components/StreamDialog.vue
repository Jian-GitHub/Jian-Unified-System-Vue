<script setup lang="ts">
// 工作线：一种性质的工作。默认付款方、发票上的两段文字、可不可以开票，以及费率卡——
// 一张有序的规则表，只给报酬缺失的条目估价（spec §4）。改了费率卡，后端重新估算这条线上未开票的估算条目。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { book, explain, patch, post, type Rule, type Stream } from '@/api'
import { centsToInput, inputToCents } from '@/format'

const props = defineProps<{ modelValue: boolean; stream?: Stream | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const { t, locale } = useI18n()

interface RuleForm { match: string; since: string; flat: string; hourly: string; included: string; min: string; max: string; note: string; key: number }
const form = reactive({ name: '', client_id: '', service: '', expense: '', billable: true, archived: false })
const rules = ref<RuleForm[]>([])
const errors = reactive<Record<string, string>>({})
const failure = ref('')
const saving = ref(false)
let seq = 0

const h = (minutes: number) => (minutes ? String(Math.round((minutes / 60) * 100) / 100) : '')
const toRule = (r: Rule): RuleForm => ({
  match: r.match.join(', '), since: r.since ?? '', flat: centsToInput(r.flat), hourly: centsToInput(r.hourly),
  included: h(r.included), min: h(r.min), max: r.max ? h(r.max) : '', note: r.note, key: seq++,
})
watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const s = props.stream
    Object.assign(form, {
      name: s?.name ?? '', client_id: s?.client_id ?? book.clients.find((c) => !c.archived)?.id ?? '',
      service: s?.service_label ?? '', expense: s?.expense_label ?? 'Reimbursable expenses',
      billable: s?.billable ?? true, archived: s?.archived ?? false,
    })
    rules.value = (s?.rates.rules ?? []).map(toRule)
    for (const k of Object.keys(errors)) delete errors[k]
    failure.value = ''
  },
  { immediate: true },
)

const clients = computed(() => [
  { value: '', label: t('stream.no_client') },
  ...book.clients.filter((c) => !c.archived || c.id === form.client_id).map((c) => ({ value: c.id, label: c.name })),
])
const addRule = () => rules.value.push({ match: '', since: '', flat: '', hourly: '', included: '', min: '', max: '', note: '', key: seq++ })

function minutes(v: string) {
  const t2 = v.trim()
  if (!t2) return 0
  if (!/^\d+(\.\d+)?$/.test(t2)) return undefined
  return Math.round(Number(t2) * 60)
}

async function save() {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!form.name.trim()) errors.name = t('stream.err.name')
  const out: Rule[] = []
  rules.value.forEach((r, i) => {
    const flat = inputToCents(r.flat)
    const hourly = inputToCents(r.hourly)
    const included = minutes(r.included)
    const min = minutes(r.min)
    const max = minutes(r.max)
    if (flat === undefined || hourly === undefined) errors[`r${i}`] = t('entry.err.money')
    else if (included === undefined || min === undefined || max === undefined) errors[`r${i}`] = t('entry.err.hours')
    else if (max! > 0 && max! < min!) errors[`r${i}`] = t('stream.err.max_below_min')
    else if (flat === null && hourly === null) errors[`r${i}`] = t('stream.err.rule_empty')
    else if (r.since && !/^\d{4}-\d{2}-\d{2}$/.test(r.since)) errors[`r${i}`] = t('entry.err.date')
    else
      out.push({
        match: r.match.split(/[,，、;；]/).map((x) => x.trim()).filter(Boolean),
        since: r.since || null, flat, hourly, included: included!, min: min!, max: max!, note: r.note.trim(),
      })
  })
  if (Object.keys(errors).length) return
  saving.value = true
  failure.value = ''
  const body = {
    name: form.name.trim(), client_id: form.client_id, service_label: form.service.trim(), expense_label: form.expense.trim(),
    billable: form.billable, rates: { rules: out }, position: props.stream?.position ?? 0, archived: form.archived,
  }
  try {
    if (props.stream) {
      const saved = await patch<Stream>(`/v2/streams/${props.stream.id}`, body, props.stream.version)
      book.streams = book.streams.map((s) => (s.id === saved.id ? saved : s))
    } else {
      book.streams = [...book.streams, await post<Stream>('/v2/streams', body)]
    }
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e, t, locale.value)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="stream ? t('stream.edit') : t('stream.new')" :subtitle="t('stream.hint')" wide @update:model-value="emit('update:modelValue', $event)">
    <div class="h-scroll body">
      <form class="h-grid" @submit.prevent="save">
        <Field v-model="form.name" :label="t('stream.f.name')" :maxlength="100" :error="errors.name" />
        <Field v-model="form.client_id" type="select" :label="t('stream.f.client')" :options="clients" />
        <Field v-model="form.service" :label="t('stream.f.service')" :maxlength="200" :hint="t('stream.service_hint')" />
        <Field v-model="form.expense" :label="t('stream.f.expense')" :maxlength="200" />
        <label class="check span">
          <input v-model="form.billable" type="checkbox" />
          <span>{{ t('stream.billable') }}<small class="h-hint">{{ t('stream.billable_hint') }}</small></span>
        </label>
        <label v-if="stream" class="check span"><input v-model="form.archived" type="checkbox" /> <span>{{ t('stream.archived') }}</span></label>
        <button type="submit" hidden />
      </form>

      <h3 class="h-group-title rates-title">{{ t('stream.rates') }}</h3>
      <p class="h-hint">{{ t('stream.rates_hint') }}</p>
      <ol class="rules">
        <li v-for="(r, i) in rules" :key="r.key" class="rule">
          <div class="rule-head">
            <strong>{{ t('stream.rule', { n: i + 1 }) }}</strong>
            <button type="button" class="link danger" @click="rules.splice(i, 1)">{{ t('stream.remove_rule') }}</button>
          </div>
          <div class="h-grid rule-grid">
            <Field v-model="r.match" class="wide" :label="t('stream.f.match')" :hint="t('stream.match_hint')" :maxlength="400" />
            <Field v-model="r.since" type="date" :label="t('stream.f.since')" />
            <Field v-model="r.flat" type="money" :label="t('stream.f.flat')" />
            <Field v-model="r.hourly" type="money" :label="t('stream.f.hourly')" />
            <Field v-model="r.included" type="number" :label="t('stream.f.included')" />
            <Field v-model="r.min" type="number" :label="t('stream.f.min')" />
            <Field v-model="r.max" type="number" :label="t('stream.f.max')" :hint="t('stream.max_hint')" />
            <Field v-model="r.note" class="wide" :label="t('stream.f.note')" :maxlength="200" />
          </div>
          <p v-if="errors[`r${i}`]" class="h-error">{{ errors[`r${i}`] }}</p>
        </li>
      </ol>
      <button type="button" class="link" @click="addRule">{{ t('stream.add_rule') }}</button>
    </div>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </HDialog>
</template>

<style scoped>
.body { max-height: min(34rem, 62dvh); }
.check { align-items: flex-start; padding-top: .5rem; }
.check input { margin-top: .2rem; }
.check small { display: block; margin-top: .125rem; }
.rates-title { margin-top: 1.75rem; }
.rules { list-style: none; padding: 0; margin: 1rem 0 .75rem; display: flex; flex-direction: column; gap: 1rem; }
.rule { padding-top: 1rem; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.rule-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: .75rem; }
.rule-grid { grid-template-columns: repeat(4, minmax(0, 1fr)); }
.rule-grid .wide { grid-column: span 3; }
@media (max-width: 979px) {
  .rule-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .rule-grid .wide { grid-column: 1 / -1; }
}
</style>
