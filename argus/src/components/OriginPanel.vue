<script setup lang="ts">
// 请求从哪里来：左边一个地球，右边按国家排名，下面是每个城市的明细。选一个国家，三处一起只看它。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import Flag from '@/components/Flag.vue'
import Globe, { type Mark } from '@/components/Globe.vue'
import Paged from '@/components/Paged.vue'
import type { Origins } from '@/api'
import { matches, type Picked } from '@/filter'
import { errors } from '@/flow'
import { regionName } from '@/format'

const props = defineProps<{ data: Origins; picked: Picked; at: string; range: string }>()
const emit = defineEmits<{ 'update:at': [string] }>()
const { t, locale } = useI18n()
const LOST: Record<number, string> = { [-1]: 'inside', [-2]: 'relayed', 0: 'nowhere' }

const rows = computed(() => {
  const keep = props.data.nodes.map((n) => matches(n, props.picked))
  const at = new Map(props.data.places.map((p) => [p.id, p]))
  const sum = new Map<number, { id: number; n: number; bad: number; to: Set<string> }>()
  for (const [who, place, n, bad] of props.data.hits) {
    if (!keep[who]) continue
    const s = sum.get(place) ?? { id: place, n: 0, bad: 0, to: new Set() }
    s.n += n
    s.bad += bad
    props.data.nodes[who].on.forEach((x) => s.to.add(x))
    sum.set(place, s)
  }
  return [...sum.values()].sort((a, b) => b.n - a.n || a.id - b.id).map((s) => {
    const p = at.get(s.id)
    const land = p ? regionName(p.country, locale.value) : ''
    const city = p ? (p.names[locale.value as 'zh'] ?? p.names.en ?? '') : ''
    return { ...s, p, land, city, name: p ? city || land : t(`traffic.globe.${LOST[s.id] ?? 'nowhere'}`) }
  })
})
const total = computed(() => rows.value.reduce((a, r) => a + r.n, 0))
const lands = computed(() => {
  const sum = new Map<string, number>()
  for (const r of rows.value) if (r.p) sum.set(r.p.country, (sum.get(r.p.country) ?? 0) + r.n)
  return sum
})
const ranked = computed(() => [...lands.value].sort((a, b) => b[1] - a[1]).map(([code, n]) => ({ code, n, name: regionName(code, locale.value) })))
const at = computed(() => (lands.value.has(props.at) ? props.at : ''))
const marks = computed<Mark[]>(() => rows.value.flatMap((r) => (r.p ? [{ id: r.id, lat: r.p.lat, lon: r.p.lon, n: r.n, land: r.p.country, name: r.name, to: [...r.to] }] : [])))
const shown = computed(() => (at.value ? rows.value.filter((r) => r.p?.country === at.value) : rows.value))
const part = (n: number, of: number) => errors(of ? n / of : 0)
const count = (n: number) => t('traffic.globe.times', { n: n.toLocaleString() })
const says = computed(() => t('traffic.globe.says', { n: total.value.toLocaleString(), m: ranked.value.length, top: ranked.value.slice(0, 3).map((r) => r.name).join(', ') || '—' }))
</script>

