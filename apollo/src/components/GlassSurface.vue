<script setup lang="ts">
/*
 * 液体玻璃：只用于浮在内容之上的导航类控件（页头、右上角设置胶囊、手机分段控件）。
 * 卡片、弹窗、登录面板用 main.css 里更轻的磨砂玻璃（--glass-*），正文与输入框不用玻璃。
 *
 * 四层：base 轻模糊 → lens 用 SVG 位移图只在边缘一圈做折射 → ::before/::after 薄色层与内高光 → rim 渐变描边。
 * 位移图按控件实际尺寸与圆角用 canvas 生成：离边缘 edge 像素以内向内折射，强度 sin(π·depth/edge)^0.72，中间不动。
 * 思路参考 CPA Usage Keeper 的 GlassSurface（MIT, © 2026 Will, github.com/Willxup/cpa-usage-keeper），此为 Vue 重写。
 *
 * 只有 Chromium 支持 backdrop-filter: url(#filter)；Safari/Firefox 会忽略 lens，只剩磨砂层，观感退化但可用。
 * 系统开启“减少透明度”或不支持 backdrop-filter 时退回不透明底色（Apple HIG）。
 */
import {onBeforeUnmount, onMounted, ref, useId} from 'vue'


const filterId = `glass-lens-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`
const surface = ref<HTMLDivElement>()
const filter = ref<SVGFilterElement>()
const image = ref<SVGFEImageElement>()

let observer: ResizeObserver | null = null
let redrawTimer: ReturnType<typeof setTimeout> | undefined
let drawn = ''

function setSize(width: number, height: number) {
  for (const node of [filter.value, image.value]) {
    node?.setAttribute('width', String(width))
    node?.setAttribute('height', String(height))
  }
}

function draw() {
  const el = surface.value
  if (!el) return
  const width = Math.round(el.clientWidth)
  const height = Math.round(el.clientHeight)
  if (!width || !height) return
  const parsed = parseFloat(getComputedStyle(el).borderTopLeftRadius)
  const radius = Math.min(Number.isNaN(parsed) ? 24 : parsed, width / 2, height / 2)
  const signature = `${width}:${height}:${radius}`
  if (signature === drawn) return
  drawn = signature

  // 直角（如通栏页头）也要有一圈折射：内芯从四边各缩进 edge
  const edge = radius > 0 ? Math.min(13, radius * 0.5) : 13
  const core = Math.max(radius, edge)
  const ratio = Math.min(2, window.devicePixelRatio || 1)
  const canvas = document.createElement('canvas')
  canvas.width = Math.round(width * ratio)
  canvas.height = Math.round(height * ratio)
  const context = canvas.getContext('2d')
  if (!context) return
  const map = context.createImageData(canvas.width, canvas.height)
  for (let y = 0; y < canvas.height; y++) {
    for (let x = 0; x < canvas.width; x++) {
      // 到圆角矩形“内芯”的距离：内芯外的一圈才折射
      const px = (x + 0.5) / ratio
      const py = (y + 0.5) / ratio
      const dx = px - Math.max(core, Math.min(width - core, px))
      const dy = py - Math.max(core, Math.min(height - core, py))
      const distance = Math.hypot(dx, dy)
      const depth = core - distance
      const strength = depth > 0 && depth < edge ? Math.sin(Math.PI * depth / edge) ** 0.72 : 0
      const i = (y * canvas.width + x) * 4
      map.data[i] = 127.5 - (distance ? dx / distance : 0) * strength * 127.5
      map.data[i + 1] = 127.5 - (distance ? dy / distance : 0) * strength * 127.5
      map.data[i + 2] = 128
      map.data[i + 3] = 255
    }
  }
  context.putImageData(map, 0, 0)
  image.value?.setAttribute('href', canvas.toDataURL())
  setSize(width, height)
}

onMounted(() => {
  draw()
  observer = new ResizeObserver(() => {
    // 连续缩放时先拉伸旧位移图，尺寸稳定 80ms 后再重算，避免每帧跑 canvas
    if (surface.value) setSize(surface.value.clientWidth, surface.value.clientHeight)
    clearTimeout(redrawTimer)
    redrawTimer = setTimeout(draw, 80)
  })
  if (surface.value) observer.observe(surface.value)
})

onBeforeUnmount(() => {
  observer?.disconnect()
  clearTimeout(redrawTimer)
})
</script>

