<script setup lang="ts">
// 地球：陆地是一格格的点，来过的国家点得更亮；圆点是城市，越大来得越多；弧线从城市飞向接待它的机器。
// 拖着转，按钮放大；没人碰就慢慢自转。看不见时、要求减少动态时，不画多余的帧。
// 陆地的点出自 Natural Earth（公有领域），每行一条纬线，写成“国家码 + 连着几个点”。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSessionStore } from '@/appearance'
import land from '@/land.txt?raw'
import { sunDirection } from '../solar'

export interface Mark { id: number; lat: number; lon: number; n: number; land: string; name: string; to: string[] }
const props = defineProps<{ marks: Mark[]; homes: { name: string; lat: number; lon: number }[]; lands: Map<string, number>; at: string; label: string }>()
const emit = defineEmits<{ pick: [string] }>()
const { t } = useI18n()
const look = useSessionStore()

type V = [number, number, number]
const RAD = Math.PI / 180
const spot = (lat: number, lon: number): V => [Math.cos(lat * RAD) * Math.sin(lon * RAD), Math.sin(lat * RAD), Math.cos(lat * RAD) * Math.cos(lon * RAD)]
const DOTS: { v: V; land: string }[] = land.trim().split('\n').flatMap((row, i, rows) => {
  const runs = [...row.matchAll(/([A-Z]{2}|-)(\d+)/g)].map((m) => [m[1], Number(m[2])] as const)
  const n = runs.reduce((a, r) => a + r[1], 0)
  let j = 0
  return runs.flatMap(([code, many]) => {
    const from = j
    j += many
    return code === '-' ? [] : Array.from({ length: many }, (_, k) => ({ v: spot(90 - ((i + 0.5) * 180) / rows.length, -180 + ((from + k + 0.5) * 360) / n), land: code }))
  })
})

const box = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const tip = ref<{ x: number; y: number; name: string; n: number } | null>(null)
const motion = matchMedia('(prefers-reduced-motion: reduce)')
let clock = 0
let [lon, lat, zoom] = [0, 18, 1]
let [w, h] = [0, 0]
let goal: { lon: number; lat: number } | null = null
let seen = false
let held = false
let rest = 0
let frame = 0
let last = 0
let color = { ink: '#000000', sea: '#ffffff', rim: '#e0ebfa', hue: '#257de0', home: '#2e9e5b', page: '#ffffff' }

const near = (d: number) => ((((d + 180) % 360) + 360) % 360) - 180
/** 四周留一圈给飞过地平线的弧线。 */
const radius = () => Math.min(w, h) * 0.43 * zoom

/** 转到眼前：z 是朝向人的那一面。 */
function turner() {
  const [cl, sl, cp, sp] = [Math.cos(lon * RAD), Math.sin(lon * RAD), Math.cos(lat * RAD), Math.sin(lat * RAD)]
  return ([x, y, z]: V): V => {
    const [x1, z1] = [x * cl - z * sl, x * sl + z * cl]
    return [x1, y * cp - z1 * sp, y * sp + z1 * cp]
  }
}

