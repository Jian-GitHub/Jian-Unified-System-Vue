<script setup lang="ts">
// 设置：开票人、付款方、工作线（与费率卡）、来源表、Google 表格连接、账户。按“先有谁才能有谁”的顺序排：
// 开票人 → 付款方 → 工作线 → 来源表（要先连 Google）。

import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import { ElMessage } from 'element-plus'
import AppHead from '@/components/AppHead.vue'
import PartyDialog from '@/components/PartyDialog.vue'
import StreamDialog from '@/components/StreamDialog.vue'
import SheetDialog from '@/components/SheetDialog.vue'
import SyncDialog from '@/components/SyncDialog.vue'
import { apolloUrl, explain, book, clientName, get, me, patch, personName, post, signOut, streamName, type Client, type Connection, type Sheet, type Stream } from '@/api'
import { day, localDay, today } from '@/format'
import { useSessionStore, type DateFormat } from '@/appearance'

const { t, locale } = useI18n()
const route = useRoute()
const look = useSessionStore()
const dateFormats = computed(() => (['', 'dmy', 'mdy', 'ymd'] as const).map((f) => ({ value: f, label: f ? t(`settings.df.${f}`) : t('settings.df.auto') })))
const dateSample = computed(() => day(today(), locale.value, { year: true }))
const router = useRouter()

// ── Google
const google = ref<Connection | null>(null)
const googleError = ref('')
const googleBusy = ref(false)
async function loadGoogle() {
  googleError.value = ''
  try {
    google.value = await get<Connection>('/v1/google/status')
  } catch (e) {
    googleError.value = explain(e, t, locale.value)
  }
}
async function connect() {
  googleBusy.value = true
  try {
    const c = await post<Connection>('/v1/google/connect')
    location.assign(c.url)
  } catch (e) {
    googleError.value = explain(e, t, locale.value)
    googleBusy.value = false
  }
}
const confirmDisconnect = ref(false)
async function disconnect() {
  if (!confirmDisconnect.value) {
    confirmDisconnect.value = true
    return
  }
  googleBusy.value = true
  try {
    google.value = await post<Connection>('/v1/google/disconnect')
  } catch (e) {
    googleError.value = explain(e, t, locale.value)
  } finally {
    googleBusy.value = false
    confirmDisconnect.value = false
  }
}
onMounted(() => {
  loadGoogle()
  const g = route.query.google
  if (g === 'connected') ElMessage.success(t('settings.google_connected'))
  else if (g === 'failed') ElMessage.error(t('settings.google_failed'))
  if (g) router.replace({ query: {} })
})

// ── 对话框
const party = ref<{ open: boolean; kind: 'profile' | 'client' | 'tax'; client: Client | null }>({ open: false, kind: 'profile', client: null })
const streamDlg = ref<{ open: boolean; stream: Stream | null }>({ open: false, stream: null })
const sheetDlg = ref<{ open: boolean; sheet: Sheet | null }>({ open: false, sheet: null })
const syncFor = ref<string | null>(null)
const syncing = computed({ get: () => !!syncFor.value, set: (v) => !v && (syncFor.value = null) })
function afterSheetSaved(s: Sheet) {
  syncFor.value = s.id
}

// 停止同步一张表：条目留下，变成手工条目
const stopping = ref('')
async function stop(s: Sheet) {
  if (stopping.value !== s.id) {
    stopping.value = s.id
    return
  }
  try {
    await patch(`/v2/sheets/${s.id}`, { stream_id: s.stream_id, spreadsheet: s.spreadsheet, tab: s.tab, deleted: true }, s.version)
    book.sheets = book.sheets.filter((x) => x.id !== s.id)
  } catch (e) {
    ElMessage.error(explain(e, t, locale.value))
  } finally {
    stopping.value = ''
  }
}

const clients = computed(() => [...book.clients].sort((a, b) => Number(a.archived) - Number(b.archived)))
const streams = computed(() => [...book.streams].sort((a, b) => Number(a.archived) - Number(b.archived) || a.position - b.position))
const profileLine = computed(() => {
  const p = book.profile
  if (!p || !p.name) return t('settings.profile_empty')
  return [p.email, p.phone].filter(Boolean).join(' · ') || p.address.split('\n')[0]
})

