<script setup lang="ts">
// 时段选择：点时段名字弹出一块玻璃面板，直接跳到任意一个月、季度或年份，不用一格一格翻。
// 月（周也用它，跳到那个月的第一周）：上面切年，下面 4×3 的月份；季度：切年，下面 4 个季度；年：12 年一页。
// 没到的不能选；选中的是实心，现在所在的描成蓝字。点外面、按 Esc 或选完就收起；方向键在格子间移动。
// 发出的是所选时段第一天的日期（YYYY-MM-DD）。

import { computed, nextTick, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { month as monthName, tag } from '@/format'

const props = defineProps<{ at: string; mode: 'week' | 'month' | 'quarter' | 'year'; label: string; today: string }>()
const emit = defineEmits<{ pick: [string] }>()
const { t, locale } = useI18n()

const open = ref(false)
const page = ref(0) // 月、季度：年份；年：这一页的第一年
const root = ref<HTMLElement | null>(null)
const grid = ref<HTMLElement | null>(null)
const y = (s: string) => Number(s.slice(0, 4))
const firstOfPage = (year: number) => year - ((year - 1) % 12) // 2017–2028、2029–2040……
const reset = () => (page.value = props.mode === 'year' ? firstOfPage(y(props.at)) : y(props.at))

const cols = computed(() => (props.mode === 'quarter' ? 2 : props.mode === 'year' ? 3 : 4))
const cells = computed(() => {
  const now = props.today
  if (props.mode === 'year') {
    return Array.from({ length: 12 }, (_, i) => {
      const k = `${page.value + i}-01-01`
      return { k, label: String(page.value + i), future: k > now, on: y(props.at) === page.value + i, now: y(now) === page.value + i }
    })
  }
  if (props.mode === 'quarter') {
    const q = (s: string) => Math.floor((Number(s.slice(5, 7)) - 1) / 3)
    return Array.from({ length: 4 }, (_, i) => {
      const k = `${page.value}-${String(i * 3 + 1).padStart(2, '0')}-01`
      return { k, label: t('overview.quarter_short', { q: i + 1 }), future: k > now, on: y(props.at) === page.value && q(props.at) === i, now: y(now) === page.value && q(now) === i }
    })
  }
  return Array.from({ length: 12 }, (_, i) => {
    const ym = `${page.value}-${String(i + 1).padStart(2, '0')}`
    return { k: `${ym}-01`, label: monthName(ym, locale.value, true), future: `${ym}-01` > now, on: props.at.slice(0, 7) === ym, now: now.slice(0, 7) === ym }
  })
})
const head = computed(() => (props.mode === 'year' ? `${page.value} – ${page.value + 11}` : new Intl.DateTimeFormat(tag(locale.value), { year: 'numeric' }).format(new Date(page.value, 6, 1))))
const canNext = computed(() => (props.mode === 'year' ? page.value + 12 <= y(props.today) : page.value < y(props.today)))
const step = (d: number) => (page.value += d * (props.mode === 'year' ? 12 : 1))

async function toggle() {
  open.value = !open.value
  if (open.value) {
    reset()
    await nextTick()
    grid.value?.querySelector<HTMLButtonElement>('button.on, button.now')?.focus({ preventScroll: true })
  }
}
function pick(k: string) {
  emit('pick', k)
  open.value = false
}
function onDoc(e: Event) {
  if (open.value && root.value && !root.value.contains(e.target as Node)) open.value = false
}
function onKey(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') {
    open.value = false
    root.value?.querySelector<HTMLButtonElement>('.mp-label')?.focus()
    return
  }
  const moves: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -cols.value, ArrowDown: cols.value }
  if (!(e.key in moves)) return
  const buttons = [...(grid.value?.querySelectorAll<HTMLButtonElement>('button') ?? [])]
  const i = buttons.indexOf(document.activeElement as HTMLButtonElement)
  if (i < 0) return
  e.preventDefault()
  const j = i + moves[e.key]
  if (j >= 0 && j < buttons.length && !buttons[j].disabled) buttons[j].focus()
}
function listen(on: boolean) {
  const f = on ? document.addEventListener.bind(document) : document.removeEventListener.bind(document)
  f('pointerdown', onDoc, true)
  f('keydown', onKey)
}
watch(open, listen)
watch(() => props.mode, () => (open.value = false))
onBeforeUnmount(() => listen(false))
</script>