<template>
  <div ref="surface" class="glass-surface" aria-hidden="true">
    <div class="glass-base"/>
    <div class="glass-lens" :style="{backdropFilter: `url(#${filterId})`, WebkitBackdropFilter: `url(#${filterId})`}"/>
    <div class="glass-rim"/>
    <svg class="glass-filter" focusable="false">
      <defs>
        <filter ref="filter" :id="filterId" x="0" y="0" filterUnits="userSpaceOnUse" color-interpolation-filters="sRGB">
          <feImage ref="image" x="0" y="0" preserveAspectRatio="none" result="displacement"/>
          <feDisplacementMap in="SourceGraphic" in2="displacement" scale="20" xChannelSelector="R" yChannelSelector="G"/>
        </filter>
      </defs>
    </svg>
  </div>
</template>

<style scoped>
/* 父元素需要 position: relative 与圆角；本组件放在第一个子元素，其余内容 position: relative; z-index: 1 */
.glass-surface {
  position: absolute;
  inset: 0;
  z-index: 0;
  border-radius: inherit;
  overflow: hidden;
  pointer-events: none;
}

.glass-base,
.glass-lens,
.glass-rim {
  position: absolute;
  inset: 0;
  border-radius: inherit;
}

.glass-base {
  -webkit-backdrop-filter: blur(2px) saturate(1.4);
  backdrop-filter: blur(2px) saturate(1.4);
}

/* 薄色层 + 上沿与左沿的高光、下沿一道暗线 */
.glass-surface::before {
  content: '';
  position: absolute;
  inset: 0;
  z-index: 1;
  border-radius: inherit;
  background: linear-gradient(135deg,
      color-mix(in srgb, var(--jus-color-icarus-surface) 38%, transparent),
      color-mix(in srgb, var(--jus-color-icarus-surface) 22%, transparent) 48%,
      color-mix(in srgb, var(--jus-color-icarus-surface) 32%, transparent));
  box-shadow: inset 0 1px 1px rgb(255 255 255 / 90%),
              inset 1px 0 1px rgb(255 255 255 / 58%),
              inset 0 -1px 1px color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 16%, transparent);
}

.glass-surface::after {
  content: '';
  position: absolute;
  inset: 2px;
  z-index: 1;
  border-radius: inherit;
  box-shadow: inset 0 2px 3px rgb(255 255 255 / 48%), inset 0 -2px 3px rgb(255 255 255 / 36%);
}

/* 1px 渐变描边：mask 只留出边框那一圈 */
.glass-rim {
  z-index: 2;
  padding: 1px;
  background: linear-gradient(135deg, #fff, rgb(255 255 255 / 20%) 26%,
      color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 14%, transparent) 46%,
      rgb(255 255 255 / 85%) 74%, rgb(255 255 255 / 30%));
  -webkit-mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  -webkit-mask-composite: xor;
  mask: linear-gradient(#fff 0 0) content-box, linear-gradient(#fff 0 0);
  mask-composite: exclude;
}

.glass-filter {
  position: absolute;
  width: 0;
  height: 0;
}

[data-theme="dark"] .glass-surface::before {
  background: linear-gradient(135deg,
      color-mix(in srgb, var(--jus-color-icarus-surface) 58%, transparent),
      color-mix(in srgb, var(--jus-color-icarus-surface) 44%, transparent) 48%,
      color-mix(in srgb, var(--jus-color-icarus-surface) 52%, transparent));
  box-shadow: inset 0 1px 1px rgb(255 255 255 / 12%), inset 1px 0 1px rgb(255 255 255 / 6%), inset 0 -1px 1px rgb(0 0 0 / 40%);
}

[data-theme="dark"] .glass-surface::after {
  box-shadow: inset 0 2px 3px rgb(255 255 255 / 4%), inset 0 -2px 3px rgb(255 255 255 / 2%);
}

[data-theme="dark"] .glass-rim {
  /* 暗色边缘统一用很暗的亮边（最亮 12%），在近黑背景上不会变成一圈白边 */
  background: linear-gradient(135deg, rgb(255 255 255 / 12%), rgb(255 255 255 / 2%) 26%, rgb(0 0 0 / 20%) 46%,
      rgb(255 255 255 / 8%) 74%, rgb(255 255 255 / 3%));
}

@media (prefers-reduced-transparency: reduce) {
  .glass-base { background: var(--jus-color-icarus-surface); -webkit-backdrop-filter: none; backdrop-filter: none; }
  .glass-lens { display: none; }
}

@supports not ((backdrop-filter: blur(1px)) or (-webkit-backdrop-filter: blur(1px))) {
  .glass-base { background: var(--jus-color-icarus-surface); }
  .glass-lens { display: none; }
}
</style>
