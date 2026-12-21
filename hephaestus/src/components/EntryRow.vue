<script setup lang="ts">
// 一条工作条目的一行：日期、标题与工作线 · 类型 · 明细、状态徽标、金额（估算带“估”）与时长 · 人数 · 报销。
// 工作页、概览底部的本期工作、点日历某天弹出的当天工作都用它，长得一样、点了都打开编辑。

import { useI18n } from 'vue-i18n'
import { streamName, type Entry } from '@/api'
import { hours, money, tag } from '@/format'

const props = defineProps<{ e: Entry; sameDay?: boolean; hideStream?: boolean; hideDate?: boolean; as?: 'button' | 'div' }>()
const { t, locale } = useI18n()

const title = (e: Entry) => e.title || e.job || t('work.untitled')
const sub = (e: Entry) => {
  const stream = props.hideStream ? '' : streamName(e.stream_id)
  const job = e.title && e.job.toLowerCase() !== stream.toLowerCase() ? e.job : ''
  return [stream, job, e.detail].filter(Boolean).join(' · ')
}
const meta = (e: Entry) =>
  [e.minutes ? hours(e.minutes, locale.value) : '', e.team > 1 ? `×${e.team}` : '', e.expense && e.expense !== '0' ? `+${money(e.expense, locale.value)}` : '']
    .filter(Boolean)
    .join(' · ')
const weekday = (d: string) => new Intl.DateTimeFormat(tag(locale.value), { weekday: 'short' }).format(new Date(d + 'T00:00:00'))
</script>

<template>
  <component :is="as ?? 'button'" :type="(as ?? 'button') === 'button' ? 'button' : undefined" class="row entry-row">
    <div v-if="!hideDate" class="date" :class="{ same: sameDay }"><span class="num">{{ Number(e.date.slice(8, 10)) }}</span><small>{{ weekday(e.date) }}</small></div>
    <div class="row-main">
      <div class="row-title">{{ title(e) }}</div>
      <div v-if="sub(e)" class="row-sub">{{ sub(e) }}</div>
      <div v-if="meta(e)" class="row-sub num meta-phone">{{ meta(e) }}</div>
      <div v-if="e.missing || Object.keys(e.changed).length || e.state !== 'unbilled'" class="flags">
        <span v-if="e.state === 'pending'" class="badge amber">{{ t('state.pending') }}</span>
        <span v-else-if="e.state !== 'unbilled'" class="badge" :class="{ green: e.state === 'paid', blue: e.state === 'drafted' }">
          {{ t(`state.${e.state}`) }}{{ e.invoice_number ? ` · ${e.invoice_number}` : '' }}
        </span>
        <span v-if="Object.keys(e.changed).length" class="badge blue">{{ t('work.edited') }}</span>
        <span v-if="e.missing" class="badge amber">{{ t('entry.missing') }}</span>
      </div>
    </div>
    <div class="row-end">
      <span class="money" :class="{ est: e.pay_basis === 'estimate' }">
        {{ e.pay === null ? '—' : money(e.pay, locale) }}<abbr v-if="e.pay_basis === 'estimate'" class="est-mark" :title="t('work.estimate')">{{ t('work.estimate_short') }}</abbr>
      </span>
      <span v-if="meta(e)" class="row-sub num meta-wide">{{ meta(e) }}</span>
    </div>
    <slot />
  </component>
</template>

<style scoped>
.date { flex: none; width: 2.25rem; display: flex; flex-direction: column; align-items: center; line-height: 1.1; align-self: flex-start; padding-top: .125rem; }
.date .num { font-size: 1.25rem; font-weight: 600; }
/* 同一天的第二条起不再重复日期（读屏仍然读得到） */
.date.same { opacity: 0; }
.date small { font-size: max(11px, .6875rem); color: var(--jus-color-global-neutrals-text-secondary); }
.flags { display: flex; flex-wrap: wrap; gap: .25rem; margin-top: .375rem; }
.money.est { color: var(--jus-color-global-neutrals-text-secondary); }
.est-mark { margin-left: .25rem; font-size: .6875rem; font-weight: 600; text-decoration: none; color: var(--jus-color-global-text-blue); vertical-align: super; }
.meta-phone { display: none; }
@media (max-width: 767px) {
  /* 手机：右侧只留金额，时长、人数、报销换到左边第三行，标题不被挤掉 */
  .meta-wide { display: none; }
  .meta-phone { display: block; }
}
</style>
