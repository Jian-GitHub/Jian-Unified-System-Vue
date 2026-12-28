<script setup lang="ts">
// 星系图：每个点是一颗星，连得越多越大，力学布局让互相来往的自己聚到一起。
// 点一颗：找它的线是蓝的，它找的线是橙的，够不着的都暗下去；右边（窄屏在下面）列出这些邻居。拖得动、缩放得了。

import { forceCollide, forceLink, forceManyBody, forceSimulation, forceX, forceY, type Simulation, type SimulationNodeDatum } from 'd3-force'
import { drag as dragging } from 'd3-drag'
import { select } from 'd3-selection'
import { zoom as zooming, zoomIdentity, type ZoomBehavior } from 'd3-zoom'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, shallowRef, triggerRef, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import Segmented from '@/components/Segmented.vue'
import { useSessionStore } from '@/appearance'
import type { FlowEdge, FlowNode } from '@/api'
import { SERIES } from '@/charts'
import { reach } from '@/filter'
import { edgeLink, healthOf, nodeLink, nodeName, plainTcp, rate } from '@/flow'
import { speed } from '@/format'

const props = defineProps<{ nodes: FlowNode[]; edges: FlowEdge[]; range: string; at: string; depth: string }>()
const emit = defineEmits<{ 'update:at': [string]; 'update:depth': [string] }>()
const { t } = useI18n()
const look = useSessionStore()

type Star = SimulationNodeDatum & { id: string; r: number; x: number; y: number }
const H = 520
const box = ref<HTMLElement | null>(null)
const svg = ref<SVGSVGElement | null>(null)
const width = ref(0)
const view = ref({ x: 0, y: 0, k: 1 })
const stars = shallowRef<Star[]>([])
let sim: Simulation<Star, undefined> | null = null
let zoomer: ZoomBehavior<SVGSVGElement, unknown> | null = null
let ro: ResizeObserver | null = null

const lines = computed(() => props.edges.filter((e) => e.from !== e.to))
const degree = computed(() => {
  const peers = new Map<string, Set<string>>()
  for (const e of lines.value) {
    peers.set(e.from, (peers.get(e.from) ?? new Set()).add(e.to))
    peers.set(e.to, (peers.get(e.to) ?? new Set()).add(e.from))
  }
  return peers
})
const info = computed(() => new Map(props.nodes.map((n) => [n.id, n])))
const place = computed(() => new Map(stars.value.map((s) => [s.id, s])))
const still = matchMedia('(prefers-reduced-motion: reduce)').matches

// 只有点与线变了才重新布局；已经在的星从原地出发，刷新读数时一动不动
const shape = computed(() => `${props.nodes.map((n) => n.id).join()}|${lines.value.map((e) => `${e.from}>${e.to}`).join()}`)
function settle() {
  const old = place.value
  const all = props.nodes.map((n, i): Star => {
    const r = 6 + Math.sqrt(degree.value.get(n.id)?.size ?? 0) * 4
    const was = old.get(n.id)
    // 从一圈螺旋出发，同样的图每次排成同样的样子
    return { id: n.id, r, x: was?.x ?? Math.cos(i * 2.4) * 18 * Math.sqrt(i + 1), y: was?.y ?? Math.sin(i * 2.4) * 18 * Math.sqrt(i + 1) }
  })
  sim?.stop()
  const wide = Math.min(1.6, Math.max(0.7, width.value / H))
  sim = forceSimulation(all)
    .force('charge', forceManyBody<Star>().strength(-340).distanceMax(420))
    .force('link', forceLink<Star, { source: string; target: string }>(lines.value.map((e) => ({ source: e.from, target: e.to }))).id((s) => s.id).distance(84).strength(0.5))
    .force('apart', forceCollide<Star>((s) => s.r + 20))
    .force('x', forceX<Star>().strength(0.06 / wide))
    .force('y', forceY<Star>().strength(0.06 * wide))
    .stop()
  sim.tick(still || old.size ? 300 : 40)
  stars.value = all
  nextTick(() => {
    grip()
    fit(false)
  })
  if (!still && !old.size) sim.on('tick', () => { triggerRef(stars); if (!touched) fit(false) }).alphaDecay(0.045).restart()
  else sim.on('tick', () => triggerRef(stars))
}

