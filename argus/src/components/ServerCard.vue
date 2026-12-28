<script setup lang="ts">
// 哪吒的服务器卡：左边名字，名字下面是国旗、运行时间与快到的续费；右边五列此刻的读数，占用率带一条细进度。网速下面是开机以来的累计。窄一些时上下排；手机竖屏一行两张。
// inline = 行视图里的一行，同样的内容摊平成一行。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Flag from '@/components/Flag.vue'
import { live, type Server } from '@/api'
import { bytes, cores, daysUntil, percent, share, size, span, speed } from '@/format'

const props = defineProps<{ server: Server; inline?: boolean }>()
const { t, locale } = useI18n()

const s = computed(() => props.server)
const meters = computed(() => {
  const { state: x, host: h } = s.value
  if (!x) return []
  return [
    { key: 'cpu', value: x.cpu, has: h ? cores(h) : '' },
    { key: 'mem', value: share(x.mem, h?.mem_total ?? 0), has: h ? size(h.mem_total) : '' },
    { key: 'disk', value: share(x.disk, h?.disk_total ?? 0), has: h ? size(h.disk_total) : '' },
  ].map((m) => ({ ...m, level: m.value > 90 ? 'down' : m.value > 70 ? 'warn' : 'up' }))
})
const up = computed(() => (s.value.host?.boot ? span(live.now() - s.value.host.boot, locale.value) : ''))
const gone = computed(() =>
  s.value.last_seen ? t('server.last_seen', { ago: span(live.now() - s.value.last_seen, locale.value, 'long') }) : t('server.never_seen'),
)
// 续费只在快到了的时候说
const renew = computed(() => {
  if (!s.value.expires_on) return null
  const n = daysUntil(s.value.expires_on)
  return n > 30 ? null : { late: n < 0, text: n < 0 ? t('server.expired') : t('server.renew_in', { n }, n) }
})
</script>

<template>
  <router-link :to="`/servers/${s.id}`" :class="inline ? ['row', 'line'] : ['card', 'srv']">
    <div class="who">
      <span class="dot" :class="s.online ? 'up' : s.last_seen ? 'down' : ''" role="img" :aria-label="t(s.online ? 'server.online' : 'server.offline')" />
      <Flag v-if="s.region" :class="{ near: !inline }" :code="s.region" />
      <span class="name" :title="s.name">{{ s.name }}</span>
      <span v-if="!inline" class="about">
        <Flag v-if="s.region" class="below" :code="s.region" />
        <span v-if="renew" class="chip" :class="renew.late ? 'late' : 'soon'">{{ renew.text }}</span>
        <span v-if="s.state && up" class="k">{{ t('server.up_for', { span: up }) }}</span>
      </span>
    </div>
    <div v-if="s.state" class="figures">
      <div v-if="inline" class="fig"><span class="v">{{ s.host?.os.split(' ')[0] || '—' }}</span></div>
      <div v-if="inline" class="fig"><span class="v">{{ up || '—' }}</span></div>
      <div v-for="m in meters" :key="m.key" class="fig">
        <span v-if="!inline" class="k cap">{{ t(`metric.short.${m.key}`) }} <em>{{ m.has }}</em></span>
        <span class="v"><span class="full">{{ percent(m.value) }}</span><span class="brief" aria-hidden="true">{{ percent(m.value, 0) }}</span></span>
        <span class="meter" :class="m.level"><i :style="{ width: `${m.value}%` }" /></span>
      </div>
      <div class="fig net"><span v-if="!inline" class="arrow" aria-hidden="true">↑</span><span v-if="!inline" class="k word">{{ t('metric.short.up') }}</span><span class="v">{{ speed(s.state.net_out_speed) }}</span><span v-if="!inline" class="k sum" :title="t('server.total_up')">{{ bytes(s.state.net_out) }}</span></div>
      <div class="fig net"><span v-if="!inline" class="arrow" aria-hidden="true">↓</span><span v-if="!inline" class="k word">{{ t('metric.short.down') }}</span><span class="v">{{ speed(s.state.net_in_speed) }}</span><span v-if="!inline" class="k sum" :title="t('server.total_down')">{{ bytes(s.state.net_in) }}</span></div>
      <div v-if="inline" class="fig"><span class="v">{{ bytes(s.state.net_out) }}</span></div>
      <div v-if="inline" class="fig"><span class="v">{{ bytes(s.state.net_in) }}</span></div>
    </div>
    <p v-else class="gone">{{ gone }}</p>
  </router-link>
</template>