// 把投影后的太阳转到右边。晨昏处的等高度圈投影成一段椭圆，和左侧球缘围出夜面。
// 沿太阳高度分层过渡，避免放大时出现硬边，也不会改变点阵、标记和飞线的颜色。
const layers = 16
const twilight = Array.from({ length: layers }, (_, i) => {
  const t = 0.095 * Math.asin(2 * (i + 0.5) / layers - 1)
  return { t, length: Math.sqrt(1 - t * t) }
})
function shade(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, [x, y, z]: V) {
  const a = Math.hypot(x, y)
  const dark = look.theme === 'dark'
  g.save()
  g.translate(cx, cy)
  g.rotate(Math.atan2(-y, x))
  g.fillStyle = dark ? '#030919' : '#315b9c'
  g.globalAlpha = 1 - Math.pow(1 - (dark ? 0.55 : 0.18), 1 / twilight.length)
  for (const { t, length } of twilight) {
    const radius = r * length
    const path = new Path2D()
    if (Math.abs(t) < a) {
      const edge = Math.acos(t / a)
      const angle = Math.acos(Math.max(-1, Math.min(1, -z * t / (a * length))))
      if (z > 0) path.ellipse(a * t * r, 0, z * radius, radius, 0, Math.PI + angle, Math.PI - angle, true)
      else path.ellipse(a * t * r, 0, -z * radius, radius, 0, -angle, angle)
      path.arc(0, 0, r, edge, 2 * Math.PI - edge)
    } else {
      // 接近正午或午夜时，等高度圈可能完整地落在可见半球内，或完全不可见。
      if (t > 0) path.arc(0, 0, r, 0, 2 * Math.PI)
      if (t * z > 0) {
        path.moveTo(a * t * r + Math.abs(z) * radius, 0)
        path.ellipse(a * t * r, 0, Math.abs(z) * radius, radius, 0, 0, 2 * Math.PI)
      }
    }
    g.fill(path, 'evenodd')
  }
  g.restore()
}

