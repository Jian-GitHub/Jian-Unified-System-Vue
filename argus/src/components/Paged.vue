<script setup lang="ts" generic="T">
// 把一个长列表切成页：里面怎么画由用的地方写，这里只给出这一页的几条。第几页记在网址里，点进详情再返回还在原处。

import { computed, nextTick, ref, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import Pager, { size } from '@/components/Pager.vue'

/** `of`：这是什么条件下的列表；条件变了就回到第一页，只是读数刷新则留在原页。 */
const props = defineProps<{ items: T[]; name: string; of?: string }>()
const route = useRoute()
const router = useRouter()
const root = ref<HTMLElement | null>(null)
const key = `p-${props.name}`
const page = computed(() => {
  const want = Math.floor(Number(route.query[key])) || 1
  return Math.min(Math.max(1, want), Math.max(1, Math.ceil(props.items.length / size.value)))
})
const rows = computed(() => props.items.slice((page.value - 1) * size.value, page.value * size.value))
const put = (n: number) => router.replace({ query: { ...route.query, [key]: n > 1 ? String(n) : undefined } })
async function turn(n: number) {
  await put(n)
  await nextTick()
  // 短的那页会让翻页条往上跳；列表的开头若已滚出屏幕，就把它带回来
  if (root.value && root.value.getBoundingClientRect().top < 0) root.value.scrollIntoView({ block: 'start', behavior: 'smooth' })
}
watch(() => props.of, () => route.query[key] && put(1))
</script>

<template>
  <div ref="root" class="paged">
    <slot :rows="rows" />
    <Pager :total="items.length" :page="page" @update:page="turn" />
  </div>
</template>

<style scoped>
.paged { scroll-margin-top: 5.5rem; }
</style>
