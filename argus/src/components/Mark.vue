<script setup lang="ts">
// 一道弧、一个环：抬起的眼睑和醒着的眼。Argus 是百眼巨人。页头、启动画面、登录说明页共用。
// 只有线条、只有黑白：浅色里是黑，深色里是白；笔画粗细与 Apollo 的线条图标一致。四边裁到笔画边缘，好与文字的左缘对齐。
// favicon.svg 里是同一个图形，笔画加粗，小尺寸才看得清。

/** watch：眼睛左右各看一眼，用在启动画面。 */
defineProps<{ watch?: boolean }>()
</script>

<template>
  <svg class="argus-mark" :class="{ watch }" viewBox="1 7 30 17.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" aria-hidden="true">
    <path d="M2 17.5C5.5 11 10.5 8 16 8S26.5 11 30 17.5" />
    <circle cx="16" cy="18.5" r="5" />
  </svg>
</template>

<style>
.argus-mark { color: #000; }
[data-theme="dark"] .argus-mark { color: #fff; }
.argus-mark.watch circle { animation: argus-watch 3.2s cubic-bezier(.6, 0, .3, 1) infinite; }
@keyframes argus-watch { 0%, 12%, 88%, 100% { transform: none; } 28%, 42% { transform: translateX(-4px); } 60%, 74% { transform: translateX(4px); } }
@media (prefers-reduced-motion: reduce) { .argus-mark.watch circle { animation: none; } }
</style>
