<script setup lang="ts">
// 发票上的两方：开票人（我，每个所有者一份）与付款方（客户的法律实体）。都是名字、地址、付款期；
// 开票人另有电话、邮箱、币种；付款方可以归档（被发票用过的不能删，只能归档）。
// 预扣税率也存在开票人里，但在设置里单独一行（kind 'tax'）：只有这一个字段，好找。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { book, explain, patch, post, put, type Client, type Profile } from '@/api'

const props = defineProps<{ modelValue: boolean; kind: 'profile' | 'client' | 'tax'; client?: Client | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const { t, locale } = useI18n()

const currencies = ['NZD', 'AUD', 'USD', 'EUR', 'GBP', 'CNY', 'JPY', 'KRW']
const form = reactive({ name: '', address: '', phone: '', email: '', terms: '', currency: 'NZD', tax: '', archived: false })
const errors = reactive<Record<string, string>>({})
const failure = ref('')
const saving = ref(false)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const p = book.profile
    const c = props.client
    Object.assign(form, {
      name: props.kind === 'profile' ? p?.name ?? '' : c?.name ?? '',
      address: props.kind === 'profile' ? p?.address ?? '' : c?.address ?? '',
      phone: p?.phone ?? '',
      email: p?.email ?? '',
      terms: props.kind === 'profile' ? String(p?.terms_days ?? 15) : c?.terms_days === null || c?.terms_days === undefined ? '' : String(c.terms_days),
      currency: p?.currency || 'NZD',
      tax: p ? String(p.tax_bps / 100) : '0',
      archived: c?.archived ?? false,
    })
    for (const k of Object.keys(errors)) delete errors[k]
    failure.value = ''
  },
  { immediate: true },
)

const title = computed(() => (props.kind === 'tax' ? t('party.tax_title') : props.kind === 'profile' ? t('party.profile') : props.client ? t('party.edit_client') : t('party.new_client')))
const mine = computed(() => props.kind !== 'client')

async function save() {
  for (const k of Object.keys(errors)) delete errors[k]
  const terms = form.terms.trim() === '' ? null : Number(form.terms)
  const tax = Number(form.tax || 0)
  if (props.kind !== 'tax' && !form.name.trim()) errors.name = t('party.err.name')
  if (props.kind !== 'tax' && terms !== null && (!Number.isInteger(terms) || terms < 0 || terms > 365)) errors.terms = t('party.err.terms')
  if (props.kind === 'profile' && terms === null) errors.terms = t('party.err.terms')
  if (mine.value && (!Number.isFinite(tax) || tax < 0 || tax > 100)) errors.tax = t('party.err.tax')
  if (Object.keys(errors).length) return
  saving.value = true
  failure.value = ''
  try {
    if (mine.value) {
      const body = { name: form.name.trim(), address: form.address.trim(), phone: form.phone.trim(), email: form.email.trim(), terms_days: terms ?? 15, currency: form.currency, tax_bps: Math.round(tax * 100) }
      book.profile = await put<Profile>('/v2/profile', body, book.profile?.version)
    } else {
      const body = { name: form.name.trim(), address: form.address.trim(), terms_days: terms, archived: form.archived }
      if (props.client) {
        const saved = await patch<Client>(`/v2/clients/${props.client.id}`, body, props.client.version)
        book.clients = book.clients.map((c) => (c.id === saved.id ? saved : c))
      } else {
        book.clients = [...book.clients, await post<Client>('/v2/clients', body)]
      }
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
  <HDialog :model-value="modelValue" :title="title" :subtitle="kind === 'tax' ? t('party.tax_hint') : kind === 'profile' ? t('party.profile_hint') : t('party.client_hint')" @update:model-value="emit('update:modelValue', $event)">
    <form v-if="kind === 'tax'" class="h-grid" @submit.prevent="save">
      <Field v-model="form.tax" class="span" type="number" :label="t('party.f.tax')" :error="errors.tax" :hint="t('party.tax_example', { pct: form.tax || 0 })" />
      <button type="submit" hidden />
    </form>
    <form v-else class="h-grid" @submit.prevent="save">
      <Field v-model="form.name" class="span" :label="kind === 'profile' ? t('party.f.your_name') : t('party.f.legal_name')" :maxlength="200" :error="errors.name" autocomplete="name" />
      <Field v-model="form.address" class="span" type="textarea" :rows="3" :label="t('party.f.address')" :maxlength="1000" />
      <template v-if="kind === 'profile'">
        <Field v-model="form.phone" type="tel" :label="t('party.f.phone')" :maxlength="60" autocomplete="tel" />
        <Field v-model="form.email" type="email" :label="t('party.f.email')" :maxlength="200" autocomplete="email" />
        <Field v-model="form.terms" type="number" :label="t('party.f.terms')" :error="errors.terms" />
        <Field v-model="form.currency" type="select" :label="t('party.f.currency')" :options="currencies.map((c) => ({ value: c, label: c }))" :hint="t('party.currency_hint')" />
      </template>
      <template v-else>
        <Field v-model="form.terms" type="number" :label="t('party.f.terms')" :error="errors.terms" :hint="t('party.terms_default', { n: book.profile?.terms_days ?? 15 })" />
        <label v-if="client" class="check"><input v-model="form.archived" type="checkbox" /> <span>{{ t('party.archived') }}</span></label>
      </template>
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="saving" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </HDialog>
</template>

<style scoped>
.check { align-self: start; padding-top: .375rem; }
</style>