const leaving = ref(false)
async function logout() {
  leaving.value = true
  try {
    await signOut()
  } catch {
    // 会话已经失效也算退出
  }
  // 不要立刻 signIn：Apollo 账户多半还登录着，会一眨眼又登回来，像是退出没生效
  router.replace({ path: '/auth/error', query: { reason: 'signed_out' } })
}
</script>

<template>
  <AppHead :title="t('nav.settings')">
    <button type="button" class="pill" :disabled="leaving" @click="logout">{{ t('settings.sign_out') }}</button>
  </AppHead>

  <div class="page">
    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.profile') }}</h2><span class="section-note">{{ t('settings.profile_note') }}</span></div>
      <div class="list">
        <button type="button" class="row" @click="party = { open: true, kind: 'profile', client: null }">
          <div class="row-main">
            <div class="row-title">{{ book.profile?.name || personName(me, locale) || t('settings.profile') }}</div>
            <div class="row-sub">{{ profileLine }}</div>
          </div>
          <span class="row-sub">{{ book.profile?.currency }} · {{ t('settings.terms', { n: book.profile?.terms_days ?? 15 }) }}</span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </section>

    <!-- 预扣税：单独一节，一眼能找到；概览的税后到账与发票的应收都按它算 -->
    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.tax') }}</h2><span class="section-note">{{ t('settings.tax_note') }}</span></div>
      <div class="list">
        <button type="button" class="row" @click="party = { open: true, kind: book.profile ? 'tax' : 'profile', client: null }">
          <div class="row-main">
            <div class="row-title">{{ t('settings.tax_row') }}</div>
            <div class="row-sub">{{ t('settings.tax_sub') }}</div>
          </div>
          <span class="money">{{ (book.profile?.tax_bps ?? 0) / 100 }}%</span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t('settings.clients') }}</h2>
        <button type="button" class="link" @click="party = { open: true, kind: 'client', client: null }">{{ t('settings.add') }}</button>
      </div>
      <div class="list">
        <button v-for="c in clients" :key="c.id" type="button" class="row" :class="{ archived: c.archived }" @click="party = { open: true, kind: 'client', client: c }">
          <div class="row-main">
            <div class="row-title">{{ c.name }}</div>
            <div class="row-sub">{{ c.address.split('\n').filter(Boolean).join(', ') || '—' }}</div>
          </div>
          <span v-if="c.archived" class="badge">{{ t('settings.archived') }}</span>
          <span v-else-if="c.terms_days !== null" class="row-sub">{{ t('settings.terms', { n: c.terms_days }) }}</span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div v-if="clients.length === 0" class="list-empty">{{ t('settings.clients_empty') }}</div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t('settings.streams') }}</h2>
        <button type="button" class="link" @click="streamDlg = { open: true, stream: null }">{{ t('settings.add') }}</button>
      </div>
      <div class="list">
        <button v-for="s in streams" :key="s.id" type="button" class="row" :class="{ archived: s.archived }" @click="streamDlg = { open: true, stream: s }">
          <div class="row-main">
            <div class="row-title">{{ s.name }}</div>
            <div class="row-sub">
              {{ s.client_id ? clientName(s.client_id) : t('stream.no_client') }}
              <template v-if="s.rates.rules.length">· {{ t('settings.rules', { n: s.rates.rules.length }, s.rates.rules.length) }}</template>
            </div>
          </div>
          <span v-if="s.archived" class="badge">{{ t('settings.archived') }}</span>
          <span v-else-if="!s.billable" class="badge">{{ t('settings.not_billable') }}</span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div v-if="streams.length === 0" class="list-empty">{{ t('settings.streams_empty') }}</div>
      </div>
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t('settings.sheets') }}</h2>
        <button v-if="google?.connected && book.streams.length" type="button" class="link" @click="sheetDlg = { open: true, sheet: null }">{{ t('settings.connect_sheet') }}</button>
      </div>
      <div class="list">
        <div v-for="s in book.sheets" :key="s.id" class="row sheet-row">
          <button type="button" class="row-main as-button" @click="sheetDlg = { open: true, sheet: s }">
            <div class="row-title">{{ streamName(s.stream_id) }}<span class="muted"> · {{ s.tab || t('sync.first_tab') }}</span></div>
            <div class="row-sub">{{ s.synced_at ? t('sync.last', { when: day(localDay(s.synced_at), locale, { year: true }) }) : t('sync.never') }}</div>
          </button>
          <button type="button" class="link" @click="syncFor = s.id">{{ t('work.sync') }}</button>
          <button type="button" class="link danger" @click="stop(s)">{{ stopping === s.id ? t('settings.confirm_stop') : t('settings.stop') }}</button>
        </div>
        <div v-if="book.sheets.length === 0" class="list-empty">
          {{ !book.streams.length ? t('settings.sheets_need_stream') : google?.connected ? t('settings.sheets_empty') : t('settings.sheets_need_google') }}
        </div>
      </div>
      <p v-if="book.sheets.length" class="section-note foot">{{ t('settings.stop_hint') }}</p>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.google') }}</h2></div>
      <div class="list">
        <div class="row">
          <div class="row-main">
            <div class="row-title">Google Sheets</div>
            <div class="row-sub">
              <template v-if="googleError">{{ googleError }}</template>
              <template v-else-if="!google">{{ t('common.loading') }}</template>
              <template v-else-if="google.connected">{{ t('settings.google_on') }}</template>
              <template v-else>{{ t('settings.google_off') }}</template>
            </div>
          </div>
          <button v-if="googleError" type="button" class="link" @click="loadGoogle">{{ t('common.retry') }}</button>
          <button v-else-if="google && !google.connected" type="button" class="btn primary" :disabled="googleBusy" @click="connect">{{ t('settings.google_connect') }}</button>
          <button v-else-if="google" type="button" class="link danger" :disabled="googleBusy" @click="disconnect">
            {{ confirmDisconnect ? t('settings.confirm_disconnect') : t('settings.google_disconnect') }}
          </button>
        </div>
      </div>
      <p class="section-note foot">{{ t('settings.google_note') }}</p>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.display') }}</h2></div>
      <div class="list">
        <label class="row">
          <div class="row-main">
            <div class="row-title">{{ t('settings.date_format') }}</div>
            <div class="row-sub">{{ t('settings.date_sample', { d: dateSample }) }}</div>
          </div>
          <span class="popup">
            <select :value="look.dateFormat" @change="look.dateFormat = ($event.target as HTMLSelectElement).value as DateFormat">
              <option v-for="o in dateFormats" :key="o.value" :value="o.value">{{ o.label }}</option>
            </select>
          </span>
        </label>
      </div>
      <p class="section-note foot">{{ t('settings.display_note') }}</p>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.account') }}</h2></div>
      <div class="list">
        <a class="row" :href="apolloUrl()">
          <div class="row-main">
            <div class="row-title">{{ personName(me, locale) || 'Apollo' }}</div>
            <div class="row-sub">{{ t('settings.account_note') }}</div>
          </div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </a>
      </div>
    </section>
  </div>

  <PartyDialog v-model="party.open" :kind="party.kind" :client="party.client" />
  <StreamDialog v-model="streamDlg.open" :stream="streamDlg.stream" />
  <SheetDialog v-model="sheetDlg.open" :sheet="sheetDlg.sheet" @saved="afterSheetSaved" />
  <SyncDialog v-model="syncing" :sheet-id="syncFor ?? undefined" />
</template>

<style scoped>
.archived .row-title { color: var(--jus-color-global-neutrals-text-secondary); }
.sheet-row { gap: 1.25rem; }
.as-button { border: 0; background: none; padding: 0; font: inherit; color: inherit; text-align: left; cursor: pointer; }
.as-button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 4px; border-radius: .375rem; }
.foot { display: block; margin-top: .625rem; padding: 0 1.25rem; }
.row .btn { min-height: 2rem; padding: .3rem .875rem; }
@media (max-width: 979px) { .foot { padding: 0; } }
</style>
