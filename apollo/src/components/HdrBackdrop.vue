<script setup lang="ts">
/*
 * 页面背景的流动光带，移植自 CPA Usage Keeper 的登录页背景。
 * 与原版唯一的不同：六种色相和光带亮度换成我们自己的主题色（light.css / dark.css 的 --jus-backdrop-*，Jian 12-20）。
 *   CPA Usage Keeper — MIT License, Copyright (c) 2026 Will, https://github.com/Willxup/cpa-usage-keeper
 *   此为 Vue 重写；着色器、透明度公式、容器透明度与细线纹理与原版一致。
 *
 * 为什么不会刷满整页：亮的只有三条细的流动光带；6 个颜色池只决定色相；其余地方 alpha 约 0.08，
 * 并由 edge 渐隐到屏幕边缘为 0。之前自己画的大光团（高 alpha、颜色铺满整张画布）在 iPhone 上把整页刷白/刷成粉蓝，已废弃。
 * 用标准的预乘 alpha 渲染，不做 HDR 提亮（Jian 12-20：先不要 HDR）。keeper 原版是 premultipliedAlpha:false +
 * 未预乘颜色，iPhone 上会“比白更亮”，但也容易把光带冲成一片白；要恢复时把下面两处改回去即可。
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
  uniform float quiet;      // 文字带的下边界（uv.y，从下往上量）；其上方是页头、问候、标题和说明这些不在卡片上的文字
  uniform float glass;      // 1 = 画登录面板玻璃（页面上有 .jus-apollo-login.wired）
  uniform vec2 res;         // 视口 CSS 像素
  uniform vec4 panel;       // 面板矩形（left, top, width, height，CSS 像素）
  uniform float radius;     // 面板圆角
  uniform float bevel;      // 玻璃边宽度
  uniform vec2 light;       // 光源（鼠标/触摸处，CSS 像素）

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

  // 背景光带在 q（画布 uv）处的颜色，预乘 alpha
  vec4 field(vec2 q) {
    vec2 p = q - 0.5;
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

    vec2 cp = q + vec2((n - 0.5) * 0.18, sin(t + p.x) * 0.06);
    float blue = pool(cp, vec2(0.12, 0.50));
    float cyan = pool(cp, vec2(0.32, 0.65));
    float green = pool(cp, vec2(0.50, 0.95));
    float yellow = pool(cp, vec2(0.78, 0.75));
    float coral = pool(cp, vec2(0.92, 0.40));
    float rose = pool(cp, vec2(0.60, 0.10));
    vec3 color = (blue * hue[0] + cyan * hue[1] + green * hue[2] + yellow * hue[3] + coral * hue[4] + rose * hue[5])
      / (blue + cyan + green + yellow + coral + rose);
    float edge = 1.0 - smoothstep(0.28, 0.85, length((q - 0.5) * vec2(0.9, 1.1)));
    // 文字带（Jian：字被光吞掉了，但上面不能没有颜色）：只把文字后面的光带亮度降到四分之三，色相与底色不动；
    // 下边界外 0.3 屏高内柔和过渡。可读性主要靠文字自身的光晕（--jus-text-halo）
    float band = smoothstep(quiet - 0.3, quiet, q.y);
    float alpha = min(edge * (0.08 + energy * strength * mix(1.0, 0.75, band)), 0.78);
    return vec4(color * alpha, alpha); // 预乘：标准合成，不提亮
  }

  // 圆角矩形的有向距离（内部为负）
  float sdBox(vec2 p, vec2 b, float r) {
    vec2 q = abs(p) - b + r;
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
  }

  void main() {
    vec4 c = field(uv);
    // 登录面板的玻璃（Jian 12-20，夹丝磨砂 + 液态玻璃边）：面板矩形内，中间是磨砂（对光带多点采样取平均），
    // 四周 bevel 宽的一圈是透明的厚玻璃边——背景沿法线方向被折射、放大，带一点色散；
    // 边缘有菲涅尔亮边，朝向光源（鼠标/触摸处）的那一段亮起一道高光弧。压花、丝网、柔光由 DOM 层（WiredGlass）叠加。
    if (glass > 0.5) {
      vec2 px = vec2(uv.x, 1.0 - uv.y) * res;             // CSS 像素，左上为原点
      vec2 hb = panel.zw * 0.5;
      vec2 rel = px - (panel.xy + hb);
      float d = sdBox(rel, hb, radius);
      if (d < 0.0) {
        vec2 e = vec2(0.75, 0.0);
        vec2 g = normalize(vec2(sdBox(rel + e.xy, hb, radius) - sdBox(rel - e.xy, hb, radius),
                                sdBox(rel + e.yx, hb, radius) - sdBox(rel - e.yx, hb, radius)) + 1e-6);
        float tIn = clamp(-d / bevel, 0.0, 1.0);          // 0 在最外沿，1 进入平面
        float rim = 1.0 - tIn;
        rim = rim * rim;
        vec2 toUv = vec2(1.0 / res.x, -1.0 / res.y);       // CSS 像素位移 → uv 位移（y 翻转）
        // 磨砂：中心 + 两圈共 8 个点；只在需要的区域取样（省电）
        vec4 frost = c;
        if (tIn > 0.0) {
          frost = c * 0.2;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.7854 + 0.39;
            float rr = (i < 4 ? 9.0 : 18.0);
            frost += field(uv + vec2(cos(a), sin(a)) * rr * toUv) * 0.1;
          }
        }
        // 玻璃边：往内取样（放大），R/G/B 偏移略有不同（色散）
        vec4 lens = frost;
        if (tIn < 1.0) {
          vec2 off = -g * 22.0 * rim * toUv;
          vec4 mid = field(uv + off);
          lens = vec4(field(uv + off * 1.12).r, mid.g, field(uv + off * 0.88).b, mid.a);
        }
        vec4 glassC = mix(lens, frost, smoothstep(0.0, 1.0, tIn));
        // 菲涅尔亮边 + 朝光源的高光弧
        vec2 toLight = light - px;
        float near = exp(-length(toLight) / 240.0);        // 离光源越近越亮
        float facing = 0.35 + 0.65 * max(dot(g, normalize(toLight + 1e-6)), 0.0);
        float spec = rim * near * facing;
        float shine = rim * mix(0.3, 0.16, dark) + spec * mix(0.9, 0.5, dark);
        glassC += vec4(vec3(shine), shine);
        c = vec4(min(glassC.rgb, vec3(1.0)), min(glassC.a, 1.0));
      }
    }
    gl_FragColor = c;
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
  const gl = el.getContext('webgl', {alpha: true, antialias: false, depth: false, premultipliedAlpha: true, powerPreference: 'low-power'})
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
    quiet: gl.getUniformLocation(program, 'quiet'),
    glass: gl.getUniformLocation(program, 'glass'),
    res: gl.getUniformLocation(program, 'res'),
    panel: gl.getUniformLocation(program, 'panel'),
    radius: gl.getUniformLocation(program, 'radius'),
    bevel: gl.getUniformLocation(program, 'bevel'),
    light: gl.getUniformLocation(program, 'light'),
  }
  // 登录面板玻璃：每帧读面板位置（滚动、缩放、切换都跟得上）；光源 = 最近一次鼠标/触摸位置，没有时在面板左上方
  let lightAt: [number, number] | null = null
  const glassPanel = () => {
    const el = document.querySelector<HTMLElement>('.jus-apollo-login.wired')
    if (!el) { gl.uniform1f(u.glass, 0); return }
    const r = el.getBoundingClientRect()
    gl.uniform1f(u.glass, 1)
    gl.uniform4f(u.panel, r.left, r.top, r.width, r.height)
    gl.uniform1f(u.radius, parseFloat(getComputedStyle(el).borderTopLeftRadius) || 12)
    gl.uniform1f(u.bevel, window.innerWidth < 390 ? 12 : 18)
    const [lx, ly] = lightAt ?? [r.left + r.width * 0.3, r.top + r.height * 0.15]
    gl.uniform2f(u.light, lx, ly)
  }
  document.documentElement.dataset.glassCanvas = '1'  // WiredGlass 见此不再自己磨砂
  // 颜色来自主题变量：换主题（data-theme）时重新读取
  const palette = new Float32Array(18)
  let strength = 0.3
  const readTheme = () => {
    const css = getComputedStyle(document.documentElement)
    for (let i = 0; i < 6; i++) palette.set(rgb(css.getPropertyValue(`--jus-backdrop-hue-${i + 1}`)), i * 3)
    strength = parseFloat(css.getPropertyValue('--jus-backdrop-strength')) || 0.3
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
    gl.uniform1f(u.quiet, quietEdge())
    gl.uniform2f(u.res, el.clientWidth, el.clientHeight)
    glassPanel()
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
    if (e.pointerType === 'mouse' || e.buttons || e.type === 'pointerdown') lightAt = [e.clientX, e.clientY]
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
  window.addEventListener('pointerdown', onPointer, {passive: true})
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
    window.removeEventListener('pointerdown', onPointer)
    delete document.documentElement.dataset.glassCanvas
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
