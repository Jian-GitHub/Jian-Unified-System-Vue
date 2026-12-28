<script setup lang="ts">
// 请求从哪里来：上面一个地球，下面一个列表，国家一行，点开在原处接着列它的城市。
// 点开一国，地球转过去只亮它；列表不因此少一行。说不出国家的那几类排在每一页的最后。

import { computed, nextTick, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import Flag from '@/components/Flag.vue'
import Globe, { type Mark } from '@/components/Globe.vue'
import Paged from '@/components/Paged.vue'
import { size } from '@/components/Pager.vue'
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
type Row = { id: number; n: number; bad: number; to: Set<string>; city: string }
/** 每国一行，下面是它的城市；查不到城市的几处并成一条，加起来正好是这一国的数。 */
const ranked = computed(() => {
  const all = new Map<string, { code: string; name: string; n: number; bad: number; to: Set<string>; cities: Row[] }>()
  for (const r of rows.value) {
    if (!r.p) continue
    const c = all.get(r.p.country) ?? { code: r.p.country, name: r.land, n: 0, bad: 0, to: new Set<string>(), cities: [] }
    all.set(c.code, c)
    const same = r.city ? undefined : c.cities.find((x) => !x.city)
    if (!same) c.cities.push({ id: r.id, n: r.n, bad: r.bad, to: new Set(r.to), city: r.city })
    for (const x of same ? [c, same] : [c]) {
      x.n += r.n
      x.bad += r.bad
      r.to.forEach((v) => x.to.add(v))
    }
  }
  for (const c of all.values()) c.cities.sort((a, b) => b.n - a.n)
  return [...all.values()].sort((a, b) => b.n - a.n || a.code.localeCompare(b.code))
})
const lost = computed(() => rows.value.filter((r) => !r.p))
const lands = computed(() => new Map(ranked.value.map((r) => [r.code, r.n])))
const at = computed(() => (lands.value.has(props.at) ? props.at : ''))
const marks = computed<Mark[]>(() => rows.value.flatMap((r) => (r.p ? [{ id: r.id, lat: r.p.lat, lon: r.p.lon, n: r.n, land: r.p.country, name: r.name, to: [...r.to] }] : [])))
const part = (n: number, of: number) => errors(of ? n / of : 0)
const count = (n: number) => t('traffic.globe.times', { n: n.toLocaleString() })
const says = computed(() => t('traffic.globe.says', { n: total.value.toLocaleString(), m: ranked.value.length, top: ranked.value.slice(0, 3).map((r) => r.name).join(', ') || '—' }))

// ── 点开与收起；可以同时开着几个
const open = ref(new Set(props.at ? [props.at] : []))
const deep = (code: string) => ranked.value.find((r) => r.code === code)?.cities.some((c) => c.city) ?? false
function toggle(code: string) {
  const next = new Set(open.value)
  const on = deep(code) ? !next.delete(code) : at.value !== code
  if (on && deep(code)) next.add(code)
  open.value = next
  if (on || at.value === code) emit('update:at', on ? code : '')
}
const route = useRoute()
const router = useRouter()
/** 在地球上点的，列表翻到它那一页并展开，但不拽着页面走。 */
async function pick(code: string) {
  emit('update:at', code)
  if (!code) return
  if (deep(code)) open.value = new Set(open.value).add(code)
  await nextTick()
  const page = Math.floor(ranked.value.findIndex((r) => r.code === code) / size.value) + 1
  router.replace({ query: { ...route.query, 'p-places': page > 1 ? String(page) : undefined } })
}
</script>

<template>
  <p v-if="data.cloudflare?.problem" class="notice error trouble" role="status"><span>{{ t(`cloudflare.problem.${data.cloudflare.problem}`) }}</span><router-link v-if="data.cloudflare.problem !== 'unreachable'" class="link" to="/settings">{{ t('nav.settings') }}</router-link></p>
  <section class="list" :aria-label="t('traffic.view.globe')">
    <p v-if="!data.configured" class="list-empty">{{ t('traffic.globe.off') }}</p>
    <p v-else-if="!rows.length" class="list-empty">{{ t('traffic.globe.none') }}</p>
    <template v-else>
      <Globe :marks="marks" :homes="data.homes" :lands="lands" :at="at" :label="says" @pick="pick" />
      <div class="under">
        <div class="sum"><b>{{ total.toLocaleString() }}</b><span>{{ t('traffic.globe.sum', { m: ranked.length }) }}</span></div>
        <p class="key"><span><i class="from" />{{ t('traffic.globe.key_from') }}</span><span v-if="data.homes.length"><i class="home" />{{ t('traffic.globe.key_home') }}</span></p>
      </div>
    </template>
  </section>

  <section v-if="rows.length" class="section">
    <div class="section-head"><h2 class="section-title">{{ t('traffic.globe.places') }}</h2></div>
    <Paged v-slot="{ rows: page }" :items="ranked" name="places" :of="`${range}|${JSON.stringify(picked)}`">
      <div class="list">
        <template v-for="r in page" :key="r.code">
          <button type="button" class="row land" :class="{ at: r.code === at }" :aria-expanded="deep(r.code) ? open.has(r.code) : undefined" :aria-pressed="deep(r.code) ? undefined : r.code === at" @click="toggle(r.code)">
            <svg class="fold" :class="{ on: open.has(r.code), no: !deep(r.code) }" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" /></svg>
            <Flag :code="r.code" />
            <span class="row-main"><span class="row-title">{{ r.name }}</span><span class="row-sub">{{ [...r.to].sort().join(' · ') }}</span></span>
            <span class="row-end"><span class="much">{{ count(r.n) }}</span><small>{{ part(r.n, total) }}<span v-if="r.bad" class="bad"> · {{ t('traffic.globe.bad', { v: part(r.bad, r.n) }) }}</span></small></span>
          </button>
          <div v-if="deep(r.code)" class="cities" :class="{ on: open.has(r.code) }" :inert="!open.has(r.code)">
            <ul :aria-label="r.name">
              <li v-for="c in r.cities" :key="c.id" class="row">
                <span class="row-main"><span class="row-title">{{ c.city || t('traffic.globe.no_city') }}</span><span class="row-sub">{{ [...c.to].sort().join(' · ') }}</span></span>
                <span class="row-end"><span class="much">{{ count(c.n) }}</span><small>{{ part(c.n, total) }}<span v-if="c.bad" class="bad"> · {{ t('traffic.globe.bad', { v: part(c.bad, c.n) }) }}</span></small></span>
              </li>
            </ul>
          </div>
        </template>
        <div v-for="r in lost" :key="r.id" class="row lost">
          <span class="row-main"><span class="row-title">{{ r.name }}</span><span class="row-sub">{{ t(`traffic.globe.${LOST[r.id] ?? 'nowhere'}_why`) }}</span></span>
          <span class="row-end"><span class="much">{{ count(r.n) }}</span><small>{{ part(r.n, total) }}<span v-if="r.bad" class="bad"> · {{ t('traffic.globe.bad', { v: part(r.bad, r.n) }) }}</span></small></span>
        </div>
      </div>
    </Paged>
    <p class="foot">{{ t('traffic.globe.about') }}<template v-if="data.cloudflare"> {{ t('traffic.globe.estimate') }}</template><template v-if="data.partial"> {{ t('traffic.globe.partial') }}</template></p>
  </section>
</template>

<style scoped>
.trouble { margin: 0 0 1rem; }
.under { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: .25rem 1.25rem; padding: .875rem calc(1.25rem - 1px) 1rem; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.sum { display: flex; flex-wrap: wrap; align-items: baseline; gap: 0 .5rem; }
.sum b { font-size: 1.5rem; font-weight: 600; line-height: 1.2; letter-spacing: -.02em; font-variant-numeric: tabular-nums; }
.sum span, .key { font-size: max(11px, .8125rem); color: var(--jus-color-global-neutrals-text-secondary); }
.key { display: flex; flex-wrap: wrap; gap: .25rem .875rem; margin: 0; }
.key span { display: inline-flex; align-items: center; gap: .375rem; }
.key i { width: 8px; height: 8px; border-radius: 50%; background: var(--jus-color-global-icon-blue); }
.key .home { background: var(--argus-up); }

.row-main { display: block; }
.row-title, .row-sub { display: block; white-space: normal; overflow-wrap: anywhere; }
.land { width: 100%; border: 0; background: none; font: inherit; color: inherit; text-align: left; }
.land.at { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 9%, transparent); }
.fold { flex: none; width: .5rem; height: .875rem; fill: none; stroke: var(--jus-color-global-neutrals-text-secondary); stroke-width: 1.8; stroke-linecap: round; stroke-linejoin: round; transition: transform .22s ease; }
.fold.on { transform: rotate(90deg); }
.fold.no { visibility: hidden; }
/* 展开只把下面的行往下推，国家那一行自己不动 */
.cities { display: grid; grid-template-rows: 0fr; visibility: hidden; transition: grid-template-rows .22s ease, visibility .22s; background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 5%, transparent); }
.cities.on { grid-template-rows: 1fr; visibility: visible; }
.cities ul { min-height: 0; overflow: hidden; margin: 0; padding: 0; list-style: none; }
.cities .row { padding-block: .4375rem; padding-left: calc(1.25rem - 1px + var(--in)); }
.cities .row-title { font-size: max(12px, .875rem); line-height: 1.25rem; font-weight: 400; }
.lost { padding-left: calc(1.25rem - 1px + var(--in)); }
.list { --in: 3.375rem; }
/* 分隔线与名字对齐；行与行之间夹着城市，所以不靠相邻兄弟 */
.list > .row:not(:first-child)::before, .cities .row::before { content: ""; position: absolute; top: 0; right: 0; left: calc(1.25rem - 1px + var(--in)); height: .5px; background: var(--jus-color-global-neutrals-text-dividers); }
.much { font-size: max(12px, .875rem); font-weight: 600; font-variant-numeric: tabular-nums; }
.cities .much { font-weight: 500; }
.row-end small { font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; }
.foot { margin: .875rem 0 0; font-size: max(11px, .8125rem); line-height: 1.5; color: var(--jus-text-on-backdrop-secondary); }
@media (max-width: 767px) {
  .under { padding-inline: calc(1rem - 1px); }
  .list { --in: 2.875rem; }
  .list .row { gap: .625rem; }
  .row-sub { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .cities .row, .lost { padding-left: calc(1rem - 1px + var(--in)); }
  .list > .row:not(:first-child)::before, .cities .row::before { left: calc(1rem - 1px + var(--in)); }
}
/* 最窄的手机：右边只留次数与占比 */
@media (max-width: 374px) { .bad { display: none; } }
@media (prefers-reduced-motion: reduce) { .fold, .cities { transition: none; } }
</style>