let touched = false
function fit(smooth = true) {
  const ids = near.value
  const some = stars.value.filter((s) => !ids || ids.has(s.id))
  if (!some.length || !svg.value || !zoomer) return
  // 名字写在星星下面，四周各留出它的位置
  const [l, r] = [Math.min(...some.map((s) => s.x - 62)), Math.max(...some.map((s) => s.x + 62))]
  const [u, d] = [Math.min(...some.map((s) => s.y - s.r - 14)), Math.max(...some.map((s) => s.y + s.r + 30))]
  // 底下留一条给缩放按钮
  const h = H - 48
  const k = Math.min(1.5, Math.max(0.25, Math.min(width.value / (r - l), h / (d - u))))
  const to = zoomIdentity.translate(width.value / 2 - ((l + r) / 2) * k, h / 2 - ((u + d) / 2) * k).scale(k)
  const target = select(svg.value)
  auto = true
  zoomer.transform(target, to)
  auto = false
  gliding.value = smooth && !still
}
let auto = false
const gliding = ref(false)
const scale = (by: number) => svg.value && zoomer && (touched = true, (gliding.value = !still), zoomer.scaleBy(select(svg.value), by))

/** 拖星星。点击仍归点击：没挪动就不算拖。 */
function grip() {
  select(svg.value!).selectAll<SVGGElement, unknown>('g.star').call(
    dragging<SVGGElement, unknown>()
      .clickDistance(5)
      .subject(() => place.value.get(holding) ?? { x: 0, y: 0 })
      .on('start', () => (touched = true, sim?.alphaTarget(0.25).restart()))
      .on('drag', (e) => {
        const s = place.value.get(holding)
        if (s) [s.fx, s.fy] = [e.x, e.y]
      })
      .on('end', () => {
        sim?.alphaTarget(0)
        const s = place.value.get(holding)
        if (s) s.fx = s.fy = null
      }),
  )
}
let holding = ''

onMounted(() => {
  zoomer = zooming<SVGSVGElement, unknown>()
    .scaleExtent([0.25, 3])
    // 光滚轮留给页面滚动，Ctrl/⌘ 加滚轮才缩放；手指单点拖动交给页面，两指才归图
    .filter((e: Event) => {
      if (e.type === 'wheel') return (e as WheelEvent).ctrlKey || (e as WheelEvent).metaKey
      if (e.type.startsWith('touch')) return (e as TouchEvent).touches.length > 1 || view.value.k > 1
      return !(e as MouseEvent).button && !(e.target as Element).closest('g.star')
    })
    .on('start', () => !auto && ((touched = true), (gliding.value = false)))
    .on('zoom', (e) => (view.value = { x: e.transform.x, y: e.transform.y, k: e.transform.k }))
  select(svg.value!).call(zoomer).on('dblclick.zoom', null)
  ro = new ResizeObserver(() => {
    const first = !width.value
    width.value = box.value!.clientWidth
    if (first) settle()
    else if (!touched) nextTick(() => fit(false))
  })
  ro.observe(box.value!)
})
onBeforeUnmount(() => {
  ro?.disconnect()
  sim?.stop()
})
watch(shape, () => width.value && settle())

// ── 选中的那一颗
const chosen = computed(() => (props.at && info.value.has(props.at) ? props.at : ''))
const near = computed(() => (chosen.value ? reach(lines.value, chosen.value, Number(props.depth)) : null))
const over = ref('')
const lit = computed(() => near.value ?? (over.value ? reach(lines.value, over.value, 1) : null))
function choose(id: string) {
  touched = false
  over.value = ''
  emit('update:at', id === chosen.value ? '' : id)
}
watch(() => [chosen.value, props.depth], () => nextTick(() => fit()))

const spaces = computed(() => {
  const count = new Map<string, number>()
  for (const n of props.nodes) if (n.ns) count.set(n.ns, (count.get(n.ns) ?? 0) + 1)
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([ns]) => ns)
})
const palette = computed(() => SERIES[look.theme === 'dark' ? 'dark' : 'light'])
const tint = (ns: string) => palette.value[spaces.value.indexOf(ns)] ?? 'var(--jus-color-global-neutrals-text-secondary)'