function paint(now: number) {
  const el = canvas.value
  const g = el?.getContext('2d')
  if (!el || !g || !w || !h) return
  const dpr = Math.min(2, devicePixelRatio || 1)
  const width = Math.round(w * dpr), height = Math.round(h * dpr)
  if (el.width !== width || el.height !== height) [el.width, el.height] = [width, height]
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, w, h)
  const [cx, cy, r] = [w / 2, h / 2, radius()]
  const turn = turner()
  const sun = turn(sunDirection(Date.now()))
  const xy = (p: V, up = 1): [number, number] => [cx + p[0] * r * up, cy - p[1] * r * up]

  const glow = g.createRadialGradient(cx, cy, r * 0.92, cx, cy, r * 1.14)
  glow.addColorStop(0, tone(color.hue, 0.2))
  glow.addColorStop(1, tone(color.hue, 0))
  g.fillStyle = glow
  g.fillRect(0, 0, w, h)
  const ball = g.createRadialGradient(cx - r * 0.35, cy - r * 0.45, r * 0.1, cx, cy, r)
  ball.addColorStop(0, color.sea)
  ball.addColorStop(1, color.rim)
  g.fillStyle = ball
  g.beginPath()
  g.arc(cx, cy, r, 0, 7)
  g.fill()
  shade(g, cx, cy, r, sun)

  // 陆地：按国家来得多少分五档深浅，同一档一次画完
  const most = Math.max(1, ...props.lands.values())
  const levels = Array.from({ length: 6 }, () => new Path2D())
  const size = (r * 1.75) / 112
  for (const d of DOTS) {
    const p = turn(d.v)
    if (p[2] < 0.02) continue
    const [x, y] = xy(p)
    if (x < -4 || y < -4 || x > w + 4 || y > h + 4) continue
    const n = props.lands.get(d.land) ?? 0
    const level = props.at ? (d.land === props.at ? 5 : 0) : n ? 1 + Math.min(3, Math.floor(Math.sqrt(n / most) * 4)) : 0
    const s = size * (0.35 + 0.65 * p[2])
    levels[level].moveTo(x + s / 2, y)
    levels[level].arc(x, y, s / 2, 0, 7)
  }
  levels.forEach((path, i) => {
    g.fillStyle = i ? tone(color.hue, [0, 0.42, 0.56, 0.7, 0.85, 1][i]) : tone(color.ink, 0.2)
    g.fill(path)
  })

  // 弧线：多的在前，太多就只画最多的二十四个地方
  const homes = new Map(props.homes.map((x) => [x.name, spot(x.lat, x.lon)]))
  const rows = props.marks.filter((m) => !props.at || m.land === props.at)
  const top = Math.max(1, ...rows.map((m) => m.n))
  g.lineCap = 'round'
  rows.slice(0, 24).forEach((m, i) => {
    const a = spot(m.lat, m.lon)
    for (const name of m.to) {
      const b = homes.get(name)
      if (!b) continue
      const angle = Math.acos(Math.min(1, Math.max(-1, a[0] * b[0] + a[1] * b[1] + a[2] * b[2])))
      if (angle < 0.02) continue
      const along = (k: number) => {
        const [p, q] = [Math.sin((1 - k) * angle) / Math.sin(angle), Math.sin(k * angle) / Math.sin(angle)]
        const v = turn([a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q])
        const [x, y] = xy(v, 1 + Math.sin(Math.PI * k) * (0.03 + (0.2 * angle) / Math.PI))
        return { x, y, on: v[2] > 0 || Math.hypot(x - cx, y - cy) > r }
      }
      const draw = (from: number, to: number, alpha: number, wide: number) => {
        g.beginPath()
        let pen = false
        for (let s = 0; s <= 36; s++) {
          const p = along(from + ((to - from) * s) / 36)
          if (p.on) pen ? g.lineTo(p.x, p.y) : g.moveTo(p.x, p.y)
          pen = p.on
        }
        g.strokeStyle = tone(color.hue, alpha)
        g.lineWidth = wide
        g.stroke()
      }
      draw(0, 1, 0.3, 1 + Math.sqrt(m.n / top))
      if (motion.matches) continue
      const k = ((now / 2600 + i * 0.381) % 1) * 1.25
      draw(Math.max(0, k - 0.22), Math.min(1, k), 0.95, 1.6 + Math.sqrt(m.n / top))
    }
  })

  const written: [number, number, number][] = []
  const write = (text: string, x: number, y: number, weight: number) => {
    g.font = `${weight} 11px ${getComputedStyle(document.body).fontFamily}`
    const half = g.measureText(text).width / 2
    if (written.some(([a, b, c]) => Math.abs(a - x) < c + half + 6 && Math.abs(b - y) < 14)) return
    written.push([x, y, half])
    g.textAlign = 'center'
    g.lineWidth = 3
    g.lineJoin = 'round'
    g.strokeStyle = tone(color.page, 0.85)
    g.strokeText(text, x, y)
    g.fillStyle = color.ink
    g.fillText(text, x, y)
  }
  spots = []
  for (const m of [...rows].reverse()) {
    const p = turn(spot(m.lat, m.lon))
    if (p[2] < 0.03) continue
    const [x, y] = xy(p)
    const s = 2.5 + Math.sqrt(m.n / top) * 7
    spots.unshift({ x, y, r: s, m })
    g.beginPath()
    g.arc(x, y, s + 3, 0, 7)
    g.fillStyle = tone(color.hue, 0.22)
    g.fill()
    g.beginPath()
    g.arc(x, y, s, 0, 7)
    g.fillStyle = color.hue
    g.fill()
    g.lineWidth = 1.25
    g.strokeStyle = color.page
    g.stroke()
  }
  for (const x of props.homes) {
    const p = turn(spot(x.lat, x.lon))
    if (p[2] < 0.03) continue
    const [px, py] = xy(p)
    g.beginPath()
    g.arc(px, py, 5, 0, 2 * Math.PI)
    g.fillStyle = color.home
    g.fill()
    g.lineWidth = 1.5
    g.strokeStyle = color.page
    g.stroke()
    write(x.name, px, py - 11, 600)
  }
  for (const s of spots.slice(0, props.at ? 12 : 6)) write(s.m.name, s.x, s.y + s.r + 14, 500)
}
let spots: { x: number; y: number; r: number; m: Mark }[] = []
/** 颜色都写成 #rrggbb：渐变里用 transparent 会混进一层灰。 */
const tone = (c: string, a: number) => `rgb(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16)).join(' ')} / ${a})`

function loop(now: number) {
  frame = 0
  if (!seen || document.hidden) return
  const still = motion.matches
  const dt = Math.max(0, Math.min(60, now - last || 16))
  last = now
  if (goal) {
    const k = still ? 1 : 1 - Math.exp(-dt / 160)
    lon += near(goal.lon - lon) * k
    lat += (goal.lat - lat) * k
    if (Math.abs(near(goal.lon - lon)) + Math.abs(goal.lat - lat) < 0.2) goal = null
  } else if (!still && !held && !tip.value && !props.at && now > rest) lon = near(lon + dt * 0.004)
  paint(now)
  if (!still || goal) wake()
}
function wake() {
  if (seen && !document.hidden && w && h && !frame) frame = requestAnimationFrame(loop)
}

