<script setup lang="ts">
// 一条告警规则：什么读数，高到多少，持续多久，看哪些机器。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import ServerPicker from '@/components/ServerPicker.vue'
import { del, METRICS, post, put, type Metric, type Rule } from '@/api'
import { useSubmit } from '@/form'
import { span } from '@/format'

const props = defineProps<{ modelValue: boolean; rule: Rule | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>()
const { t, locale } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

const form = reactive({ metric: 'cpu' as Metric, above: '90', for_s: '300', scope: 'all', servers: [] as number[], enabled: true })
const error = ref('')
const serversError = ref('')
watch(() => props.modelValue, (open) => {
  if (!open) return
  const r = props.rule
  Object.assign(form, { metric: r?.metric ?? 'cpu', above: String(r?.above ?? 90), for_s: String(r?.for_s ?? 300), scope: r?.servers.length ? 'some' : 'all', servers: [...(r?.servers ?? [])], enabled: r?.enabled ?? true })
  error.value = serversError.value = ''
  reset()
}, { immediate: true })

const metrics = computed(() => METRICS.map((m) => ({ value: m, label: t(`rule.metric.${m}`) })))
const holds = computed(() =>
  [...new Set([0, 30, 60, 120, 300, 600, 1800, 3600, Number(form.for_s)])].sort((a, b) => a - b).map((s) => ({ value: String(s), label: s ? span(s, locale.value, 'long') : t('rule.at_once') })),
)
const scopes = computed(() => ['all', 'some'].map((s) => ({ value: s, label: t(`rule.scope.${s}`) })))
const percent = computed(() => ['cpu', 'memory', 'disk'].includes(form.metric))
const close = () => emit('update:modelValue', false)

async function save() {
  const above = Number(form.above.trim())
  const wrong = form.metric !== 'offline' && (!form.above.trim() || !Number.isFinite(above) || above < 0 || (percent.value && (above < 1 || above > 100)))
  error.value = wrong ? (percent.value ? t('form.between', { a: 1, b: 100 }) : t('form.number')) : ''
  // 空名单的意思是“全部”，所以选了“指定”就得真的选
  serversError.value = form.scope === 'some' && !form.servers.length ? t('rule.err.servers') : ''
  if (error.value || serversError.value) return
  const body = { metric: form.metric, above: form.metric === 'offline' ? 0 : above, for_s: Number(form.for_s), servers: form.scope === 'some' ? form.servers : [], enabled: form.enabled }
  if (await run(() => (props.rule ? put(`/rules/${props.rule.id}`, body) : post('/rules', body)))) {
    emit('saved')
    close()
  }
}
async function remove() {
  if (sure('remove') && (await run(() => del(`/rules/${props.rule!.id}`)))) {
    emit('saved')
    close()
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="t(rule ? 'rule.edit' : 'settings.add_rule')" @update:model-value="emit('update:modelValue', $event)">
    <form class="h-grid" @submit.prevent="save">
      <Field v-model="form.metric" :class="{ span: form.metric === 'offline' }" type="select" :label="t('rule.f.metric')" :options="metrics" />
      <Field v-if="form.metric !== 'offline'" v-model="form.above" type="number" :label="t('rule.f.above', { u: t(`rule.unit.${form.metric}`).trim() || t('rule.no_unit') })" :error="error" :hint="form.metric === 'load' ? t('rule.load_hint') : undefined" />
      <Field v-model="form.for_s" type="select" :label="t('rule.f.for')" :options="holds" />
      <Field v-model="form.scope" type="select" :label="t('rule.f.scope')" :options="scopes" />
      <div v-if="form.scope === 'some'" class="span">
        <ServerPicker v-model="form.servers" />
        <p v-if="serversError" class="h-error" role="alert">{{ serversError }}</p>
      </div>
      <label class="check span"><input v-model="form.enabled" type="checkbox" /><span>{{ t('form.enabled') }}</span></label>
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button v-if="rule" type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'form.delete_sure' : 'form.delete') }}</button>
      <span class="spacer" />
      <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
    </template>
  </HDialog>
</template>
