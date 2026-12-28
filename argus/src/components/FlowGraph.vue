<script setup lang="ts">
// 流量图：点是链接，线也是链接。线的颜色说好坏（纯 TCP 是蓝的），粗细说多少，流动的小点说方向与快慢；出错的那部分是红点。
// 指着一个点，只留下与它相连的。放不下就在框里滚动；鼠标拖得动，Ctrl/⌘ 加滚轮或双指可以缩放。

import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import type { FlowEdge, FlowNode } from '@/api'
import { GROUP } from '@/filter'
import { NODE_H, arrange, edgeLink, edgeText, errors, failing, healthOf, nodeLink, nodeName, plainTcp, rate, tone, type Label } from '@/flow'
import { speed } from '@/format'

/** folded：正在归并，框的标题点一下就收起来。 */
const props = defineProps<{ nodes: FlowNode[]; edges: FlowEdge[]; label: Label; range: string; folded?: boolean }>()
const emit = defineEmits<{ open: [string[]]; close: [string] }>()
const { t, locale } = useI18n()

const box = ref<HTMLElement | null>(null)
const room = ref({ w: 0, h: 0 })
let ro: ResizeObserver | null = null
const down = computed(() => room.value.w > 0 && room.value.w < 720)

// 布局只看有哪些点、哪些线，与读数无关：同样的图永远排成同样的样子，刷新时不会跳
const shape = computed(() => `${down.value}|${locale.value}|${props.nodes.map((n) => n.id).join()}|${props.edges.map((e) => `${e.from}>${e.to}`).join()}`)
const placed = computed(() => (room.value.w ? arrange(props.nodes, props.edges, down.value, (n) => nodeName(n, t)) : null))
const live = computed(() => {
  const most = Math.max(1e-9, ...props.edges.map((e) => e.rps))
  const heavy = Math.max(1e-9, ...props.edges.map((e) => e.bytes))
  return {
    nodes: placed.value?.nodes ?? [],
    edges: (placed.value?.edges ?? []).map((e) => {
      const much = plainTcp(e) ? Math.sqrt(e.bytes / heavy) * 0.6 : Math.sqrt(e.rps / most)
      const bad = failing(e)
      const dots = 1 + Math.round(much * 3)
      const red = bad > 0 ? Math.max(1, Math.round(bad * dots)) : 0
      // 越慢的线，点走得越慢：0 毫秒 2 秒走完，1 秒以上 6 秒
      const dur = 2 + 4 * Math.min(1, Math.log10(1 + (e.p95 ?? 60)) / 3)
      return { ...e, tone: plainTcp(e) ? 'tcp' : tone(bad), width: 1.5 + much * 2.5, dur, dots: Array.from({ length: dots }, (_, i) => ({ red: i < red, begin: -(i * dur) / dots })) }
    }),
  }
})

// ── 缩放。一开始整张放得下就放整张，小到看不清就停住，其余的靠滚动
const zoom = ref(1)
const FLOOR = 0.35
const fitted = computed(() => {
  const p = placed.value
  return p ? Math.min(1, (room.value.w - 2) / p.width) : 1
})
let touched = false
function fit() {
  touched = false
  zoom.value = Math.max(down.value ? 0.84 : 0.72, fitted.value)
  nextTick(() => {
    const b = box.value
    const p = placed.value
    if (!b || !p) return
    // 手机上一眼看不全，从最忙的源头看起：发出请求最多的那个点放在上边当中
    const first = [...p.nodes].sort((a, c) => c.rps_out - a.rps_out)[0]
    if (first && down.value) b.scrollTo((first.x + first.w / 2) * zoom.value - b.clientWidth / 2, (first.y - 28) * zoom.value)
    else b.scrollTo(0, 0)
  })
}
function scale(by: number, cx = room.value.w / 2, cy = (box.value?.clientHeight ?? 0) / 2) {
  const b = box.value
  if (!b) return
  touched = true
  const next = Math.min(2, Math.max(Math.min(FLOOR, fitted.value), zoom.value * by))
  const [x, y] = [(b.scrollLeft + cx) / zoom.value, (b.scrollTop + cy) / zoom.value]
  zoom.value = next
  nextTick(() => b.scrollTo(x * next - cx, y * next - cy))
}
const whole = () => {
  touched = true
  zoom.value = Math.max(FLOOR, fitted.value)
}
watch([shape, () => room.value.w], () => !touched && fit(), { flush: 'post' })

