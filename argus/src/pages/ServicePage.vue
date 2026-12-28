<script setup lang="ts">
// 一项服务：30 天日条、怎么探测、各探测点此刻看到什么、延迟曲线。

import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import AppHead from '@/components/AppHead.vue'
import LatencyPanel from '@/components/LatencyPanel.vue'
import Segmented from '@/components/Segmented.vue'
import ServiceDialog from '@/components/ServiceDialog.vue'
import UptimeBars from '@/components/UptimeBars.vue'
import { get, live, serverName, type Range, type Uptime } from '@/api'
import { ms, span, uptime } from '@/format'

const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()
const editing = ref(false)
const id = computed(() => Number(route.params.id))
const s = computed(() => live.services.value.find((x) => x.id === id.value))
const state = computed(() => (s.value?.paused ? 'paused' : (s.value?.health ?? 'waiting')))

const days = ref<Uptime>({})
const load = () => get<Uptime>(`/services/uptime?offset=${-new Date().getTimezoneOffset()}`).then((d) => (days.value = d), () => {})
onMounted(load)
watch(id, load)
const mine = computed(() => days.value[id.value] ?? [])
const rate = (n: number) => {
  const [ok, bad] = mine.value.filter((d) => d[0] < n).reduce((a, d) => [a[0] + d[1], a[1] + d[2]], [0, 0])
  return ok + bad ? uptime(ok, bad) : null
}
const rates = computed(() => ([[1, 'today'], [7, 'd7'], [30, 'd30']] as const).map(([n, k]) => ({ k, v: rate(n) })).filter((x) => x.v))

const range = ref<Exclude<Range, 'live'>>('1d')
const ranges = computed(() => (['1d', '7d', '30d'] as const).map((v) => ({ value: v, label: t(`range.${v}`) })))
const from = (n: number) => (n === 0 ? t('service.panel') : serverName(n))
const facts = computed(() => {
  const x = s.value
  if (!x) return []
  const out = [
    { k: 'kind', v: t(`service.kind.${x.kind}`) },
    { k: 'every', v: span(x.every_s, locale.value, 'long') },
    { k: 'target', v: x.target, wide: true },
  ]
  if (x.name !== x.original) out.unshift({ k: 'original', v: x.original })
  if (x.expect) out.push({ k: 'expect', v: x.expect, wide: false })
  if (x.cert_days !== null) out.push({ k: 'cert', v: x.cert_days < 0 ? t('service.cert_expired') : t('service.days_left', { n: x.cert_days }, x.cert_days), wide: false })
  return out
})
</script>

<template>
  <AppHead :title="s?.name ?? t('service.missing')" back="/services">
    <span v-if="s" class="state"><i class="dot" :class="state" /><span class="word">{{ t(`service.state.${state}`) }}</span></span>
    <button v-if="s" type="button" class="btn" @click="editing = true">{{ t('form.edit') }}</button>
  </AppHead>

  <div class="page">
    <div v-if="!s" class="empty"><p>{{ t('common.not_found') }}</p><router-link class="btn" to="/services">{{ t('nav.back') }}</router-link></div>
    <template v-else>
      <ServiceDialog v-model="editing" :service="s" @removed="router.replace('/services')" />
      <div v-if="live.status.stale" class="notice error stale" role="status"><span>{{ t('common.stale') }}</span></div>
      <div class="list history">
        <div v-if="rates.length" class="rates"><span v-for="r in rates" :key="r.k"><b>{{ r.v }}</b>{{ t(`service.rate.${r.k}`) }}</span></div>
        <UptimeBars :days="mine" :latency="s.kind !== 'metric'" />
      </div>

      <section class="section">
        <dl class="list facts">
          <div v-for="f in facts" :key="f.k" :class="{ wide: f.wide }"><dt>{{ t(`service.fact.${f.k}`) }}</dt><dd>{{ f.v }}</dd></div>
        </dl>
      </section>

      <section class="section">
        <div class="section-head"><h2 class="section-title">{{ t('service.seen_from') }}</h2></div>
        <div class="list">
          <component :is="e.from ? 'router-link' : 'div'" v-for="e in s.eyes" :key="e.from" :to="e.from ? `/servers/${e.from}` : undefined" class="row">
            <i class="dot" :class="e.up ? 'up' : 'down'" />
            <div class="row-main">
              <div class="row-title">{{ from(e.from) }}</div>
              <div class="row-sub why">{{ e.up ? t('service.ago', { span: span(live.now() - e.at, locale, 'long') }) : `${e.detail || t('service.failed')} · ${t('service.ago', { span: span(live.now() - e.at, locale, 'long') })}` }}</div>
            </div>
            <span v-if="s.kind !== 'metric' && e.up" class="num">{{ ms(e.latency_ms) }}</span>
            <span v-else class="muted">{{ t(e.up ? 'service.state.up' : 'service.failed') }}</span>
          </component>
          <div v-if="!s.eyes.length" class="list-empty">{{ t(s.paused ? 'service.paused_body' : 'service.waiting_body') }}</div>
        </div>
      </section>

      <section v-if="s.kind !== 'metric'" class="section">
        <div class="section-head bar"><h2 class="section-title">{{ t('service.latency') }}</h2><Segmented v-model="range" :options="ranges" :label="t('range.label')" /></div>
        <LatencyPanel :key="s.id" :query="`service=${s.id}`" by="prober" :range="range" :name="from" />
      </section>
    </template>
  </div>
</template>

<style scoped>
.state { display: inline-flex; align-items: center; gap: .5rem; font-size: max(11px, .875rem); font-weight: 500; }
/* 窄手机上只留圆点，字交给读屏，名字才不会被挤碎 */
@media (max-width: 399px) { .word { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; } }
.stale { margin-bottom: 1.25rem; }
.history { display: flex; align-items: center; gap: 1rem 3rem; padding: .875rem calc(1.25rem - 1px); }
.history > :last-child { flex: 0 1 24rem; min-width: 0; margin-left: auto; padding-top: 1.125rem; }
.rates { display: flex; flex: none; gap: 1.75rem; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); }
.rates b { display: block; font-size: 1.25rem; line-height: 1.625rem; font-weight: 600; color: var(--jus-color-global-neutrals-text-primary); }
.facts { margin: 0; }
.why { white-space: normal; overflow-wrap: anywhere; }
@media (max-width: 767px) { .history { flex-direction: column; align-items: stretch; padding-inline: calc(1rem - 1px); } .history > :last-child { flex: none; margin-left: 0; padding-top: 0; } .rates { justify-content: space-between; gap: .75rem; } }
</style>
