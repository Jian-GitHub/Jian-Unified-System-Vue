<script setup lang="ts">
// 四只眼，一只醒着：百眼巨人阿耳戈斯的眼睛轮流睡，永远有几只睁开。页头、启动画面、登录说明页共用。
// 只有黑白：浅色里是黑，深色里是白。四边裁到图形边缘，好与文字的左缘对齐。favicon.svg 里是同一个图形。
</script>

<template>
  <svg class="argus-mark" viewBox="1 1 30 30" fill="currentColor" fill-rule="evenodd" aria-hidden="true">
    <path d="M8.5 1a7.5 7.5 0 1 0 0 15a7.5 7.5 0 0 0 0-15ZM8.5 16a7.5 7.5 0 1 0 0 15a7.5 7.5 0 0 0 0-15ZM23.5 16a7.5 7.5 0 1 0 0 15a7.5 7.5 0 0 0 0-15ZM23.5 1a7.5 7.5 0 1 0 0 15a7.5 7.5 0 0 0 0-15ZM23.5 4.2a4.3 4.3 0 1 1 0 8.6a4.3 4.3 0 0 1 0-8.6Z" />
  </svg>
</template>

<style>
.argus-mark { color: #000; }
[data-theme="dark"] .argus-mark { color: #fff; }
</style>
