<script setup lang="ts">
// 整页就是一只钟。双击换明暗，三击进出全屏，长按换历法。
import { computed, onBeforeUnmount, onMounted, ref, watchEffect } from 'vue'
import { version } from '../package.json'
import FlipCard from './FlipCard.vue'
import { listen } from './gestures'
import { dateText, jus, localClock, timeText, two, type Calendar } from './time'

const url = new URL(location.href)
const local = localClock(url.searchParams.get('timezone'))

// ---- 历法：地址说了算（/jus、/utc），打开首页时用上次的 ----
const fromPath = url.pathname.match(/^\/(jus|utc)\/?$/i)?.[1].toLowerCase()
const calendar = ref<Calendar>((fromPath ?? localStorage.getItem('chronos.calendar')) === 'utc' ? 'utc' : 'jus')
watchEffect(() => {
  localStorage.setItem('chronos.calendar', calendar.value)
  history.replaceState(null, '', `/${calendar.value}${url.search}`)
})

// ---- 明暗：没选过就跟随系统 ----
const system = matchMedia('(prefers-color-scheme: dark)')
const systemDark = ref(system.matches)
const chosen = ref(localStorage.getItem('chronos.theme'))
const dark = computed(() => (chosen.value ? chosen.value === 'dark' : systemDark.value))
const followSystem = () => (systemDark.value = system.matches)
watchEffect(() => {
  document.documentElement.dataset.theme = dark.value ? 'dark' : 'light'
  document.querySelector('meta[name="theme-color"]')!.setAttribute('content', dark.value ? '#000000' : '#f2f2f7')
})

function switchTheme() {
  chosen.value = dark.value ? 'light' : 'dark'
  localStorage.setItem('chronos.theme', chosen.value)
}

function switchCalendar() {
  calendar.value = calendar.value === 'jus' ? 'utc' : 'jus'
}

// ---- 走时：每次都对准下一个整秒，不会越走越偏 ----
const now = ref(Date.now())
const moment = computed(() => (calendar.value === 'jus' ? jus : local)(now.value))
const groups = computed(() => [moment.value.hour, moment.value.minute, moment.value.second].map(two))
let ticking = 0
function tick() {
  clearTimeout(ticking)
  now.value = Date.now()
  if (!document.hidden) ticking = window.setTimeout(tick, 1000 - (now.value % 1000) + 5)
}

// ---- 全屏 ----
const canFullscreen = document.fullscreenEnabled
let lock: WakeLockSentinel | undefined

/** 鼠标停住 2.5 秒就藏起指针。 */
const awake = ref(false)
let resting = 0

function wake() {
  awake.value = true
  clearTimeout(resting)
  resting = window.setTimeout(() => (awake.value = false), 2500)
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen()
  else document.documentElement.requestFullscreen({ navigationUI: 'hide' }).catch(() => {})
}

/** 全屏时屏幕常亮；切到别的标签页系统会收回，回来再要一次。 */
async function keepScreenOn() {
  if (document.fullscreenElement && !document.hidden) lock = await navigator.wakeLock?.request('screen').catch(() => undefined)
  else await lock?.release()
}

function onVisible() {
  tick()
  keepScreenOn()
}

function onKey(e: KeyboardEvent) {
  if (e.metaKey || e.ctrlKey || e.altKey || e.repeat) return
  const key = e.key.toLowerCase()
  if (key === 'f' && canFullscreen) toggleFullscreen()
  else if (key === 'd') switchTheme()
  else if (key === 'j') switchCalendar()
}

const stage = ref<HTMLElement>()
let stopGestures = () => {}
onMounted(() => {
  // 与 Apollo 同一种写法：控制台里的一行版本信息
  console.info(
    '%c Chronos - Jian Unified System %c v' + version,
    'padding: 2px 6px; border-radius: 3px 0 0 3px; color: #fff; background: #FF6699; font-weight: bold;',
    'padding: 2px 6px; border-radius: 0 3px 3px 0; color: #fff; background: #FF9999; font-weight: bold;',
  )
  stopGestures = listen(stage.value!, {
    double: switchTheme,
    triple: canFullscreen ? toggleFullscreen : undefined,
    hold: switchCalendar,
  })
  tick()
  system.addEventListener('change', followSystem)
  document.addEventListener('visibilitychange', onVisible)
  document.addEventListener('fullscreenchange', keepScreenOn)
  addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  stopGestures()
  clearTimeout(ticking)
  clearTimeout(resting)
  system.removeEventListener('change', followSystem)
  document.removeEventListener('visibilitychange', onVisible)
  document.removeEventListener('fullscreenchange', keepScreenOn)
  removeEventListener('keydown', onKey)
})
</script>

<template>
  <main ref="stage" :class="{ awake }" @pointermove="$event.pointerType === 'mouse' && wake()">
    <p class="date">{{ dateText(moment) }}</p>
    <div class="clock" role="timer" :aria-label="timeText(moment)">
      <template v-for="(pair, i) in groups" :key="i">
        <i v-if="i" class="colon" aria-hidden="true" />
        <span class="pair" aria-hidden="true">
          <FlipCard :digit="pair[0]" />
          <FlipCard :digit="pair[1]" />
        </span>
      </template>
    </div>
  </main>
</template>
