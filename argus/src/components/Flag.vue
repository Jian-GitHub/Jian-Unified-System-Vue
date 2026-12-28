<script setup lang="ts">
// 国旗：图形而不是表情符号（Windows 不画国旗表情）。每面旗是单独的文件，用到才取。
// 旗帜或地位有争议的地区不画旗，画同样大小的代码牌：面板只说请求从哪里来，不替任何一方表态。iOS 那边是 Parts.swift 的 Flag，两边一致。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { regionName } from '@/format'

const flags = import.meta.glob<string>(['../../node_modules/flag-icons/flags/4x3/??.svg', '!**/{tw,ps,xk,eh}.svg'], { eager: true, query: '?url&no-inline', import: 'default' })
const PLAIN = new Set(['TW', 'PS', 'XK', 'EH'])
const props = defineProps<{ code: string }>()
const { locale } = useI18n()
const plain = computed(() => PLAIN.has(props.code.toUpperCase()))
const src = computed(() => flags[`../../node_modules/flag-icons/flags/4x3/${props.code.toLowerCase()}.svg`])
</script>

<template>
  <span v-if="plain" class="flag code" role="img" :aria-label="regionName(code, locale)" :title="regionName(code, locale)">{{ code.toUpperCase() }}</span>
  <img v-else-if="src" class="flag" :src="src" :alt="regionName(code, locale)" :title="regionName(code, locale)" />
</template>

<style scoped>
.flag { flex: none; width: 1.125rem; height: .84375rem; border-radius: 2px; object-fit: cover; box-shadow: 0 0 0 .5px rgb(0 0 0 / 18%); }
.code { display: inline-flex; align-items: center; justify-content: center; background: rgb(128 128 128 / 22%); color: var(--jus-color-global-neutrals-text-secondary); font-size: max(8px, .5625rem); font-weight: 600; line-height: 1; letter-spacing: 0; }
</style>