const here = (e: { clientX: number; clientY: number }) => {
  const r = box.value!.getBoundingClientRect()
  return [e.clientX - r.left, e.clientY - r.top] as const
}
function wheel(e: WheelEvent) {
  if (!e.ctrlKey && !e.metaKey) return
  e.preventDefault()
  scale(Math.exp(-e.deltaY / 300), ...here(e))
}
let pinch = 0
function touch(e: TouchEvent) {
  if (e.touches.length !== 2) return void (pinch = 0)
  const [a, b] = [e.touches[0], e.touches[1]]
  const gap = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY)
  if (pinch) {
    e.preventDefault()
    scale(gap / pinch, ...here({ clientX: (a.clientX + b.clientX) / 2, clientY: (a.clientY + b.clientY) / 2 }))
  }
  pinch = gap
}
// 鼠标拖动；拖过了就不算点击
const drag = ref<{ x: number; y: number; l: number; t: number; moved: boolean } | null>(null)
function grab(e: PointerEvent) {
  if (e.pointerType !== 'mouse' || e.button !== 0) return
  drag.value = { x: e.clientX, y: e.clientY, l: box.value!.scrollLeft, t: box.value!.scrollTop, moved: false }
  window.addEventListener('pointermove', pull)
  window.addEventListener('pointerup', drop, { once: true })
}
function pull(e: PointerEvent) {
  const d = drag.value
  if (!d) return
  if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 4) d.moved = true
  if (d.moved) box.value?.scrollTo(d.l + d.x - e.clientX, d.t + d.y - e.clientY)
}
function drop() {
  window.removeEventListener('pointermove', pull)
  const moved = drag.value?.moved
  drag.value = null
  if (!moved) return
  // 松手后紧跟着的那次点击不算；有时并没有那次点击，所以马上撤掉，免得吞了下一次
  const eat = (e: Event) => (e.preventDefault(), e.stopPropagation())
  window.addEventListener('click', eat, { capture: true, once: true })
  setTimeout(() => window.removeEventListener('click', eat, { capture: true }))
}

onMounted(() => {
  const b = box.value!
  ro = new ResizeObserver(() => (room.value = { w: b.clientWidth, h: b.clientHeight }))
  ro.observe(b)
  // 要能拦住浏览器自己的缩放，不能是被动监听
  b.addEventListener('wheel', wheel, { passive: false })
  b.addEventListener('touchmove', touch, { passive: false })
})
onBeforeUnmount(() => {
  ro?.disconnect()
  window.removeEventListener('pointermove', pull)
})

// ── 归并的组：点一下展开，点不进详情页
const isGroup = (id: string) => id.startsWith(GROUP)
const grouped = (e: FlowEdge) => isGroup(e.from) || isGroup(e.to)
const unfold = (...ids: string[]) => emit('open', ids.filter(isGroup).map((id) => id.slice(GROUP.length)))

// ── 指着谁
const focus = ref<string | null>(null)
const near = computed(() => {
  const f = focus.value
  if (!f) return null
  const lines = live.value.edges.filter((e) => e.key === f || e.from === f || e.to === f)
  return new Set([f, ...lines.flatMap((e) => [e.key, e.from, e.to])])
})
const dim = (id: string) => near.value !== null && !near.value.has(id)

const under = (n: FlowNode) => {
  // 出错多了就只说出错，多少次写在线上
  if (n.rps_in > 0) return n.failed_in / n.rps_in >= 0.01 ? t('traffic.err', { v: errors(n.failed_in / n.rps_in) }) : rate(n.rps_in, t)
  if (n.bytes_in > 0) return speed(n.bytes_in)
  return n.rps_out > 0 ? t('traffic.sends', { v: rate(n.rps_out, t) }) : speed(n.bytes_out)
}
const spoken = (e: (typeof live.value.edges)[number]) => {
  const name = (id: string) => nodeName(props.nodes.find((n) => n.id === id) ?? { kind: 'workload', name: id }, t)
  return t('traffic.line', { a: name(e.from), b: name(e.to), v: edgeText(e, props.label, t) })
}
</script>

