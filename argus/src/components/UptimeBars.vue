<script setup lang="ts">
// 最近 30 天，一天一格（哪吒的服务条）。颜色 = 当天的可用率；没有探测的日子是空格，不是 100%。
// 悬停、点按或用方向键走到某一天，下面一行说出那天的数；读屏念总的可用率。

import { computed, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { live, type Day } from '@/api'
import { ms, uptime, when } from '@/format'

const props = defineProps<{ days: Day[]; latency?: boolean; /** 总览的小卡：首尾的字与条排在一行，说明浮在下方。 */ compact?: boolean }>()
const { t, locale } = useI18n()

const cells = computed(() => {
  const by = new Map(props.days.map((d) => [d[0], d]))
  return Array.from({ length: 30 }, (_, i) => {
    const d = by.get(29 - i)
    if (!d) return { level: '' as const, d: undefined, ago: 29 - i }
    const r = d[1] / (d[1] + d[2])
    return { level: r >= 0.99 ? 'up' : r >= 0.95 ? 'partial' : 'down', d, ago: 29 - i }
  })
})
const total = computed(() => props.days.reduce((s, d) => [s[0] + d[1], s[1] + d[2]], [0, 0]))
const label = computed(() => (props.days.length ? t('service.uptime_30', { v: uptime(total.value[0], total.value[1]) }) : t('service.no_data')))

const at = ref<number | null>(null)
const text = computed(() => {
  if (at.value === null) return ''
  const { d, ago } = cells.value[at.value]
  const day = when(live.now() - ago * 86_400, locale.value, { month: 'short', day: 'numeric' })
  if (!d) return `${day} · ${t('service.no_data')}`
  const parts = [day, uptime(d[1], d[2])]
  if (d[2]) parts.push(t('service.failed_n', { n: d[2] }, d[2]))
  if (props.latency && d[1]) parts.push(ms(d[3]))
  return parts.join(' · ')
})
function pick(e: PointerEvent) {
  const box = (e.currentTarget as HTMLElement).getBoundingClientRect()
  at.value = Math.min(29, Math.max(0, Math.floor(((e.clientX - box.left) / box.width) * 30)))
}
</script>

<template>
  <div class="wrap" :class="{ compact }">
    <span v-if="compact" class="end">{{ t('service.d30') }}</span>
    <span v-if="compact && text" class="bubble" :style="at! < 15 ? { left: 0 } : { right: 0 }">{{ text }}</span>
    <div class="days" :class="{ compact }" role="img" :aria-label="label" @pointermove="pick" @pointerdown="pick" @pointerleave="at = null">
      <i v-for="(c, i) in cells" :key="i" :class="[c.level, { on: at === i }]" />
    </div>
    <span v-if="compact" class="end">{{ t('service.today') }}</span>
    <div v-else class="scale">
      <template v-if="text"><span class="tip">{{ text }}</span></template>
      <template v-else><span>{{ t('service.days_ago_30') }}</span><span>{{ t('service.today') }}</span></template>
    </div>
  </div>
</template>

<style scoped>
.wrap { position: relative; }
.bubble {
  position: absolute; top: calc(100% + .25rem); z-index: 3; pointer-events: none; padding: .125rem .5rem; border-radius: .375rem; white-space: nowrap;
  font-size: max(11px, .75rem); line-height: 1.125rem; font-variant-numeric: tabular-nums;
  background: var(--jus-color-icarus-background); border: 1px solid var(--glass-border); box-shadow: var(--glass-shadow);
}
.days { display: flex; gap: 2px; height: .75rem; }
/* 条要小：它是一眼扫过的刻度，不是主角。可触的范围比看见的高 */
.wrap.compact { display: flex; align-items: center; gap: .5rem; }
.end { flex: none; font-size: max(11px, .6875rem); line-height: 1rem; color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; }
.days.compact { box-sizing: content-box; flex: 1; min-width: 0; height: .5rem; padding: .5rem 0; margin: -.5rem 0; }
.days.compact i { border-radius: 1px; }
.days i { flex: 1; border-radius: 2px; background: var(--argus-none); transition: transform .12s ease; }
.days i.up { background: var(--argus-up); }
.days i.partial { background: var(--argus-warn); }
.days i.down { background: var(--argus-down); }
.days i.on { transform: scaleY(1.18); }
.scale { display: flex; justify-content: space-between; margin-top: .375rem; min-height: 1rem; line-height: 1rem; font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); white-space: nowrap; }
.tip { color: var(--jus-color-global-neutrals-text-primary); font-variant-numeric: tabular-nums; overflow: hidden; text-overflow: ellipsis; }
/* 手机上一行两张卡，首尾的字让给条 */
@media (max-width: 767px) { .end { display: none; } .days.compact { gap: 1px; } }
</style>
