<script setup lang="ts">
// 发票：草稿、未收款、已收款、作废四组。点一张打开它（地址栏 ?open=id，可以直接分享给自己或刷新后回到这张）。

import { computed, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import InvoiceDialog from '@/components/InvoiceDialog.vue'
import { ApiError, book, clientName, explain, get, type Invoice, type InvoiceStatus } from '@/api'
import { day, money, today } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const items = ref<Invoice[]>([])
const loaded = ref(false)
const error = ref<ApiError | null>(null)
async function load() {
  error.value = null
  try {
    items.value = (await get<{ items: Invoice[] }>('/v2/invoices')).items
    loaded.value = true
  } catch (e) {
    error.value = e as ApiError
  }
}
load()

const order: InvoiceStatus[] = ['draft', 'issued', 'paid', 'void']
const groups = computed(() =>
  order
    .map((s) => ({ status: s, items: items.value.filter((i) => i.status === s) }))
    .filter((g) => g.items.length > 0),
)
const sum = (list: Invoice[]) => String(list.reduce((n, i) => n + Number(i.total), 0))

// ── 打开的那一张：地址栏里的 ?open=
const opened = computed(() => (typeof route.query.open === 'string' ? route.query.open : null))
const creating = ref(false)
const dialog = computed({
  get: () => creating.value || !!opened.value,
  set: (v: boolean) => {
    if (v) return
    creating.value = false
    if (opened.value) router.replace({ query: {} })
  },
})
watch(opened, (id) => id && (creating.value = false))
const open = (id: string) => router.replace({ query: { open: id } })
const canCreate = computed(() => book.clients.some((c) => !c.archived))

const overdueDays = (i: Invoice) => {
  if (i.status !== 'issued' || !i.due_date) return 0
  const d = (new Date(today()).getTime() - new Date(i.due_date).getTime()) / 86400000
  return Math.max(0, Math.round(d))
}
const period = (i: Invoice) => `${day(i.period_from, locale.value)} – ${day(i.period_to, locale.value, { year: true })}`
</script>

<template>
  <AppHead :title="t('nav.invoices')">
    <button type="button" class="pill" :disabled="!canCreate" @click="creating = true">{{ t('invoice.new') }}</button>
  </AppHead>

  <div class="page">
    <div v-if="error" class="notice error" role="alert">
      <span>{{ explain(error, t, locale) }}</span>
      <button type="button" class="btn" @click="load">{{ t('common.retry') }}</button>
    </div>

    <div v-if="!loaded && !error" class="list" aria-busy="true">
      <div v-for="n in 4" :key="n" class="row"><div class="row-main"><span class="skeleton" style="height: 1rem; width: 30%" /><span class="skeleton" style="height: .75rem; width: 50%; margin-top: .375rem" /></div></div>
    </div>

    <div v-else-if="loaded && items.length === 0" class="empty">
      <h3>{{ t('invoices.empty_title') }}</h3>
      <p>{{ canCreate ? t('invoices.empty_body') : t('invoices.empty_no_client') }}</p>
      <button v-if="canCreate" type="button" class="btn primary" @click="creating = true">{{ t('invoice.new') }}</button>
      <router-link v-else to="/settings" class="btn primary">{{ t('overview.welcome_action') }}</router-link>
    </div>

    <section v-for="g in groups" :key="g.status" class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t(`invoices.group.${g.status}`) }}</h2>
        <span v-if="g.status !== 'void'" class="section-note num">{{ money(sum(g.items), locale) }}</span>
      </div>
      <div class="list">
        <button v-for="i in g.items" :key="i.id" type="button" class="row" @click="open(i.id)">
          <div class="row-main">
            <div class="row-title">
              {{ i.number ?? t('invoice.draft') }}<span class="client"> · {{ clientName(i.client_id) }}</span>
            </div>
            <div class="row-sub">{{ period(i) }}</div>
          </div>
          <div class="row-end">
            <span class="money" :class="{ struck: i.status === 'void' }">{{ money(i.total, locale) }}</span>
            <span v-if="overdueDays(i) > 0" class="badge red">{{ t('invoices.overdue_days', { n: overdueDays(i) }, overdueDays(i)) }}</span>
            <span v-else-if="i.status === 'issued' && i.due_date" class="row-sub">{{ t('invoice.due_on', { d: day(i.due_date, locale) }) }}</span>
            <span v-else-if="i.status === 'paid'" class="row-sub">{{ i.paid_on ? day(i.paid_on, locale) : t('invoice.paid_unknown') }}</span>
            <span v-else-if="i.status === 'void'" class="row-sub">{{ t('invoice.s.void') }}</span>
          </div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </section>
  </div>

  <InvoiceDialog v-model="dialog" :invoice-id="opened" @changed="load" @open="open" />
</template>

<style scoped>
.client { font-weight: 400; color: var(--jus-color-global-neutrals-text-secondary); }
.struck { text-decoration: line-through; color: var(--jus-color-global-neutrals-text-secondary); }
.empty .btn { text-decoration: none; }
</style>
