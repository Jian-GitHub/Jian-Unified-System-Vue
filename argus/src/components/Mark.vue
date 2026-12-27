<script setup lang="ts">
// 一个圆，一道开口：一只睁着的眼。Argus 是百眼巨人，永远有眼睛醒着。页头、启动画面、登录说明页共用。
// 只有黑白：浅色里是黑，深色里是白。四边裁到图形边缘，好与文字的左缘对齐。favicon.svg 里是同一个图形。

/** blink：隔几秒眨一下，用在启动画面；系统要求减少动态效果时不动。 */
defineProps<{ blink?: boolean }>()
const still = matchMedia('(prefers-reduced-motion: reduce)').matches
const open = 'M1 16A15 15 0 0 1 31 16Q16 6 1 16ZM31 16A15 15 0 0 1 1 16Q16 26 31 16Z'
const shut = 'M1 16A15 15 0 0 1 31 16Q16 14.8 1 16ZM31 16A15 15 0 0 1 1 16Q16 17.2 31 16Z'
</script>

<template>
  <svg class="argus-mark" viewBox="1 1 30 30" fill="currentColor" aria-hidden="true">
    <path :d="open">
      <!-- 用 SMIL：Safari 不支持在 CSS 里让 d 动起来 -->
      <animate v-if="blink && !still" attributeName="d" dur="2.4s" repeatCount="indefinite" calcMode="spline"
               :values="[open, open, shut, open].join(';')" keyTimes="0;.7;.82;1" keySplines="0 0 1 1;.5 0 .8 .4;.2 .6 .3 1" />
    </path>
  </svg>
</template>

<style>
.argus-mark { color: #000; }
[data-theme="dark"] .argus-mark { color: #fff; }
</style>
