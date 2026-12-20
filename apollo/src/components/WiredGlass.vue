<script lang="ts">
/*
 * 夹丝压花磨砂玻璃（Jian 12-20，参考 B 站“夹丝磨砂玻璃”着色器解析的观感；代码为自写，未拷贝课程代码）。
 * 只用 CSS 与一张自生成的 SVG 压花纹理，三层叠在磨砂（backdrop-filter）之上：
 *   1. 压花：feTurbulence + 漫反射光照生成的凹凸纹，柔光叠加，玻璃表面有细微起伏；
 *   2. 夹丝：45° 菱形金属丝网（0.8px 线、10px 间距），平时是暗色细线；
 *   3. 光照：鼠标所在处就是光源——一团柔光 + 附近的丝网反光发亮；触屏跟随最后一次触摸，
 *      空闲时停在左上；“减弱动态效果”时固定不动。
 * 磨砂与液态玻璃边（折射、色散、菲涅尔亮边、朝光源的高光弧）画在背景画布里（HdrBackdrop.vue 的 glass 分支），
 * Safari 也能显示；这里只叠压花、丝网和光照。没有 WebGL 时（html 上没有 data-glass-canvas）用 backdrop-filter 磨砂兜底。
 *
 * 开关：WIRED_GLASS = false 即全部关闭，面板回到之前的样子（Jian：效果不好就回退）。
 */
export const WIRED_GLASS = true
</script>

<script setup lang="ts">
import {onBeforeUnmount, onMounted, ref} from 'vue'

const el = ref<HTMLElement>()
let frame = 0
let target: [number, number] | null = null

function place() {
  frame = 0
  if (!el.value || !target) return
  const r = el.value.getBoundingClientRect()
  el.value.style.setProperty('--lx', `${target[0] - r.left}px`)
  el.value.style.setProperty('--ly', `${target[1] - r.top}px`)
}
function onPointer(e: PointerEvent) {
  if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
  // 触屏只在按下/拖动时有坐标；鼠标随移动
  if (e.pointerType !== 'mouse' && e.type === 'pointermove' && e.buttons === 0) return
  target = [e.clientX, e.clientY]
  if (!frame) frame = requestAnimationFrame(place)
}
onMounted(() => {
  window.addEventListener('pointermove', onPointer, {passive: true})
  window.addEventListener('pointerdown', onPointer, {passive: true})
})
onBeforeUnmount(() => {
  cancelAnimationFrame(frame)
  window.removeEventListener('pointermove', onPointer)
  window.removeEventListener('pointerdown', onPointer)
})
</script>

<template>
  <div ref="el" class="wired-glass" aria-hidden="true">
    <i class="wired-glass-frost"/>
    <i class="wired-glass-emboss"/>
    <i class="wired-glass-mesh"/>
    <i class="wired-glass-glint"/>
    <i class="wired-glass-light"/>
  </div>
</template>

<style scoped>
.wired-glass {
  --lx: 28%;
  --ly: 18%;
  --wire: rgb(52 56 68 / 9%);
  --wire-lit: rgb(255 255 255 / 85%);
  --light: rgb(255 255 255 / 42%);
  position: absolute;
  inset: 0;
  z-index: 0;
  overflow: hidden;
  border-radius: inherit;
  pointer-events: none;
}
[data-theme="dark"] .wired-glass {
  --wire: rgb(0 0 0 / 22%);
  --wire-lit: rgb(255 255 255 / 55%);
  --light: rgb(255 255 255 / 16%);
}
.wired-glass > i {
  position: absolute;
  inset: 0;
}
.wired-glass-frost {
  -webkit-backdrop-filter: blur(18px) saturate(1.4);
  backdrop-filter: blur(18px) saturate(1.4);
}
/* 压花：自生成的凹凸纹理（可平铺），柔光叠加 */
.wired-glass-emboss {
  background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='180' height='180'%3E%3Cfilter id='e' x='0' y='0'%3E%3CfeTurbulence type='fractalNoise' baseFrequency='.045' numOctaves='2' seed='11' stitchTiles='stitch'/%3E%3CfeDiffuseLighting lighting-color='%23fff' surfaceScale='2.4'%3E%3CfeDistantLight azimuth='225' elevation='52'/%3E%3C/feDiffuseLighting%3E%3C/filter%3E%3Crect width='180' height='180' filter='url(%23e)'/%3E%3C/svg%3E");
  background-size: 180px 180px;
  mix-blend-mode: soft-light;
  opacity: .55;
}
[data-theme="dark"] .wired-glass-emboss { opacity: .3; }
/* 夹丝：菱形金属丝网 */
.wired-glass-mesh,
.wired-glass-glint {
  background:
    repeating-linear-gradient(45deg, var(--wire) 0 .8px, transparent .8px 10px),
    repeating-linear-gradient(-45deg, var(--wire) 0 .8px, transparent .8px 10px);
}
/* 光源附近的丝网反光 */
.wired-glass-glint {
  --wire: var(--wire-lit);
  -webkit-mask-image: radial-gradient(circle 8rem at var(--lx) var(--ly), #000, transparent 70%);
  mask-image: radial-gradient(circle 8rem at var(--lx) var(--ly), #000, transparent 70%);
}
/* 光照：鼠标/触摸处的一团柔光 */
.wired-glass-light {
  background: radial-gradient(circle 18rem at var(--lx) var(--ly), var(--light), transparent 70%);
  mix-blend-mode: soft-light;
}
@media (hover: hover) {
  .wired-glass-light { mix-blend-mode: normal; opacity: .6; }
}
</style>

<style>
/* 背景画布已经画了磨砂玻璃时，DOM 层不再重复磨砂 */
html[data-glass-canvas] .wired-glass-frost { display: none; }
</style>