const most = computed(() => Math.max(1e-9, ...lines.value.map((e) => e.rps)))
const drawn = computed(() => {
  const focus = chosen.value || over.value
  return lines.value.flatMap((e) => {
    const [a, b] = [place.value.get(e.from), place.value.get(e.to)]
    if (!a || !b) return []
    const [dx, dy] = [b.x - a.x, b.y - a.y]
    const far = Math.hypot(dx, dy) || 1
    // 来回两条线各往一边弯，不叠在一起
    const bow = lines.value.some((o) => o.from === e.to && o.to === e.from) ? 14 : 0
    const [mx, my] = [(a.x + b.x) / 2 - (dy / far) * bow, (a.y + b.y) / 2 + (dx / far) * bow]
    const cut = (s: Star, gap: number) => {
      const l = Math.hypot(mx - s.x, my - s.y) || 1
      return `${(s.x + ((mx - s.x) / l) * (s.r + gap)).toFixed(1)},${(s.y + ((my - s.y) / l) * (s.r + gap)).toFixed(1)}`
    }
    const way = !focus ? '' : e.to === focus ? 'in' : e.from === focus ? 'out' : ''
    const on = !lit.value || (lit.value.has(e.from) && lit.value.has(e.to))
    return [{ key: `${e.from}>${e.to}`, d: `M${cut(a, 2)}Q${mx.toFixed(1)},${my.toFixed(1)} ${cut(b, 6)}`, way, on, w: 1 + Math.sqrt(e.rps / most.value) * 2 }]
  })
})
const dots = computed(() => stars.value.flatMap((s) => {
  const n = info.value.get(s.id)
  return n ? [{ ...s, n, name: nodeName(n, t), on: !lit.value || lit.value.has(s.id), bad: ['down', 'partial'].includes(healthOf(n) ?? '') ? n.health : '' }] : []
}))

const much = (e: FlowEdge) => (plainTcp(e) ? speed(e.bytes) : rate(e.rps, t))
const lists = computed(() => {
  if (!chosen.value) return []
  const side = (k: 'in' | 'out') => {
    const [here, there] = k === 'in' ? (['to', 'from'] as const) : (['from', 'to'] as const)
    return lines.value.filter((e) => e[here] === chosen.value).sort((a, b) => b.rps - a.rps || b.bytes - a.bytes).map((e) => ({ e, id: e[there], name: nodeName(info.value.get(e[there]) ?? { kind: 'workload', name: e[there] }, t) }))
  }
  return [{ k: 'in', rows: side('in') }, { k: 'out', rows: side('out') }] as const
})
const top = computed(() => [...props.nodes].sort((a, b) => (degree.value.get(b.id)?.size ?? 0) - (degree.value.get(a.id)?.size ?? 0)).slice(0, 8))
const depths = computed(() => ['1', '2'].map((v) => ({ value: v, label: t(`traffic.orbit.depth_${v}`) })))
</script>

