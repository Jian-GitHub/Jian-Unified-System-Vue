<script setup lang="ts">
// 连线的列表：图的文字版，手机上比图好读。每行点进去是这条线的详情。

import { useI18n } from 'vue-i18n'
import Paged from '@/components/Paged.vue'
import type { FlowEdge, FlowNode } from '@/api'
import { edgeLink, errors, failing, nodeName, plainTcp, rate, tone } from '@/flow'
import { ms, speed } from '@/format'

/** side：只写对面那一端（工作负载的详情页里，这一端就是它自己）。 */
const props = defineProps<{ edges: FlowEdge[]; nodes: FlowNode[]; range: string; side?: 'from' | 'to'; of?: string }>()
const { t } = useI18n()
const node = (id: string) => props.nodes.find((n) => n.id === id) ?? { kind: 'workload' as const, name: id, ns: '' }
const name = (id: string) => nodeName(node(id), t)
const sub = (e: FlowEdge) => {
  const refused = e.rps > 0 ? e.refused / e.rps : 0
  return [
    props.side ? node(e[props.side]).ns : '',
    e.protocols.join(' + ').toUpperCase(),
    e.p95 !== null ? `p95 ${ms(e.p95)}` : '',
    refused > 0 ? `4xx ${errors(refused)}` : '',
  ].filter(Boolean).join(' · ')
}
</script>

<template>
  <Paged v-slot="{ rows }" :items="edges" :name="side ?? 'lines'" :of="of">
  <div class="list">
    <router-link v-for="e in rows" :key="`${e.from}>${e.to}`" :to="edgeLink(e, range)" class="row">
      <i class="dot" :class="plainTcp(e) ? 'total' : tone(failing(e))" />
      <div class="row-main">
        <div class="row-title">
          <template v-if="side">{{ name(e[side]) }}</template>
          <template v-else><span class="end">{{ name(e.from) }}</span> <span class="end"><span class="arrow" aria-hidden="true">→</span><span class="visually-hidden">{{ t('traffic.to') }}</span>{{ name(e.to) }}</span></template>
        </div>
        <div class="row-sub">{{ sub(e) }}</div>
      </div>
      <div class="row-end">
        <span class="num">{{ plainTcp(e) ? speed(e.bytes) : rate(e.rps, t) }}</span>
        <span v-if="e.failed > 0" class="bad">{{ t('traffic.err', { v: errors(failing(e)) }) }}</span>
      </div>
      <svg class="row-chevron" viewBox="0 0 8 14" aria-hidden="true"><path d="m1 1 6 6-6 6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" /></svg>
    </router-link>
  </div>
  </Paged>
</template>

<style scoped>
.row-title { white-space: normal; overflow-wrap: anywhere; }
.end { display: inline-block; max-width: 100%; }
.row-sub { white-space: normal; }
.arrow { margin: 0 .375rem 0 .125rem; color: var(--jus-color-global-neutrals-text-secondary); }
.num { font-size: max(12px, .875rem); font-weight: 600; }
.bad { font-size: max(11px, .75rem); color: var(--jus-color-global-functional-error-text); font-variant-numeric: tabular-nums; }
</style>
