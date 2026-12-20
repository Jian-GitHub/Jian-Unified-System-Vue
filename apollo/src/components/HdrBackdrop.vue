<script setup lang="ts">
/*
 * 页面背景的流动光带，移植自 CPA Usage Keeper 的登录页背景（Jian：要 keeper 那种 HDR 亮度）。
 * 与原版唯一的不同：六种色相和光带亮度换成我们自己的主题色（light.css / dark.css 的 --jus-backdrop-*，Jian 12-20）。
 *   CPA Usage Keeper — MIT License, Copyright (c) 2026 Will, https://github.com/Willxup/cpa-usage-keeper
 *   此为 Vue 重写；着色器、透明度公式、容器透明度与细线纹理与原版一致。
 *
 * 为什么不会刷满整页：亮的只有三条细的流动光带；6 个颜色池只决定色相；其余地方 alpha 约 0.08，
 * 并由 edge 渐隐到屏幕边缘为 0。之前自己画的大光团（高 alpha、颜色铺满整张画布）在 iPhone 上把整页刷白/刷成粉蓝，已废弃。
 * 亮度来自 keeper 的写法：premultipliedAlpha:false + 写入未预乘的颜色（Jian 在 iPhone 上对比确认只有它“比白更亮”）。
 *
 * 开销：渲染分辨率最多 1280×900、最多 30fps；标签页隐藏时停；“减弱动态效果”时只画一帧静止画面；
 * 上下文丢失后自动重建；没有 WebGL 时只剩细线纹理和页面原有底色。
 */
import {onBeforeUnmount, onMounted, ref} from 'vue'

const canvas = ref<HTMLCanvasElement>()

const VERTEX = `
  attribute vec2 position;
  varying vec2 uv;
  void main() {
    uv = position * 0.5 + 0.5;
    gl_Position = vec4(position, 0.0, 1.0);
  }
`
const FRAGMENT = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
  #else
    precision mediump float;
  #endif
  varying vec2 uv;
  uniform float time;
  uniform float aspect;
  uniform float dark;
  uniform vec2 pointer;
  uniform vec3 hue[6];      // 光带的六种色相，取自主题色（--jus-backdrop-hue-1..6）
  uniform float strength;   // 光带亮度（--jus-backdrop-strength），keeper 原值 浅 .30 / 深 .52
  uniform vec3 base;        // 文字带衬底的颜色（--jus-backdrop-veil，接近页面底色）
  uniform float quiet;      // 文字带的下边界（uv.y，从下往上量）；其上方是页头、问候、标题和说明这些不在卡片上的文字

  float hash(vec2 p) {
    p = fract(p * vec2(123.34, 456.21));
    p += dot(p, p + 45.32);
    return fract(p.x * p.y);
  }
  float noise(vec2 p) {
    vec2 i = floor(p);
    vec2 f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x),
      mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
  }
  float fbm(vec2 p) {
    float value = 0.0;
    float amplitude = 0.5;
    for (int i = 0; i < 4; i++) {
      value += amplitude * noise(p);
      p = p * 2.03 + vec2(17.1, 9.2);
      amplitude *= 0.5;
    }
    return value;
  }
  float pool(vec2 p, vec2 center) {
    vec2 d = p - center;
    return exp(-dot(d, d) * 10.0);
  }

  void main() {
    vec2 p = uv - 0.5;
    p.x *= aspect;
    p += pointer * 0.06;
    float t = time * 0.18;
    float n = fbm(p * 2.0 + vec2(t, -t * 0.55));
    float ribbonA = p.y - 0.22 * sin(p.x * 2.2 + t * 3.0) - (n - 0.5) * 0.58;
    float ribbonB = p.y + 0.30 * sin(p.x * 1.45 - t * 2.1) + 0.24 - (n - 0.5) * 0.38;
    float ribbonC = p.y - 0.16 * cos(p.x * 3.0 + t * 1.7) - 0.30 - (n - 0.5) * 0.30;
    float energy = exp(-abs(ribbonA) * 5.1)
      + exp(-abs(ribbonB) * 7.0) * 0.65
      + exp(-abs(ribbonC) * 8.8) * 0.42;

    vec2 cp = uv + vec2((n - 0.5) * 0.18, sin(t + p.x) * 0.06);
    float blue = pool(cp, vec2(0.12, 0.50));
    float cyan = pool(cp, vec2(0.32, 0.65));
    float green = pool(cp, vec2(0.50, 0.95));
    float yellow = pool(cp, vec2(0.78, 0.75));
    float coral = pool(cp, vec2(0.92, 0.40));
    float rose = pool(cp, vec2(0.60, 0.10));
    vec3 color = (blue * hue[0] + cyan * hue[1] + green * hue[2] + yellow * hue[3] + coral * hue[4] + rose * hue[5])
      / (blue + cyan + green + yellow + coral + rose);
    float edge = 1.0 - smoothstep(0.28, 0.85, length((uv - 0.5) * vec2(0.9, 1.1)));
    // 文字带（Jian：字被光吞掉了）：光带亮度压到三成，再在上面盖一层底色衬底；下边界外 0.22 屏高内柔和过渡，看不出边
    float band = smoothstep(quiet - 0.22, quiet, uv.y);
    float alpha = min(edge * (0.08 + energy * strength * mix(1.0, 0.3, band)), 0.78);
    float veil = band;
    float outA = veil + alpha * (1.0 - veil);
    vec3 outC = (base * veil + color * alpha * (1.0 - veil)) / max(outA, 1e-4);
    gl_FragColor = vec4(outC, outA);
  }