<template>
  <div class="flow">
    <div ref="box" class="view" :class="{ grabbing: drag?.moved }" @pointerdown="grab" @touchend="pinch = 0" @dragstart.prevent>
      <div v-if="placed" class="sheet" :style="{ width: `${placed.width * zoom}px`, height: `${placed.height * zoom}px` }">
        <div class="plane" :style="{ width: `${placed.width}px`, height: `${placed.height}px`, transform: `scale(${zoom})` }">
          <div v-for="s in placed.spaces" :key="s.ns" class="space" :style="{ left: `${s.x}px`, top: `${s.y}px`, width: `${s.w}px`, height: `${s.h}px` }"><button v-if="folded" type="button" :aria-label="t('traffic.fold.close', { name: s.ns })" @click="emit('close', s.ns)">{{ s.ns }}<i aria-hidden="true">−</i></button><span v-else>{{ s.ns }}</span></div>
          <svg :width="placed.width" :height="placed.height" aria-hidden="true">
            <defs>
              <marker v-for="k in ['up', 'partial', 'down', 'tcp']" :id="`tip-${k}`" :key="k" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="9" markerHeight="9" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0L8,4L0,8Z" :class="k" /></marker>
            </defs>
            <g v-for="e in live.edges" :key="e.key" class="edge" :class="[e.tone, { dim: dim(e.key) }]">
              <path :d="e.d" fill="none" :stroke-width="e.width" :marker-end="`url(#tip-${e.tone})`" class="wire" />
              <circle v-for="(o, i) in e.dots" :key="i" r="3" :class="['dot-on', { red: o.red }]"><animateMotion :dur="`${e.dur}s`" :begin="`${o.begin}s`" repeatCount="indefinite" :path="e.d" /></circle>
              <router-link v-slot="{ navigate }" :to="edgeLink(e, range)" custom><path :d="e.d" fill="none" class="hit" @click="grouped(e) ? unfold(e.from, e.to) : navigate($event)" @pointerenter="focus = e.key" @pointerleave="focus = null" /></router-link>
            </g>
          </svg>
          <component :is="grouped(e) ? 'button' : 'router-link'" v-for="e in live.edges" :key="e.key" :to="grouped(e) ? undefined : edgeLink(e, range)" :type="grouped(e) ? 'button' : undefined" class="tag" :class="[e.tone, { dim: dim(e.key) }]" :style="{ left: `${e.lx}px`, top: `${e.ly}px` }"
                       :aria-label="spoken(e)" draggable="false" @click="grouped(e) && unfold(e.from, e.to)" @pointerenter="focus = e.key" @pointerleave="focus = null" @focus="focus = e.key" @blur="focus = null">{{ edgeText(e, label, t) }}</component>
          <component :is="isGroup(n.id) ? 'button' : 'router-link'" v-for="n in live.nodes" :key="n.id" :to="isGroup(n.id) ? undefined : nodeLink(n.id, range)" :type="isGroup(n.id) ? 'button' : undefined" class="node" :class="[n.kind, { dim: dim(n.id) }]" :title="nodeName(n, t)" draggable="false"
                       :style="{ left: `${n.x}px`, top: `${n.y}px`, width: `${n.w}px`, height: `${NODE_H}px` }"
                       @click="unfold(n.id)" @pointerenter="focus = n.id" @pointerleave="focus = null" @focus="focus = n.id" @blur="focus = null">
            <span class="top"><i class="dot" :class="healthOf(n)" /><b>{{ nodeName(n, t) }}</b></span>
            <small>{{ n.members ? t('traffic.fold.members', { n: n.members, v: under(n) }) : under(n) }}</small>
          </component>
        </div>
      </div>
    </div>
    <div class="foot">
      <slot />
      <div class="zoom">
        <button type="button" :aria-label="t('traffic.zoom_out')" @click="scale(0.8)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10" /></svg></button>
        <button type="button" :aria-label="t('traffic.zoom_fit')" @click="whole"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M4 8V4h4M12 4h4v4M16 12v4h-4M8 16H4v-4" /></svg></button>
        <button type="button" :aria-label="t('traffic.zoom_in')" @click="scale(1.25)"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M5 10h10M10 5v10" /></svg></button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.flow { position: relative; }
.view { overflow: auto; max-height: min(52rem, 82vh); cursor: grab; scrollbar-width: thin; scrollbar-color: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 40%, transparent) transparent; overscroll-behavior-x: contain; }
.view.grabbing { cursor: grabbing; user-select: none; }
.sheet { margin: 0 auto; }
.plane { position: relative; transform-origin: 0 0; }
.plane > svg { position: absolute; inset: 0; overflow: visible; }