<template>
  <div class="orbit">
    <div ref="box" class="sky">
      <svg ref="svg" :width="width" :height="H" role="group" :aria-label="t('traffic.view.orbit')" @click.self="chosen && choose(chosen)">
        <defs>
          <marker v-for="k in ['', 'in', 'out']" :id="`orbit-${k || 'any'}`" :key="k" viewBox="0 0 8 8" refX="6" refY="4" markerWidth="7" markerHeight="7" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8Z" :class="k || 'any'" /></marker>
        </defs>
        <g :class="{ gliding }" :style="{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})` }" @transitionend="gliding = false">
          <path v-for="e in drawn" :key="e.key" :d="e.d" class="line" :class="[e.way || 'any', { off: !e.on }]" :stroke-width="e.w" :marker-end="`url(#orbit-${e.way || 'any'})`" />
          <g v-for="s in dots" :key="s.id" class="star" :class="{ off: !s.on, chosen: s.id === chosen }" :transform="`translate(${s.x.toFixed(1)},${s.y.toFixed(1)})`" tabindex="0" role="button"
             :aria-label="s.name" :aria-pressed="s.id === chosen" @pointerdown="holding = s.id" @mousedown="holding = s.id" @touchstart.passive="holding = s.id" @click="choose(s.id)" @keydown.enter="choose(s.id)" @keydown.space.prevent="choose(s.id)"
             @pointerenter="over = s.id" @pointerleave="over = ''">
            <circle class="hit" :r="Math.max(22, s.r + 6)" />
            <circle class="halo" :r="s.r + 7" :style="{ fill: tint(s.n.ns) }" />
            <circle class="core" :r="s.r" :style="{ fill: tint(s.n.ns) }" />
            <circle v-if="s.bad" class="bad" :class="s.bad" :cx="s.r * 0.75" :cy="-s.r * 0.75" r="4.5" />
            <text :y="s.r + 14">{{ s.name.length > 22 ? `${s.name.slice(0, 21)}…` : s.name }}</text>
          </g>
        </g>
      </svg>
      <div class="zoom">
        <button type="button" :aria-label="t('traffic.zoom_out')" @click="scale(0.8)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg></button>
        <button type="button" :aria-label="t('traffic.zoom_fit')" @click="fit()"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" /></svg></button>
        <button type="button" :aria-label="t('traffic.zoom_in')" @click="scale(1.25)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10" /></svg></button>
      </div>
    </div>

    <aside class="side">
      <template v-if="chosen">
        <div class="who">
          <div class="names"><b>{{ nodeName(info.get(chosen)!, t) }}</b><small>{{ info.get(chosen)!.ns || t(`traffic.kind.${info.get(chosen)!.kind}`) }}</small></div>
          <button type="button" class="close" :aria-label="t('traffic.orbit.clear')" @click="choose(chosen)"><svg viewBox="0 0 14 14" aria-hidden="true"><path d="M2 2l10 10M12 2 2 12" /></svg></button>
        </div>
        <Segmented :model-value="depth" :options="depths" :label="t('traffic.orbit.depth')" @update:model-value="emit('update:depth', $event)" />
        <div v-for="l in lists" :key="l.k" class="peers">
          <h3><i :class="l.k" />{{ t(l.k === 'in' ? 'traffic.inbound' : 'traffic.outbound') }}<span>{{ l.rows.length }}</span></h3>
          <div v-for="r in l.rows" :key="r.id" class="peer">
            <button type="button" @click="choose(r.id)">{{ r.name }}</button>
            <router-link :to="edgeLink(r.e, range)" class="link">{{ much(r.e) }}</router-link>
          </div>
          <p v-if="!l.rows.length">{{ t('traffic.orbit.nobody') }}</p>
        </div>
        <router-link class="btn more" :to="nodeLink(chosen, range)">{{ t('traffic.orbit.detail') }}</router-link>
      </template>
      <template v-else>
        <p class="hint">{{ t('traffic.orbit.hint') }}</p>
        <div class="peers">
          <h3>{{ t('traffic.orbit.most') }}</h3>
          <div v-for="n in top" :key="n.id" class="peer"><button type="button" @click="choose(n.id)">{{ nodeName(n, t) }}</button><span>{{ degree.get(n.id)?.size ?? 0 }}</span></div>
        </div>
      </template>
      <div v-if="spaces.length > 1" class="key"><span v-for="s in spaces.slice(0, 8)" :key="s"><i :style="{ background: tint(s) }" />{{ s }}</span><span v-if="spaces.length > 8"><i class="rest" />{{ t('traffic.orbit.rest') }}</span></div>
    </aside>
  </div>
</template>