/** 静止模式也要校准太阳；不可见时取消计时，恢复时立即以当前时间重绘。 */
function syncClock() {
  cancelAnimationFrame(frame)
  frame = 0
  window.clearInterval(clock)
  clock = 0
  if (!seen || document.hidden) return
  last = performance.now()
  if (motion.matches) clock = window.setInterval(wake, 30_000)
  wake()
}

function colors() {
  const dark = look.theme === 'dark'
  color = { ink: dark ? '#f2f4f8' : '#1b2130', sea: dark ? '#141a26' : '#fbfcff', rim: dark ? '#1b2a42' : '#dfebfb', hue: dark ? '#4a9df5' : '#257de0', home: getComputedStyle(document.documentElement).getPropertyValue('--argus-up').trim(), page: dark ? '#10141d' : '#ffffff' }
  wake()
}

// ── 手
const down = new Map<number, [number, number]>()
let moved = 0
function press(e: PointerEvent) {
  down.set(e.pointerId, [e.offsetX, e.offsetY])
  held = true
  moved = 0
  goal = null
  if (e.pointerType === 'mouse') canvas.value!.setPointerCapture(e.pointerId)
}
function move(e: PointerEvent) {
  const was = down.get(e.pointerId)
  if (!was) return hover(e)
  const [dx, dy] = [e.offsetX - was[0], e.offsetY - was[1]]
  if (down.size === 2) {
    const other = [...down].find(([id]) => id !== e.pointerId)![1]
    const [a, b] = [Math.hypot(was[0] - other[0], was[1] - other[1]), Math.hypot(e.offsetX - other[0], e.offsetY - other[1])]
    zoom = Math.min(6, Math.max(1, (zoom * b) / Math.max(1, a)))
  } else {
    const k = 1 / RAD / radius()
    lon = near(lon - dx * k)
    lat = Math.max(-80, Math.min(80, lat + dy * k))
  }
  moved += Math.abs(dx) + Math.abs(dy)
  down.set(e.pointerId, [e.offsetX, e.offsetY])
  tip.value = null
  wake()
}
function lift(e: PointerEvent) {
  if (down.delete(e.pointerId) && moved < 6 && e.type === 'pointerup') {
    const hit = find(e.offsetX, e.offsetY)
    emit('pick', hit && hit.m.land !== props.at ? hit.m.land : '')
  }
  held = down.size > 0
  rest = performance.now() + 4000
}
const find = (x: number, y: number) => spots.find((s) => Math.hypot(s.x - x, s.y - y) < Math.max(14, s.r + 5))
function hover(e: PointerEvent) {
  const s = e.pointerType === 'mouse' ? find(e.offsetX, e.offsetY) : undefined
  tip.value = s ? { x: s.x, y: s.y - s.r, name: s.m.name, n: s.m.n } : null
  canvas.value!.style.cursor = s ? 'pointer' : ''
}
function key(e: KeyboardEvent) {
  const by = { ArrowLeft: [-12, 0], ArrowRight: [12, 0], ArrowUp: [0, 12], ArrowDown: [0, -12] }[e.key]
  if (!by) return
  e.preventDefault()
  goal = { lon: lon + by[0], lat: Math.max(-80, Math.min(80, lat + by[1])) }
  rest = performance.now() + 4000
  wake()
}
function wheel(e: WheelEvent) {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  scale(Math.exp(-e.deltaY / 200))
}
function scale(by: number) {
  zoom = Math.min(6, Math.max(1, zoom * by))
  wake()
}
function face(list: { lat: number; lon: number; n: number }[]) {
  if (!list.length) return
  // 几个地方的“重心”，经度跨过 180° 也算得对
  const c = list.reduce((a, m) => spot(m.lat, m.lon).map((v, i) => a[i] + v * m.n) as V, [0, 0, 0] as V)
  goal = { lon: Math.atan2(c[0], c[2]) / RAD, lat: Math.max(-55, Math.min(55, Math.atan2(c[1], Math.hypot(c[0], c[2])) / RAD)) }
  wake()
}
function home() {
  zoom = 1
  face(props.homes.length ? props.homes.map((x) => ({ ...x, n: 1 })) : props.marks.slice(0, 1))
}