.space { position: absolute; box-sizing: border-box; border-radius: 14px; border: 1px dashed color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 38%, transparent); background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 5%, transparent); }
.space span { position: absolute; left: 10px; top: 0; transform: translateY(-50%); padding: 0 6px; border-radius: 4px; font-size: 11px; line-height: 16px; white-space: nowrap; color: var(--jus-color-global-neutrals-text-secondary); background: var(--jus-color-icarus-surface); }

.space button { position: absolute; z-index: 1; left: 10px; top: 0; transform: translateY(-50%); display: inline-flex; align-items: center; gap: 5px; height: 20px; padding: 0 7px; border: 0; border-radius: 6px; font: inherit; font-size: 11px; white-space: nowrap; cursor: pointer; color: var(--jus-color-global-text-blue); background: color-mix(in srgb, var(--jus-color-global-icon-blue) 12%, var(--jus-color-icarus-surface)); }
.space button::after { content: ""; position: absolute; inset: -8px; }
.space button i { font-style: normal; font-size: 13px; line-height: 1; }
.space button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }

.edge { --c: var(--argus-up); transition: opacity .2s ease; }
.edge.partial { --c: var(--argus-warn); }
.edge.down { --c: var(--argus-down); }
.edge.tcp { --c: var(--jus-color-global-icon-blue); }
.wire { stroke: var(--c); stroke-opacity: .5; }
.hit { stroke: transparent; stroke-width: 18; cursor: pointer; pointer-events: stroke; }
.edge:hover .wire { stroke-opacity: 1; }
.dot-on { fill: var(--c); }
.dot-on.red { fill: var(--argus-down); }
marker .up { fill: var(--argus-up); }
marker .partial { fill: var(--argus-warn); }
marker .down { fill: var(--argus-down); }
marker .tcp { fill: var(--jus-color-global-icon-blue); }

.node, .tag { position: absolute; font: inherit; border: 0; text-align: left; cursor: pointer; text-decoration: none; text-shadow: none; color: var(--jus-color-global-neutrals-text-primary); transition: opacity .2s ease; -webkit-user-drag: none; }
.node {
  display: flex; flex-direction: column; justify-content: center; gap: 1px; box-sizing: border-box; padding: 0 11px; border-radius: 11px;
  background: var(--jus-color-icarus-surface); border: 1px solid var(--jus-color-global-neutrals-text-dividers); box-shadow: 0 2px 8px rgb(0 0 0 / 7%);
}
.node.group { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 7%, var(--jus-color-icarus-surface)); box-shadow: 0 0 0 3px color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent), 3px 3px 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 16%, var(--jus-color-icarus-surface)); }
.node:hover { border-color: var(--jus-color-global-icon-blue); }
.node.service, .node.outside, .node.unknown, .node.port, .node.visitors { border-style: dashed; box-shadow: none; }
.top { display: flex; align-items: center; gap: 6px; min-width: 0; }
.top .dot { width: 8px; height: 8px; }
.node b { font-size: 13px; line-height: 18px; font-weight: 600; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.node small { font-size: 11px; line-height: 15px; color: var(--jus-color-global-neutrals-text-secondary); font-variant-numeric: tabular-nums; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.tag { transform: translate(-50%, -50%); padding: 0 6px; border-radius: 6px; font-size: 11px; line-height: 17px; font-variant-numeric: tabular-nums; white-space: nowrap; background: color-mix(in srgb, var(--jus-color-icarus-surface) 88%, transparent); }
.tag::after { content: ""; position: absolute; inset: -6px; }
.tag:hover { color: var(--jus-color-global-text-blue); }
.tag.down { color: var(--jus-color-global-functional-error-text); font-weight: 600; }
.node:focus-visible, .tag:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.dim { opacity: .28; }

.foot { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem 1rem; padding: .625rem calc(1.25rem - 1px); border-top: .5px solid var(--jus-color-global-neutrals-text-dividers); }
.zoom { display: flex; border-radius: .5rem; box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers); background: color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent); }
.zoom button { width: max(2rem, 30px); height: max(2rem, 30px); padding: 0; border: 0; background: none; color: inherit; cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.zoom button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; border-radius: .5rem; }
.zoom svg { width: 1.125rem; height: 1.125rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
@media (max-width: 767px) { .foot { padding-inline: calc(1rem - 1px); } }
@media (prefers-reduced-motion: reduce) { .dot-on { display: none; } .edge, .node, .tag { transition: none; } }
</style>