<style scoped>
.orbit { display: grid; grid-template-columns: minmax(0, 1fr) 17rem; }
.sky { position: relative; min-width: 0; height: 520px; overflow: hidden; }
.sky > svg { display: block; touch-action: pan-y; cursor: grab; }
.gliding { transition: transform .45s cubic-bezier(.3, .7, .2, 1); }
.line { fill: none; stroke: var(--jus-color-global-neutrals-text-secondary); stroke-opacity: .4; transition: stroke-opacity .2s ease; }
.line.in { stroke: var(--jus-color-global-icon-blue); stroke-opacity: .95; }
.line.out { stroke: var(--orbit-out); stroke-opacity: .95; }
.line.off { stroke-opacity: .07; }
.orbit { --orbit-out: #f47230; }
marker .any { fill: var(--jus-color-global-neutrals-text-secondary); }
marker .in { fill: var(--jus-color-global-icon-blue); }
marker .out { fill: var(--orbit-out); }
.star { cursor: pointer; outline: none; transition: opacity .2s ease; }
.star.off { opacity: .16; }
.hit { fill: transparent; }
.halo { opacity: .14; transition: opacity .2s ease; }
.star:hover .halo, .star.chosen .halo { opacity: .38; }
.core { stroke: var(--jus-color-icarus-surface); stroke-width: 1.5; }
.star:focus-visible .core { stroke: var(--jus-color-global-icon-blue); stroke-width: 3; }
.bad { stroke: var(--jus-color-icarus-surface); stroke-width: 1.5; fill: var(--argus-warn); }
.bad.down { fill: var(--argus-down); }
.star text { font-size: 11px; text-anchor: middle; fill: var(--jus-color-global-neutrals-text-primary); paint-order: stroke; stroke: var(--jus-color-icarus-surface); stroke-width: 3px; stroke-linejoin: round; user-select: none; }
.star.chosen text { font-weight: 700; }

.zoom { position: absolute; left: calc(1.25rem - 1px); bottom: 1rem; display: flex; border-radius: .5rem; box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers); background: color-mix(in srgb, var(--jus-color-icarus-surface) 85%, transparent); }
.zoom button { width: max(2rem, 32px); height: max(2rem, 32px); padding: 0; border: 0; background: none; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.zoom button:focus-visible, .close:focus-visible, .peer button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .5rem; }
.zoom svg, .close svg { width: 1.125rem; height: 1.125rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }

.side { box-sizing: border-box; height: 520px; overflow-y: auto; scrollbar-width: thin; padding: 1.125rem calc(1.25rem - 1px); border-left: .5px solid var(--jus-color-global-neutrals-text-dividers); display: flex; flex-direction: column; gap: 1rem; font-size: max(12px, .8125rem); }
.who { display: flex; align-items: flex-start; gap: .5rem; }
.names { flex: 1; min-width: 0; display: flex; flex-direction: column; }
.names b { font-size: max(14px, 1rem); line-height: 1.3; overflow-wrap: anywhere; }
.names small, .hint, .peers p { color: var(--jus-color-global-neutrals-text-secondary); font-size: max(11px, .8125rem); }
.close { flex: none; width: 32px; height: 32px; margin: -6px -9px 0 0; padding: 0; border: 0; background: none; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.close svg { width: .8125rem; height: .8125rem; }
.hint, .peers p { margin: 0; line-height: 1.5; }
.peers h3 { display: flex; align-items: center; gap: .5rem; margin: 0 0 .25rem; font-size: max(12px, .8125rem); font-weight: 600; }
.peers h3 span { color: var(--jus-color-global-neutrals-text-secondary); font-weight: 500; }
.peers h3 i { width: 1rem; height: 3px; border-radius: 2px; background: var(--jus-color-global-icon-blue); }
.peers h3 i.out { background: var(--orbit-out); }
.peer { display: flex; align-items: center; justify-content: space-between; gap: .75rem; min-height: 32px; }
.peer button { flex: 1; min-width: 0; min-height: 32px; padding: 0; border: 0; background: none; font: inherit; color: inherit; text-align: left; cursor: pointer; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.peer button:hover { color: var(--jus-color-global-text-blue); }
.peer > :last-child { flex: none; font-variant-numeric: tabular-nums; }
.peer > span { color: var(--jus-color-global-neutrals-text-secondary); }
.more { align-self: flex-start; }
.key { display: flex; flex-wrap: wrap; gap: .25rem .875rem; margin-top: auto; padding-top: .25rem; font-size: max(11px, .75rem); color: var(--jus-color-global-neutrals-text-secondary); }
.key span { display: inline-flex; align-items: center; gap: .375rem; }
.key i { width: 8px; height: 8px; border-radius: 50%; }
.key .rest { background: var(--jus-color-global-neutrals-text-secondary); }
@media (max-width: 767px) {
  .orbit { grid-template-columns: minmax(0, 1fr); }
  .side { height: auto; border-left: 0; border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); padding-inline: calc(1rem - 1px); }
  .zoom { left: calc(1rem - 1px); }
  .peer, .peer button { min-height: 40px; }
}
@media (prefers-reduced-motion: reduce) { .line, .star, .halo { transition: none; } }
</style>
