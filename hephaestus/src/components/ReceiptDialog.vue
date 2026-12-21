<script setup lang="ts">
// 每月实收：某个工作月实际到账多少（付款方已经代扣过税），什么时候到的。
// 填了以后概览拿它和账本算出的税后应收对账；金额一改，下面立刻说多了还是少了。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { del, explain, put, type Receipt } from '@/api'
import { centsToInput, inputToCents, money, month as monthName } from '@/format'

const props = defineProps<{ modelValue: boolean; month: string; receipt: Receipt | null; expected: number }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [string, Receipt | null] }>()
const { t, locale } = useI18n()

const form = reactive({ amount: '', on: '', note: '' })
const errors = reactive<Record<string, string>>({})
const failure = ref('')
const saving = ref(false)
const confirmDelete = ref(false)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const r = props.receipt
    Object.assign(form, { amount: r ? centsToInput(String(r.received_cents)) : '', on: r?.received_on ?? '', note: r?.note ?? '' })
    for (const k of Object.keys(errors)) delete errors[k]
    failure.value = ''
    confirmDelete.value = false
  },
  { immediate: true },
)

const m = (c: number) => money(c, locale.value)
// 金额下面的一行：与应收比，多了、少了还是正好
const diffHint = computed(() => {
  const c = inputToCents(form.amount)
  if (!c) return t('receipt.expected', { amount: m(props.expected) })
  const d = Number(c) - props.expected
  if (d === 0) return t('receipt.matches')
  return t(d > 0 ? 'receipt.more' : 'receipt.less', { amount: m(Math.abs(d)), expected: m(props.expected) })
})

async function save() {
  for (const k of Object.keys(errors)) delete errors[k]
  const cents = inputToCents(form.amount)
  if (!cents) errors.amount = t('receipt.err.amount')
  if (form.on && !/^\d{4}-\d{2}-\d{2}$/.test(form.on)) errors.on = t('entry.err.date')
  if (Object.keys(errors).length) return
  saving.value = true
  failure.value = ''
  try {
    const body = { received_cents: Number(cents), received_on: form.on || null, note: form.note.trim() }
    emit('saved', props.month, await put<Receipt>(`/v2/receipts/${props.month}`, body, props.receipt?.version))
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e, t, locale.value)
  } finally {
    saving.value = false
  }
}

async function remove() {
  if (!props.receipt || saving.value) return
  if (!confirmDelete.value) {
    confirmDelete.value = true
    return
  }
  saving.value = true
  try {
    await del(`/v2/receipts/${props.month}`, props.receipt.version)
    emit('saved', props.month, null)
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e, t, locale.value)
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="t('receipt.title', { month: monthName(month, locale) })" :subtitle="t('receipt.hint')" @update:model-value="emit('update:modelValue', $event)">
    <form class="h-grid" @submit.prevent="save">
      <Field v-model="form.amount" type="money" :label="t('receipt.f.amount')" :error="errors.amount" :hint="diffHint" />
      <Field v-model="form.on" type="date" :label="t('receipt.f.on')" :error="errors.on" />
      <Field v-model="form.note" class="span" :label="t('receipt.f.note')" :maxlength="200" />
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button v-if="receipt" type="button" class="btn danger" :class="{ primary: confirmDelete }" :disabled="saving" @click="remove">
        {{ confirmDelete ? t('receipt.confirm_delete') : t('receipt.delete') }}
      </button>
      <span class="spacer" />
      <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </HDialog>
</template>
