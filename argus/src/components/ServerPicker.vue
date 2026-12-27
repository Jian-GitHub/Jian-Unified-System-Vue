<script setup lang="ts">
// 选几台服务器：一行一个勾选框，多了自己滚动。

import Flag from '@/components/Flag.vue'
import { live } from '@/api'

const props = defineProps<{ modelValue: number[] }>()
const emit = defineEmits<{ 'update:modelValue': [number[]] }>()
const toggle = (id: number) => emit('update:modelValue', props.modelValue.includes(id) ? props.modelValue.filter((x) => x !== id) : [...props.modelValue, id])
</script>

<template>
  <div class="h-scroll picker">
    <slot />
    <label v-for="s in live.servers.value" :key="s.id" class="check">
      <input type="checkbox" :checked="modelValue.includes(s.id)" @change="toggle(s.id)" />
      <Flag v-if="s.region" :code="s.region" /><span>{{ s.name }}</span>
    </label>
  </div>
</template>

<style scoped>
.picker { max-height: 11.5rem; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 0 1rem; }
.picker span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
@media (max-width: 560px) { .picker { grid-template-columns: minmax(0, 1fr); max-height: 6.5rem; } }
</style>
