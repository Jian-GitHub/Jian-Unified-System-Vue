<script setup lang="ts">
// 延迟曲线，一个对象一条：服务器的“网络”页里一项服务一条，服务页里一个探测点一条。
// 每条下面的一枚按钮既是图例也是开关，写着平均延迟与失败率。最多同时画 8 条；颜色跟着对象走，关掉别的不会换色。

import { computed, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import LineChart from '@/components/LineChart.vue'
import { useSessionStore } from '@/appearance'
import { explain, get, live, type Latency, type Range } from '@/api'
import { SERIES } from '@/charts'
import { ms, percent } from '@/format'

const props = defineProps<{ query: string; by: 'service' | 'prober'; range: Exclude<Range, 'live'>; name: (id: number) => string | null }>()
const { t } = useI18n()
const look = useSessionStore()

const data = ref<Latency | null>(null)
const failure = ref('')
const now = ref(live.now())
/** 第几个色位给了谁；空位可以让给新打开的那条。 */
const slots = ref<(number | null)[]>([])

let turn = 0
async function load() {
  const mine = ++turn
  try {
    const d = await get<Latency>(`/services/latency?${props.query}&range=${props.range}`)
    if (mine !== turn) return
    data.value = d
    now.value = live.now()
    failure.value = ''
    if (!slots.value.length) slots.value = Array.from({ length: 8 }, (_, i) => rows.value[i]?.id ?? null)
  } catch (e) {
    if (mine === turn) failure.value = explain(e, t)
  }
}
onMounted(load)
watch(() => props.range, load)

const rows = computed(() =>
  (data.value?.series ?? [])
    .map((s) => {
      const id = s[props.by]
      const good = s.points.filter((p) => p[1] !== null)
      return {
        id,
        name: props.name(id),
        points: s.points.map((p) => [p[0], p[1]] as [number, number | null]),
        avg: good.length ? good.reduce((a, p) => a + p[1]!, 0) / good.length : null,
        loss: s.points.reduce((a, p) => a + p[2], 0) / Math.max(1, s.points.length),
      }
    })
    // 只画延迟有意义的（指标探测没有延迟）
    .filter((r): r is typeof r & { name: string } => r.name !== null),
)
const colors = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])
const lines = computed(() =>
  slots.value.flatMap((id, i) => {
    const r = rows.value.find((x) => x.id === id)
    return r ? [{ key: String(r.id), name: r.name, color: colors.value[i], points: r.points }] : []
  }),
)
const slotOf = (id: number) => slots.value.indexOf(id)
const full = computed(() => !slots.value.includes(null) || slots.value.every((id) => id !== null && rows.value.some((r) => r.id === id)))
function toggle(id: number) {
  const next = [...slots.value]
  const i = next.indexOf(id)
  if (i >= 0) next[i] = null
  else {
    const free = next.findIndex((x) => x === null || !rows.value.some((r) => r.id === x))
    if (free < 0) return
    next[free] = id
  }
  slots.value = next
}
const spanS = computed(() => ({ '1d': 86_400, '7d': 7 * 86_400, '30d': 30 * 86_400 })[props.range])
</script>

<template>
  <div class="list panel">
    <p v-if="failure" class="list-empty" role="alert">{{ failure }} <button type="button" class="link" @click="load">{{ t('common.retry') }}</button></p>
    <div v-else-if="!data" class="wait"><span class="skeleton" /></div>
    <p v-else-if="!rows.length" class="list-empty">{{ t(by === 'service' ? 'server.no_network' : 'service.no_latency') }}</p>
    <template v-else>
      <div class="legend">
        <button v-for="r in rows" :key="r.id" type="button" class="who" :class="{ off: slotOf(r.id) < 0 }" :aria-pressed="slotOf(r.id) >= 0"
                :disabled="slotOf(r.id) < 0 && full" @click="toggle(r.id)">
          <i :style="{ background: slotOf(r.id) >= 0 ? colors[slotOf(r.id)] : undefined }" />
          <span class="n">{{ r.name }}</span>
          <b>{{ r.avg === null ? '—' : ms(r.avg) }}</b>
          <span v-if="r.loss > 0" class="loss">{{ t('service.loss', { v: percent(r.loss * 100, r.loss < 0.001 ? 2 : 1) }) }}</span>
        </button>
      </div>
      <div class="plot">
        <LineChart :lines="lines" :from="now - spanS" :to="now" :step="data.step" :format="ms" :height="240" :label="t('service.latency')" />
      </div>
    </template>
  </div>
</template>

<style scoped>
.panel { overflow: visible; }
.wait { padding: 1.25rem calc(1.25rem - 1px); }
.wait .skeleton { height: 18rem; }
.legend { display: flex; flex-wrap: wrap; gap: .5rem; padding: 1rem calc(1.25rem - 1px) .25rem; }
.who {
  position: relative; display: inline-flex; align-items: center; gap: .4375rem; max-width: 100%; min-height: 2rem; padding: 0 .6875rem; border-radius: .5rem;
  border: 0; font: inherit; font-size: max(11px, .8125rem); color: inherit; cursor: pointer;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 9%, transparent);
}
.who::after { content: ""; position: absolute; inset: -4px 0; }
.who i { flex: none; width: .625rem; height: .625rem; border-radius: 2px; background: var(--argus-none); }
.who .n { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.who b { font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; }
.who .loss { color: var(--jus-color-global-functional-error-text); font-variant-numeric: tabular-nums; white-space: nowrap; }
.who.off { background: transparent; box-shadow: inset 0 0 0 1px var(--jus-color-global-neutrals-text-dividers); color: var(--jus-color-global-neutrals-text-secondary); }
.who:disabled { opacity: .5; cursor: default; }
.who:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.plot { padding: .75rem calc(1.25rem - 1px) 1rem; }
@media (max-width: 767px) {
  .legend { padding-inline: calc(1rem - 1px); }
  .plot { padding-inline: calc(1rem - 1px); }
}
</style>