`

let stop: (() => void) | null = null

// CSS 颜色（#rrggbb 或 rgb(r, g, b)）→ 0–1 的 RGB
function rgb(value: string): number[] {
  const v = value.trim()
  const hex = /^#([0-9a-f]{6})$/i.exec(v)
  const nums = hex ? [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) : (v.match(/[\d.]+/g) ?? []).slice(0, 3).map(Number)
  return [0, 1, 2].map(i => (nums[i] ?? 0) / 255)
}

function start(el: HTMLCanvasElement): (() => void) | null {
  const gl = el.getContext('webgl', {alpha: true, antialias: false, depth: false, premultipliedAlpha: false, powerPreference: 'low-power'})
  if (!gl) return null
  const program = gl.createProgram()
  const buffer = gl.createBuffer()
  const shaders: WebGLShader[] = []
  if (!program || !buffer) return null
  for (const [type, source] of [[gl.VERTEX_SHADER, VERTEX], [gl.FRAGMENT_SHADER, FRAGMENT]] as const) {
    const shader = gl.createShader(type)
    if (!shader) return null
    shaders.push(shader)
    gl.shaderSource(shader, source)
    gl.compileShader(shader)
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) return null
    gl.attachShader(program, shader)
  }
  gl.linkProgram(program)
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) return null
  gl.useProgram(program)
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer)
  gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW)
  const position = gl.getAttribLocation(program, 'position')
  gl.enableVertexAttribArray(position)
  gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0)
  const u = {
    time: gl.getUniformLocation(program, 'time'),
    aspect: gl.getUniformLocation(program, 'aspect'),
    dark: gl.getUniformLocation(program, 'dark'),
    pointer: gl.getUniformLocation(program, 'pointer'),
    hue: gl.getUniformLocation(program, 'hue'),
    strength: gl.getUniformLocation(program, 'strength'),
    base: gl.getUniformLocation(program, 'base'),
    quiet: gl.getUniformLocation(program, 'quiet'),
  }
  // 颜色来自主题变量：换主题（data-theme）时重新读取
  const palette = new Float32Array(18)
  const base = new Float32Array(3)
  let strength = 0.3
  const readTheme = () => {
    const css = getComputedStyle(document.documentElement)
    for (let i = 0; i < 6; i++) palette.set(rgb(css.getPropertyValue(`--jus-backdrop-hue-${i + 1}`)), i * 3)
    strength = parseFloat(css.getPropertyValue('--jus-backdrop-strength')) || 0.3
    base.set(rgb(css.getPropertyValue('--jus-backdrop-veil')))
  }
  // 文字带的下边界：页面说明和左侧菜单（宽屏在侧栏，窄屏是分段控件）里较低的那个底边；
  // 滚出屏幕或页面没有这些（如登录页，文字都在自己的面板上）时整屏不压暗
  const quietEdge = () => {
    let bottom = 0
    document.querySelectorAll('.page-description, .side-menu').forEach(e => { bottom = Math.max(bottom, e.getBoundingClientRect().bottom) })
    return bottom <= 0 ? 2 : 1 - bottom / window.innerHeight
  }
  readTheme()

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0, last = 0, time = 1.6
  const pointer = [0, 0], target = [0, 0]
  const render = () => {
    const w = Math.max(el.clientWidth, 1), h = Math.max(el.clientHeight, 1)
    const scale = Math.min(1, 1280 / w, 900 / h)
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale))
    if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; gl.viewport(0, 0, cw, ch) }
    gl.uniform1f(u.time, time)
    gl.uniform1f(u.aspect, w / h)
    gl.uniform1f(u.dark, document.documentElement.dataset.theme === 'dark' ? 1 : 0)
    gl.uniform2f(u.pointer, pointer[0], pointer[1])
    gl.uniform3fv(u.hue, palette)
    gl.uniform1f(u.strength, strength)
    gl.uniform3fv(u.base, base)
    gl.uniform1f(u.quiet, quietEdge())
    gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4)
  }
  const tick = (now: number) => {
    if (now - last >= 1000 / 30) {
      time += last ? Math.min((now - last) / 1000, 0.1) : 0
      last = now
      pointer[0] += (target[0] - pointer[0]) * 0.07
      pointer[1] += (target[1] - pointer[1]) * 0.07
      render()
    }
    frame = requestAnimationFrame(tick)
  }
  const sync = () => {
    cancelAnimationFrame(frame)
    last = 0
    if (document.hidden) return
    render()
    if (!reduced.matches) frame = requestAnimationFrame(tick)
  }
  const onPointer = (e: PointerEvent) => {
    if (reduced.matches) return
    target[0] = e.clientX / window.innerWidth * 2 - 1
    target[1] = 1 - e.clientY / window.innerHeight * 2
  }
  const resize = new ResizeObserver(render)
  const theme = new MutationObserver(() => { readTheme(); render() })
  resize.observe(el)
  theme.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']})
  document.addEventListener('visibilitychange', sync)
  reduced.addEventListener('change', sync)
  window.addEventListener('pointermove', onPointer, {passive: true})
  // 静止模式下没有动画循环：页面滚动时文字带跟着移动，要重画一帧
  const onScroll = () => { if (reduced.matches) render() }
  document.addEventListener('scroll', onScroll, {capture: true, passive: true})
  sync()
  return () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    theme.disconnect()
    document.removeEventListener('visibilitychange', sync)
    reduced.removeEventListener('change', sync)
    window.removeEventListener('pointermove', onPointer)
    document.removeEventListener('scroll', onScroll, {capture: true})
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    shaders.forEach(s => gl.deleteShader(s))
  }
}

const boot = () => {
  stop?.()
  stop = null
  if (canvas.value) {
    try { stop = start(canvas.value) } catch { stop = null }
  }
}
const onLost = (e: Event) => { e.preventDefault(); stop?.(); stop = null }
onMounted(() => {
  canvas.value?.addEventListener('webglcontextlost', onLost)
  canvas.value?.addEventListener('webglcontextrestored', boot)
  boot()
})
onBeforeUnmount(() => {
  canvas.value?.removeEventListener('webglcontextlost', onLost)
  canvas.value?.removeEventListener('webglcontextrestored', boot)
  stop?.()
})
</script>

<template>
  <div class="hdr-backdrop" aria-hidden="true">
    <canvas ref="canvas"/>
  </div>
</template>

<style scoped>
/* 与 keeper 的 .backdrop 一致：整层 opacity .8（深色 .94），外加 115° 的 1px 细线纹理 */
.hdr-backdrop {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  opacity: .8;
  background: linear-gradient(115deg, rgb(17 24 39 / 8%) 0 1px, transparent 1px) 0 0 / 28px 28px;
}
[data-theme="dark"] .hdr-backdrop {
  opacity: .94;
  background-image: linear-gradient(115deg, rgb(255 255 255 / 5%) 0 1px, transparent 1px);
}
.hdr-backdrop canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  display: block;
}
</style>
