<script setup lang="ts">
/*
 * 页面背景里两小团缓慢漂移的光（Jian：不要大片颜色，要 keeper 那种“比屏幕白还亮”的光）：
 * 品牌蓝 #4070D4 在右上（页头、设置附近），暖粉 #FB5A5A 在左下（卡片后面），各占屏幕约 15–20%，其余完全透明。
 * 亮度的关键是 keeper 的写法：WebGL、alpha 画布、premultipliedAlpha:false、写入未预乘的颜色——
 * Jian 在 iPhone 上对比测试确认，只有这种写法在 HDR 屏上会比普通白更亮（CSS、广色域 CSS、预乘 WebGL 都不会）。
 * 着色器移植自 CPA Usage Keeper 的登录页背景（MIT, © 2026 Will, github.com/Willxup/cpa-usage-keeper），此为 Vue 重写。
 *
 * 开销控制：渲染分辨率最多 1280×900、最多 30fps；标签页隐藏时停；系统“减弱动态效果”时只画一帧静止画面；
 * 没有 WebGL 时什么也不画（页面原有的渐变底色照常显示）。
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
  uniform vec2 band; // 画布里对应可见视口的那段 y（画布比视口高，伸到 Safari 的状态栏和工具栏下面）
  uniform float dark;
  uniform vec2 pointer;

  // 距离按较短的一边归一化：竖屏手机上光团也只占屏幕的一小块，不会横跨整个宽度
  float glow(vec2 p, vec2 center, float k) {
    vec2 d = (p - center) * vec2(aspect, 1.0) / min(aspect, 1.0);
    return exp(-dot(d, d) * k);
  }

  void main() {
    float t = time;
    // 两团光的中心（uv 坐标），各自以 20–30 秒的周期缓慢漂移几个百分点；随指针轻微视差
    vec2 blueC = vec2(0.88 + 0.03 * sin(t * 0.25), 0.88 + 0.03 * cos(t * 0.21)) + pointer * 0.02;
    vec2 warmC = vec2(0.14 + 0.03 * cos(t * 0.22), 0.18 + 0.04 * sin(t * 0.29)) - pointer * 0.02;
    vec2 v = vec2(uv.x, (uv.y - band.x) / (band.y - band.x)); // 以可见视口为准的坐标
    float b = glow(v, blueC, 34.0);
    float w = glow(v, warmC, 36.0);
    // 颜色按两团的占比在蓝、粉之间插值，永远不会变暗（之前除以 max(b+w,1e-4) 在两团都很弱处会趋近黑色，透出一片灰）
    vec3 color = mix(vec3(251.0, 90.0, 90.0), vec3(64.0, 112.0, 212.0), clamp(b / max(b + w, 1e-6), 0.0, 1.0)) / 255.0;
    // HDR 屏上这种写法会被提亮，所以 alpha 要克制（Jian：太亮、大片发白）
    float alpha = max(b, w) * mix(0.22, 0.3, dark);
    // 未预乘的颜色 + premultipliedAlpha:false：这正是 HDR 屏上“比白更亮”的那种写法
    gl_FragColor = vec4(color, alpha);
  }
`

let stop: (() => void) | null = null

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
    band: gl.getUniformLocation(program, 'band'),
  }

  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)')
  let frame = 0, last = 0, time = 1.6
  const pointer = [0, 0], target = [0, 0]
  const render = () => {
    const w = Math.max(el.clientWidth, 1), h = Math.max(el.clientHeight, 1)
    const scale = Math.min(1, 1280 / w, 900 / h)
    const cw = Math.max(1, Math.round(w * scale)), ch = Math.max(1, Math.round(h * scale))
    if (el.width !== cw || el.height !== ch) { el.width = cw; el.height = ch; gl.viewport(0, 0, cw, ch) }
    gl.uniform1f(u.time, time)
    // 画布比视口高：算出可见视口在画布里的那一段，光团位置和形状都以可见视口为准
    const rect = el.getBoundingClientRect()
    const vh = window.innerHeight
    const y0 = (rect.bottom - vh) / rect.height, y1 = rect.bottom / rect.height // uv 的 y 从下往上
    gl.uniform2f(u.band, y0, y1)
    gl.uniform1f(u.aspect, w / vh)
    gl.uniform1f(u.dark, document.documentElement.dataset.theme === 'dark' ? 1 : 0)
    gl.uniform2f(u.pointer, pointer[0], pointer[1])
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
  const theme = new MutationObserver(render)
  resize.observe(el)
  theme.observe(document.documentElement, {attributes: true, attributeFilter: ['data-theme']})
  document.addEventListener('visibilitychange', sync)
  reduced.addEventListener('change', sync)
  window.addEventListener('pointermove', onPointer, {passive: true})
  sync()
  return () => {
    cancelAnimationFrame(frame)
    resize.disconnect()
    theme.disconnect()
    document.removeEventListener('visibilitychange', sync)
    reduced.removeEventListener('change', sync)
    window.removeEventListener('pointermove', onPointer)
    gl.deleteBuffer(buffer)
    gl.deleteProgram(program)
    shaders.forEach(s => gl.deleteShader(s))
  }
}

onMounted(() => {
  if (canvas.value) {
    try { stop = start(canvas.value) } catch { stop = null }
  }
})
onBeforeUnmount(() => stop?.())
</script>

<template>
  <canvas ref="canvas" class="hdr-glow" aria-hidden="true"/>
</template>

<style scoped>
.hdr-glow {
  /* 上下各多出 20vh，伸到 iOS Safari 的状态栏和底部工具栏下面，不留白边、不出现截断线 */
  position: fixed;
  top: -20vh;
  left: 0;
  z-index: -1;
  width: 100%;
  height: 140vh;
  pointer-events: none;
}
</style>
