<script setup lang="ts">
// 一张翻页牌。数字变了，上半页带着旧数字翻下来，下半页接着翻出新数字。
import { ref, watch } from 'vue'

const props = defineProps<{ digit: string }>()

const old = ref(props.digit)
/** 每翻一次加一：换 key 让动画重新开始。 */
const turn = ref(0)

watch(
  () => props.digit,
  (_, before) => {
    old.value = before
    turn.value++
  },
)
</script>

<template>
  <span class="card">
    <span class="half top"><b>{{ digit }}</b></span>
    <span :key="`rest${turn}`" class="half bottom" :class="{ covered: turn }"><b>{{ turn ? old : digit }}</b></span>
    <template v-if="turn">
      <span :key="`fall${turn}`" class="half top fall"><b>{{ old }}</b></span>
      <span :key="`land${turn}`" class="half bottom land"><b>{{ digit }}</b></span>
    </template>
  </span>
</template>

<style scoped>
.card {
  position: relative;
  width: var(--w);
  height: calc(var(--w) * 1.5);
  perspective: calc(var(--w) * 5);
  border-radius: var(--r);
  box-shadow: var(--card-shadow);
}

.half {
  position: absolute;
  inset-inline: 0;
  height: 50%;
  overflow: hidden;
  background: var(--card);
  color: var(--digit);
  backface-visibility: hidden;
  transition:
    background-color 0.3s,
    color 0.3s;
}

.top {
  top: 0;
  border-radius: var(--r) var(--r) 0 0;
  transform-origin: bottom;
}

.bottom {
  bottom: 0;
  border-radius: 0 0 var(--r) var(--r);
  transform-origin: top;
}

/* 中缝 */
.bottom::before {
  content: '';
  position: absolute;
  inset: 0 0 auto;
  height: max(1px, calc(var(--w) * 0.015));
  background: var(--page);
  z-index: 1;
  transition: background-color 0.3s;
}

b {
  position: absolute;
  inset-inline: 0;
  height: 200%;
  font-size: calc(var(--w) * 1.36);
  line-height: calc(var(--w) * 1.5);
  text-align: center;
}

.top b {
  top: 0;
}

.bottom b {
  bottom: 0;
}

.fall {
  animation: fall 0.28s ease-in both;
}

.land {
  animation: land 0.28s 0.28s ease-out both;
}

@keyframes fall {
  to {
    transform: rotateX(-90deg);
    filter: brightness(0.7);
  }
}

@keyframes land {
  from {
    transform: rotateX(90deg);
    filter: brightness(0.7);
  }
}

/* 减弱动态效果：不翻，直接换 */
@media (prefers-reduced-motion: reduce) {
  .fall {
    display: none;
  }

  .land {
    animation: none;
  }
}
</style>