let ro: ResizeObserver | null = null
let io: IntersectionObserver | null = null
onMounted(() => {
  ro = new ResizeObserver(() => {
    if (!box.value) return
    w = box.value.clientWidth
    h = box.value.clientHeight
    wake()
  })
  ro.observe(box.value!)
  io = new IntersectionObserver(([e]) => {
    seen = e.isIntersecting && !!box.value
    syncClock()
  })
  io.observe(box.value!)
  document.addEventListener('visibilitychange', syncClock)
  motion.addEventListener('change', syncClock)
  colors()
  home()
  if (props.at) face(props.marks.filter((m) => m.land === props.at))
  if (goal) [lon, lat, goal] = [goal.lon, goal.lat, null]
})
onBeforeUnmount(() => {
  ro?.disconnect()
  io?.disconnect()
  document.removeEventListener('visibilitychange', syncClock)
  motion.removeEventListener('change', syncClock)
  seen = false
  syncClock()
})
watch(() => look.theme, colors)
watch(() => props.marks, wake)
watch(() => props.at, (at) => {
  tip.value = null
  rest = performance.now() + 4000
  if (at) face(props.marks.filter((m) => m.land === at))
  wake()
})
</script>

<template>
  <div ref="box" class="globe">
    <canvas ref="canvas" tabindex="0" role="img" :aria-label="label" @pointerdown="press" @pointermove="move" @pointerup="lift" @pointercancel="lift" @pointerleave="tip = null" @keydown="key" @wheel="wheel" />
    <div v-if="tip" class="tip" :style="{ left: `${tip.x}px`, top: `${tip.y}px` }"><b>{{ tip.name }}</b>{{ t('traffic.globe.times', { n: tip.n.toLocaleString() }) }}</div>
    <div class="zoom">
      <button type="button" :aria-label="t('traffic.zoom_out')" @click="scale(1 / 1.4)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg></button>
      <button type="button" :aria-label="t('traffic.zoom_fit')" @click="home"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" /></svg></button>
      <button type="button" :aria-label="t('traffic.zoom_in')" @click="scale(1.4)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10" /></svg></button>
    </div>
  </div>
</template>

<style scoped>
.globe { position: relative; min-width: 0; height: 520px; overflow: hidden; }
canvas { display: block; width: 100%; height: 100%; touch-action: pan-y; cursor: grab; user-select: none; }
canvas:active { cursor: grabbing; }
canvas:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -3px; border-radius: .75rem; }
.tip { position: absolute; transform: translate(-50%, calc(-100% - 8px)); padding: .375rem .625rem; border-radius: .5rem; pointer-events: none; white-space: nowrap; font-size: max(11px, .75rem); font-variant-numeric: tabular-nums; background: var(--jus-color-icarus-surface); box-shadow: 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers), 0 6px 18px rgb(0 0 0 / 16%); }
.tip b { margin-right: .5rem; }
.zoom { position: absolute; left: calc(1.25rem - 1px); bottom: 1rem; display: flex; border-radius: .5rem; box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers); background: color-mix(in srgb, var(--jus-color-icarus-surface) 85%, transparent); }
.zoom button { width: max(2rem, 32px); height: max(2rem, 32px); padding: 0; border: 0; background: none; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.zoom button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .5rem; }
.zoom svg { width: 1.125rem; height: 1.125rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 767px) { .globe { height: min(100vw, 420px); } .zoom { left: calc(1rem - 1px); } }
</style>
