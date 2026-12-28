<script lang="ts">
import { ref } from 'vue'

export const SIZES = [10, 20, 50, 100] as const
const KEY = 'argus.page-size'
const kept = Number(localStorage.getItem(KEY))
/** 每页几条：全应用一个选择，记在这台设备上。 */
export const size = ref<number>(SIZES.includes(kept as 10) ? kept : 20)
</script>

<script setup lang="ts">
// 翻页条：第几条到第几条、每页几条、前后翻。最小的一页都装得下时，整条不出现。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'

const props = defineProps<{ total: number; page: number }>()
const emit = defineEmits<{ 'update:page': [number] }>()
const { t } = useI18n()
const pages = computed(() => Math.max(1, Math.ceil(props.total / size.value)))
const first = computed(() => (props.page - 1) * size.value + 1)
const resize = (e: Event) => {
  const n = Number((e.target as HTMLSelectElement).value)
  // 换大小后，刚才最上面的那条仍在这一页里
  const page = Math.floor((first.value - 1) / n) + 1
  size.value = n
  localStorage.setItem(KEY, String(n))
  emit('update:page', page)
}
</script>

<template>
  <nav v-if="total > SIZES[0]" class="pager" :aria-label="t('pager.label')">
    <span class="count" role="status">{{ t('pager.shown', { a: first, b: Math.min(total, first + size - 1), n: total }) }}</span>
    <label class="popup">
      <span class="visually-hidden">{{ t('pager.size') }}</span>
      <select :value="size" @change="resize"><option v-for="n in SIZES" :key="n" :value="n">{{ t('pager.per', { n }) }}</option></select>
    </label>
    <div class="turn">
      <button type="button" class="edge" :disabled="page <= 1" :aria-label="t('pager.first')" @click="emit('update:page', 1)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M4 3.5v9M12 3.5 7.5 8l4.5 4.5" /></svg></button>
      <button type="button" :disabled="page <= 1" :aria-label="t('pager.prev')" @click="emit('update:page', page - 1)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M10 3.5 5.5 8l4.5 4.5" /></svg></button>
      <span class="at">{{ page }} / {{ pages }}</span>
      <button type="button" :disabled="page >= pages" :aria-label="t('pager.next')" @click="emit('update:page', page + 1)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M6 3.5 10.5 8 6 12.5" /></svg></button>
      <button type="button" class="edge" :disabled="page >= pages" :aria-label="t('pager.last')" @click="emit('update:page', pages)"><svg viewBox="0 0 16 16" aria-hidden="true"><path d="M12 3.5v9M4 3.5 8.5 8 4 12.5" /></svg></button>
    </div>
  </nav>
</template>

<style scoped>
.pager { display: flex; flex-wrap: wrap; align-items: center; gap: .5rem .875rem; margin-top: .75rem; font-size: max(12px, .8125rem); color: var(--jus-text-on-backdrop-secondary); }
.count { flex: 1 1 auto; font-variant-numeric: tabular-nums; }
.turn { display: flex; align-items: center; border-radius: .5rem; background: color-mix(in srgb, var(--jus-color-icarus-surface) 70%, transparent); box-shadow: inset 0 0 0 .5px var(--jus-color-global-neutrals-text-dividers); }
.turn button { width: 2.25rem; height: 2.25rem; padding: 0; border: 0; border-radius: .5rem; background: none; color: var(--jus-color-global-text-blue); cursor: pointer; display: inline-flex; align-items: center; justify-content: center; }
.turn button:disabled { color: var(--jus-color-global-neutrals-text-secondary); opacity: .4; cursor: default; }
.turn button:hover:not(:disabled) { background: color-mix(in srgb, var(--jus-color-global-icon-blue) 10%, transparent); }
.turn button:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -2px; }
.turn svg { width: 1rem; height: 1rem; fill: none; stroke: currentColor; stroke-width: 1.6; stroke-linecap: round; stroke-linejoin: round; }
.at { min-width: 3rem; text-align: center; font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-primary); }
@media (pointer: coarse) { .turn button { width: 44px; height: 44px; } }
@media (max-width: 479px) { .count { flex-basis: 100%; } .turn { margin-left: auto; } }
@media (max-width: 359px) { .edge { display: none; } }
</style>