<template>
  <div ref="root" class="mp">
    <button type="button" class="mp-label" :aria-expanded="open" aria-haspopup="dialog" @click="toggle">
      <span aria-live="polite">{{ label }}</span>
      <svg viewBox="0 0 12 12" aria-hidden="true" :class="{ up: open }"><path d="M3 4.5 6 7.5l3-3" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </button>
    <Transition name="mp">
      <div v-if="open" class="mp-panel" role="dialog" :aria-label="t('overview.pick_period')">
        <div class="mp-year">
          <button type="button" class="icon-btn" :aria-label="t('common.previous')" @click="step(-1)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M12.5 4.5 7 10l5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
          <strong>{{ head }}</strong>
          <button type="button" class="icon-btn" :aria-label="t('common.next')" :disabled="!canNext" @click="step(1)">
            <svg viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5 13 10l-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </button>
        </div>
        <div ref="grid" class="mp-grid" :style="{ '--cols': cols }">
          <button v-for="c in cells" :key="c.k" type="button" :class="{ on: c.on, now: c.now }" :disabled="c.future" :aria-pressed="c.on" @click="pick(c.k)">{{ c.label }}</button>
        </div>
      </div>
    </Transition>
  </div>
</template>

<style scoped>
.mp { position: relative; }
.mp-label { display: inline-flex; align-items: center; gap: .375rem; border: 0; background: none; font: inherit; font-size: 1.0625rem; font-weight: 600; color: var(--jus-color-global-neutrals-text-primary); padding: .375rem .5rem; margin: 0 -.25rem; border-radius: .5rem; cursor: pointer; justify-content: center; font-variant-numeric: tabular-nums; min-height: 2.75rem; white-space: nowrap; }
.mp-label:hover { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 8%, transparent); }
.mp-label:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
.mp-label svg { width: .75rem; height: .75rem; color: var(--jus-color-global-neutrals-text-secondary); transition: transform .2s; flex: none; }
.mp-label svg.up { transform: rotate(180deg); }
.mp-panel {
  position: absolute; top: calc(100% + .375rem); left: 50%; transform: translateX(-50%); z-index: 20;
  width: 17.5rem; max-width: calc(100vw - 2.5rem); box-sizing: border-box; padding: .75rem; border-radius: 1rem;
  background: var(--glass-bg-strong); -webkit-backdrop-filter: blur(20px); backdrop-filter: blur(20px);
  border: 1px solid var(--glass-border); box-shadow: var(--glass-shadow);
}
.mp-year { display: flex; align-items: center; justify-content: space-between; margin-bottom: .5rem; }
.mp-year strong { font-size: 1rem; font-weight: 600; font-variant-numeric: tabular-nums; }
.mp-grid { display: grid; grid-template-columns: repeat(var(--cols), 1fr); gap: .375rem; }
.mp-grid button { border: 0; background: none; font: inherit; font-size: max(11px, .875rem); min-height: 2.75rem; border-radius: .625rem; color: var(--jus-color-global-neutrals-text-primary); cursor: pointer; font-variant-numeric: tabular-nums; }
.mp-grid button:hover:not(:disabled):not(.on) { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 10%, transparent); }
.mp-grid button.now:not(.on) { color: var(--jus-color-global-icon-blue); font-weight: 600; }
.mp-grid button.on { background: var(--jus-color-global-icon-blue); color: #fff; font-weight: 600; }
.mp-grid button:disabled { color: var(--jus-color-global-neutrals-text-placeholder); cursor: default; }
.mp-grid button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 1px; }
.mp-enter-active, .mp-leave-active { transition: transform .18s cubic-bezier(.3, .7, .4, 1); }
.mp-enter-active > *, .mp-leave-active > * { transition: opacity .18s; }
.mp-enter-from, .mp-leave-to { transform: translateX(-50%) translateY(-4px) scale(.98); }
.mp-enter-from > *, .mp-leave-to > * { opacity: 0; }
@media (prefers-reduced-motion: reduce) { .mp-enter-active, .mp-leave-active, .mp-label svg { transition: none; } }
</style>