<template>
  <section class="list" :aria-label="t('traffic.view.globe')">
    <p v-if="!data.configured" class="list-empty">{{ t('traffic.globe.off') }}</p>
    <p v-else-if="!rows.length" class="list-empty">{{ t('traffic.globe.none') }}</p>
    <div v-else class="origin">
      <Globe :marks="marks" :homes="data.homes" :lands="lands" :at="at" :label="says" @pick="emit('update:at', $event)" />
      <aside class="side">
        <div class="sum"><b>{{ total.toLocaleString() }}</b><span>{{ t('traffic.globe.sum', { m: ranked.length }) }}</span></div>
        <div class="lands">
          <button v-for="r in ranked" :key="r.code" type="button" class="land" :aria-pressed="r.code === at" @click="emit('update:at', r.code === at ? '' : r.code)">
            <Flag :code="r.code" /><span class="name">{{ r.name }}</span><span class="n">{{ part(r.n, total) }}</span>
            <i :style="{ '--w': r.n / ranked[0].n }" />
          </button>
        </div>
        <p class="key">
          <span><i class="from" />{{ t('traffic.globe.key_from') }}</span>
          <span v-if="data.homes.length"><i class="home" />{{ t('traffic.globe.key_home') }}</span>
          <span><i class="daylight" />{{ t('traffic.globe.key_daylight') }}</span>
        </p>
      </aside>
    </div>
  </section>

  <section v-if="rows.length" class="section">
    <div class="section-head">
      <h2 class="section-title">{{ at ? regionName(at, locale) : t('traffic.globe.places') }}</h2>
      <button v-if="at" type="button" class="link" @click="emit('update:at', '')">{{ t('traffic.globe.all') }}</button>
    </div>
    <Paged v-slot="{ rows: page }" :items="shown" name="places" :of="`${at}|${range}|${JSON.stringify(picked)}`">
      <div class="list">
        <div v-for="r in page" :key="r.id" class="row">
          <Flag v-if="r.p" :code="r.p.country" /><i v-else class="dot" />
          <div class="row-main">
            <div class="row-title">{{ r.name }}</div>
            <div class="row-sub">{{ r.p ? [r.city ? r.land : t('traffic.globe.no_city'), [...r.to].join(', ')].filter(Boolean).join(' · ') : t(`traffic.globe.${LOST[r.id] ?? 'nowhere'}_why`) }}</div>
          </div>
          <div class="row-end"><span class="much">{{ count(r.n) }}</span><small>{{ part(r.n, total) }}{{ r.bad ? ` · ${t('traffic.globe.bad', { v: part(r.bad, r.n) })}` : '' }}</small></div>
        </div>
      </div>
    </Paged>
    <p class="foot">{{ t('traffic.globe.about') }}<template v-if="data.partial"> {{ t('traffic.globe.partial') }}</template></p>
  </section>
</template>

<style scoped>
.origin { display: grid; grid-template-columns: minmax(0, 1fr) 17rem; }
.side { box-sizing: border-box; height: 520px; padding: 1.125rem 0 1rem; border-left: .5px solid var(--jus-color-global-neutrals-text-dividers); display: flex; flex-direction: column; gap: .75rem; }
.sum { padding: 0 calc(1.25rem - 1px); display: flex; flex-direction: column; }
.sum b { font-size: 1.75rem; font-weight: 600; line-height: 1.2; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.sum span, .key { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.lands { flex: 1; min-height: 0; overflow-y: auto; scrollbar-width: thin; }
.land { position: relative; display: flex; align-items: center; gap: .5rem; width: 100%; min-height: 36px; padding: 0 calc(1.25rem - 1px); border: 0; background: none; font: inherit; font-size: max(12px, .8125rem); color: inherit; text-align: left; cursor: pointer; }
.land:hover { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 7%, transparent); }
.land[aria-pressed="true"] { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 14%, transparent); font-weight: 600; }
.land:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .5rem; }
.land .name { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.land .n { font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-secondary); }
.land > i { position: absolute; left: calc(1.25rem - 1px); bottom: 2px; width: calc((100% - 2.5rem) * var(--w)); height: 2px; border-radius: 1px; background: var(--jus-color-global-icon-blue); opacity: .55; }
.key { display: flex; flex-wrap: wrap; gap: .25rem .875rem; margin: 0; padding: 0 calc(1.25rem - 1px); }
.key span { display: inline-flex; align-items: center; gap: .375rem; }
.key i { width: 8px; height: 8px; border-radius: 50%; background: var(--jus-color-global-icon-blue); }
.key .home { border-radius: 1px; transform: rotate(45deg); background: #f47230; }
.key .daylight { width: 11px; height: 11px; background: linear-gradient(115deg, #f4f8ff 30%, #8caace 70%); box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers); }
[data-theme="dark"] .key .daylight { background: linear-gradient(115deg, #436088 30%, #0e1729 70%); }
.row-title, .row-sub { white-space: normal; overflow-wrap: anywhere; }
/* 没有国旗的那几行，名字也要对齐 */
.row > .dot { margin-inline: .3125rem; }
.much { font-size: max(12px, .875rem); font-weight: 600; font-variant-numeric: tabular-nums; }
.row-end small { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.foot { margin: .875rem 0 0; font-size: max(11px, .8125rem); line-height: 1.5; color: var(--jus-text-on-backdrop-secondary); }
@media (max-width: 767px) {
  .origin { grid-template-columns: minmax(0, 1fr); }
  .side { height: auto; border-left: 0; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
  .lands { max-height: 13.75rem; }
  .sum, .land, .key { padding-inline: calc(1rem - 1px); }
  .land { min-height: 44px; }
  .land > i { left: calc(1rem - 1px); width: calc((100% - 2rem) * var(--w)); }
}
</style>
