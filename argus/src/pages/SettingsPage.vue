<script setup lang="ts">
// 设置：服务器、服务、告警规则、通知渠道、手机应用、账户。每一行点开就是它的编辑对话框。

import { onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import ChannelDialog from '@/components/ChannelDialog.vue'
import Flag from '@/components/Flag.vue'
import Paged from '@/components/Paged.vue'
import RuleDialog from '@/components/RuleDialog.vue'
import CloudflareDialog from '@/components/CloudflareDialog.vue'
import AddServerDialog from '@/components/AddServerDialog.vue'
import ServerDialog from '@/components/ServerDialog.vue'
import ServiceDialog from '@/components/ServiceDialog.vue'
import { apolloUrl, del, explain, get, live, me, personName, serverName, signOut, type Channel, type Cloudflare, type Phone, type Rule, type Server, type Service } from '@/api'
import { moment, plain, span } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

const adding = ref(false)
const server = ref<{ open: boolean; item: Server | null }>({ open: false, item: null })
const service = ref<{ open: boolean; item: Service | null }>({ open: false, item: null })
const rule = ref<{ open: boolean; item: Rule | null }>({ open: false, item: null })
const channel = ref<{ open: boolean; item: Channel | null }>({ open: false, item: null })

const alerts = ref<{ rules: Rule[]; channels: Channel[] } | null>(null)
const failure = ref('')
async function load() {
  failure.value = ''
  try {
    alerts.value = await get('/alerts')
  } catch (e) {
    failure.value = explain(e, t)
  }
}

// 登录过 iOS 应用的手机；丢了一台，在这里移除它就立刻什么都看不到。取不到就不显示，别的设置照用
const phones = ref<Phone[]>([])
const doubt = ref(0)
const loadPhones = async () => (phones.value = (await get<{ phones: Phone[] }>('/phones')).phones)
async function drop(id: number) {
  if (doubt.value !== id) return void (doubt.value = id)
  try {
    await del(`/phones/${id}`)
    await loadPhones()
  } catch (e) {
    failure.value = explain(e, t)
  }
  doubt.value = 0
}

// 不经过 nginx 与网关的域名从哪里来，要问 Cloudflare；取不到就不显示
const cloudflare = ref<Cloudflare | null>(null)
const linking = ref(false)
const loadCloudflare = async () => (cloudflare.value = await get<Cloudflare>('/cloudflare'))

onMounted(() => {
  load()
  loadCloudflare().catch(() => {})
  loadPhones().catch(() => {})
  // 两个列表的空状态直接带到各自的“添加”
  const add = route.query.add
  if (add === 'server') adding.value = true
  if (add === 'service') service.value = { open: true, item: null }
  if (add) router.replace({ query: {} })
})

const ruleTitle = (r: Rule) => (r.metric === 'offline' ? t('rule.metric.offline') : `${t(`rule.metric.${r.metric}`)} > ${plain(r.above)}${t(`rule.unit.${r.metric}`)}`)
const ruleSub = (r: Rule) => [r.for_s ? t('rule.for', { span: span(r.for_s, locale.value, 'long') }) : t('rule.at_once'), r.servers.length ? r.servers.map(serverName).join(', ') : t('rule.scope.all')].join(' · ')

const leaving = ref(false)
async function logout() {
  leaving.value = true
  try {
    await signOut()
  } catch {
    // 会话已经失效也算退出
  }
  // 不要立刻重新登录：Apollo 账户多半还登录着，会一眨眼又登回来，像是退出没生效
  router.replace({ path: '/auth/error', query: { reason: 'signed_out' } })
}
</script>

<template>
  <AppHead :title="t('nav.settings')">
    <button type="button" class="pill" :disabled="leaving" @click="logout">{{ t('settings.sign_out') }}</button>
  </AppHead>

  <div class="page">
    <section class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t('nav.servers') }}</h2>
        <button type="button" class="link" @click="adding = true">{{ t('settings.add_server') }}</button>
      </div>
      <Paged v-slot="{ rows }" :items="live.servers.value" name="servers">
      <div class="list">
        <button v-for="s in rows" :key="s.id" type="button" class="row" @click="server = { open: true, item: s }">
          <i class="dot" :class="s.online ? 'up' : s.last_seen ? 'down' : ''" />
          <div class="row-main">
            <div class="row-title with-flag"><Flag v-if="s.region" :code="s.region" /><span>{{ s.name }}</span></div>
            <div class="row-sub">{{ [s.plan, s.host?.agent && t('settings.agent', { v: s.host.agent })].filter(Boolean).join(' · ') || t('server.never_seen') }}</div>
          </div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div v-if="!live.servers.value.length" class="list-empty">{{ t('overview.empty_body') }}</div>
      </div>
      </Paged>
    </section>

    <section class="section">
      <div class="section-head">
        <h2 class="section-title">{{ t('nav.services') }}</h2>
        <button type="button" class="link" @click="service = { open: true, item: null }">{{ t('settings.add_service') }}</button>
      </div>
      <Paged v-slot="{ rows }" :items="live.services.value" name="services">
      <div class="list">
        <button v-for="s in rows" :key="s.id" type="button" class="row" @click="service = { open: true, item: s }">
          <i class="dot" :class="s.paused ? 'paused' : s.health" />
          <div class="row-main">
            <div class="row-title">{{ s.name }}</div>
            <div class="row-sub">{{ t(`service.kind.${s.kind}`) }} · {{ s.target }}</div>
          </div>
          <span v-if="s.paused" class="badge">{{ t('service.state.paused') }}</span>
          <span v-else-if="!s.notify" class="badge">{{ t('settings.muted') }}</span>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
        <div v-if="!live.services.value.length" class="list-empty">{{ t('settings.services_empty') }}</div>
      </div>
      </Paged>
    </section>

    <div v-if="failure" class="notice error section" role="alert"><span>{{ failure }}</span><button type="button" class="link" @click="load">{{ t('common.retry') }}</button></div>
    <template v-if="alerts">
      <section class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('settings.rules') }}</h2>
          <button type="button" class="link" @click="rule = { open: true, item: null }">{{ t('settings.add_rule') }}</button>
        </div>
        <Paged v-slot="{ rows }" :items="alerts.rules" name="rules">
        <div class="list">
          <button v-for="r in rows" :key="r.id" type="button" class="row" @click="rule = { open: true, item: r }">
            <div class="row-main"><div class="row-title">{{ ruleTitle(r) }}</div><div class="row-sub">{{ ruleSub(r) }}</div></div>
            <span v-if="!r.enabled" class="badge">{{ t('settings.disabled') }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <div v-if="!alerts.rules.length" class="list-empty">{{ t('settings.rules_empty') }}</div>
        </div>
        </Paged>
      </section>

      <section class="section">
        <div class="section-head">
          <h2 class="section-title">{{ t('settings.channels') }}</h2>
          <button type="button" class="link" @click="channel = { open: true, item: null }">{{ t('settings.add_channel') }}</button>
        </div>
        <div class="list">
          <button v-for="c in alerts.channels" :key="c.id" type="button" class="row" @click="channel = { open: true, item: c }">
            <div class="row-main"><div class="row-title">{{ c.name }}</div><div class="row-sub">{{ c.kind === 'mail' ? t('channel.mail_sub') : c.url.split('/')[2] }}</div></div>
            <span v-if="!c.enabled" class="badge">{{ t('settings.disabled') }}</span>
            <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <div v-if="!alerts.channels.length" class="list-empty">{{ t('settings.channels_empty') }}</div>
        </div>
      </section>
    </template>

    <section v-if="cloudflare" class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.origins') }}</h2></div>
      <div class="list">
        <button type="button" class="row" @click="linking = true">
          <i v-if="cloudflare.connected" class="dot" :class="cloudflare.problem ? 'down' : 'up'" />
          <div class="row-main"><div class="row-title">Cloudflare</div><div class="row-sub">{{ cloudflare.problem ? t(`cloudflare.problem.${cloudflare.problem}`) : cloudflare.connected ? t('cloudflare.on') : t('cloudflare.off') }}</div></div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </button>
      </div>
    </section>

    <section v-if="phones.length" class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.phones') }}</h2></div>
      <div class="list">
        <div v-for="p in phones" :key="p.id" class="row">
          <div class="row-main"><div class="row-title">{{ p.name }}</div><div class="row-sub">{{ t(p.bell ? 'settings.phone_on' : 'settings.phone_off') }} · {{ t('settings.phone_seen', { at: moment(p.seen_at, locale) }) }}</div></div>
          <button type="button" class="link" @click="drop(p.id)" @blur="doubt = 0">{{ t(doubt === p.id ? 'form.delete_sure' : 'form.delete') }}</button>
        </div>
      </div>
    </section>

    <section class="section">
      <div class="section-head"><h2 class="section-title">{{ t('settings.account') }}</h2></div>
      <div class="list">
        <a class="row" :href="apolloUrl()">
          <div class="row-main"><div class="row-title">{{ personName(me, locale) }}</div><div class="row-sub">{{ t('settings.account_sub') }}</div></div>
          <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="M1 1l6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
        </a>
      </div>
    </section>
  </div>

  <AddServerDialog v-model="adding" />
  <ServerDialog v-model="server.open" :server="server.item" />
  <ServiceDialog v-model="service.open" :service="service.item" />
  <RuleDialog v-model="rule.open" :rule="rule.item" @saved="load" />
  <CloudflareDialog v-model="linking" @saved="loadCloudflare" />
  <ChannelDialog v-model="channel.open" :channel="channel.item" @saved="load" />
</template>

<style scoped>
.row-sub { white-space: normal; overflow-wrap: anywhere; }
.with-flag { display: flex; align-items: center; gap: .5rem; }
.with-flag span { overflow: hidden; text-overflow: ellipsis; }
</style>