<style scoped>
.who { display: flex; align-items: center; gap: .5rem; min-width: 0; }
.name { font-weight: 600; font-size: max(12px, .9375rem); line-height: 1.25rem; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.figures { display: grid; }
.fig { min-width: 0; display: flex; flex-direction: column; gap: .1875rem; }
.k { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; }
.v { font-size: max(11px, .75rem); font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.meter { display: block; height: 3px; border-radius: 2px; background: var(--argus-none); overflow: hidden; }
.meter i { display: block; height: 100%; border-radius: 2px; background: var(--argus-up); transition: width .6s ease; }
.meter.warn i { background: var(--argus-warn); }
.meter.down i { background: var(--argus-down); }
.gone { margin: 0; font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); }

/* 卡片 */
.srv { height: auto; min-height: 4.25rem; padding: .625rem calc(1.25rem - 1px); display: grid; grid-template-columns: minmax(0, 1fr) auto; align-items: center; gap: .75rem; }
.srv .who { display: grid; grid-template-columns: auto minmax(0, 1fr); gap: .125rem .5rem; }
.about { grid-column: 2; display: flex; align-items: center; gap: .375rem; min-width: 0; min-height: 1.125rem; }
.about .k { overflow: hidden; text-overflow: ellipsis; }
.srv .name { font-size: max(12px, .875rem); }
.srv .figures { grid-template-columns: repeat(3, auto) repeat(2, max(4.125rem, 60px)); gap: .5rem; }
.arrow { display: none; font-size: max(11px, .75rem); line-height: max(.9375rem, 14px); color: var(--jus-color-global-neutrals-text-secondary); }
.near, .chip + .k, .brief { display: none; }
.cap em { font-style: normal; font-weight: 500; font-variant-numeric: tabular-nums; }
.srv .fig { gap: 0; }
.srv .k, .srv .v { line-height: max(.9375rem, 14px); }
.srv .meter { margin-top: .375rem; }
.srv .gone { text-align: right; }
.chip {
  display: inline-flex; align-items: center; gap: .25rem; height: 1.125rem; padding: 0 .375rem; border-radius: .3125rem; white-space: nowrap;
  font-size: max(11px, .6875rem); font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-secondary);
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 10%, transparent);
}
.chip.soon { color: color-mix(in srgb, var(--argus-warn) 45%, var(--jus-color-global-neutrals-text-primary)); background: color-mix(in srgb, var(--argus-warn) 20%, transparent); }
.chip.late { color: var(--jus-color-global-functional-error-text); background: color-mix(in srgb, var(--argus-down) 14%, transparent); }

/* 行：列宽与 ServersPage 里的表头一致（--cols） */
.line { display: grid; grid-template-columns: minmax(0, 1fr) var(--w); gap: 1rem; min-height: 3rem; }
.line .figures { grid-template-columns: var(--cols); gap: .875rem; align-items: center; }
.line .gone { text-align: right; }

/* 一半的宽度放不下名字加五列，就上下排 */
@media (max-width: 1699px) {
  .srv { grid-template-columns: minmax(0, 1fr); gap: .5rem; }
  .srv .who { display: flex; }
  .near { display: block; }
  .below { display: none; }
  .about { margin-left: auto; flex: none; }
  .srv .figures { grid-template-columns: repeat(3, minmax(0, 1fr)) repeat(2, max(4.25rem, 66px)); gap: .5rem; }
  .srv .gone { text-align: left; }
}
/* 列太窄，标题旁写不下规格：挪到进度条下面，与右边的累计同一行 */
@media (max-width: 979px) {
  .cap { display: contents; font-size: max(11px, .6875rem); }
  .cap em { order: 1; margin-top: .1875rem; font-size: max(11px, .6875rem); line-height: max(.9375rem, 14px); font-weight: 400; color: var(--jus-color-global-neutrals-text-secondary); }
}
/* 手机竖屏一行两张：名字、国旗与运行时间、三个占用率、再上下行各一行（速度在左，累计在右） */
@media (max-width: 767px) {
  .srv { min-height: 0; padding: .625rem .6875rem; border-radius: .875rem; align-content: start; gap: .4375rem; }
  .srv .who { display: grid; gap: .125rem .375rem; }
  .near { display: none; }
  .below { display: block; }
  .about { margin-left: 0; }
  .srv .figures { grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .4375rem .375rem; }
  .srv .fig.net { grid-column: 1 / -1; flex-direction: row; gap: .25rem; }
  .srv .fig.net + .fig.net { margin-top: -.3125rem; }
  .word { display: none; }
  .arrow { display: inline; }
  .sum { margin-left: auto; }
}
/* 半张卡放不下五列小数的宽度，占用率只写整数 */
@media (max-width: 374px), (min-width: 768px) and (max-width: 1699px) {
  .srv .full { display: none; }
  .srv .brief { display: inline; }
}
@media (max-width: 374px) {
  .srv { padding-inline: .5625rem; }
  .srv .name { font-size: .8125rem; }
  .srv .v { font-size: 11px; }
}
@media (prefers-reduced-motion: reduce) { .meter i { transition: none; } }
</style>
