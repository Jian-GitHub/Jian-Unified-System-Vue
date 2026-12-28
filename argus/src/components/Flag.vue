<script setup lang="ts">
// 国旗：图形而不是表情符号（Windows 不画国旗表情）。每面旗是单独的文件，用到才取。
// 哪些地区不画旗见 format.ts 的 hasFlag；它们的图也不打包。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { regionName } from '@/format'

const flags = import.meta.glob<string>(['../../node_modules/flag-icons/flags/4x3/??.svg', '!**/{tw,ps,xk,eh}.svg'], { eager: true, query: '?url&no-inline', import: 'default' })
const props = defineProps<{ code: string }>()
const { locale } = useI18n()
const src = computed(() => flags[`../../node_modules/flag-icons/flags/4x3/${props.code.toLowerCase()}.svg`])
</script>

<template>
  <img v-if="src" class="flag" :src="src" :alt="regionName(code, locale)" :title="regionName(code, locale)" />
</template>

<style scoped>
.flag { flex: none; width: 1.125rem; height: .84375rem; border-radius: 2px; object-fit: cover; box-shadow: 0 0 0 .5px rgb(0 0 0 / 18%); }
</style>
