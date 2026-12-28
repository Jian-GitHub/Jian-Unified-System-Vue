<script setup lang="ts">
// 添加或修改一项服务：探什么、怎么算好、谁来探。

import { computed, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import ServerPicker from '@/components/ServerPicker.vue'
import { del, me, post, put, type Kind, type Service } from '@/api'
import { useSubmit, whole } from '@/form'

const props = defineProps<{ modelValue: boolean; service: Service | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; removed: [] }>()
const { t } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

const blank = { name: '', alias: '', kind: 'http' as Kind, target: '', expect: '', every_s: '60', timeout_s: '10', tolerance: '3', panel: true, servers: [] as number[], notify: true, paused: false, sort: '0' }
const form = reactive({ ...blank })
const errors = reactive<Record<string, string>>({})
watch(() => props.modelValue, (open) => {
  if (!open) return
  const s = props.service
  Object.assign(form, blank, { servers: [] }, s && { ...s, name: s.original, alias: s.name !== s.original ? s.name : '', servers: [...s.servers], every_s: String(s.every_s), timeout_s: String(s.timeout_s), tolerance: String(s.tolerance), sort: String(s.sort) })
  for (const k of Object.keys(errors)) delete errors[k]
  reset()
}, { immediate: true })

// 没有配置 Prometheus、或集群不是这个账户的，就不给“指标”
const kinds = computed(() => (['http', 'tcp', 'ping', 'metric'] as Kind[]).filter((k) => k !== 'metric' || me.value?.metrics || form.kind === 'metric').map((k) => ({ value: k, label: t(`service.kind.${k}`) })))
const close = () => emit('update:modelValue', false)

const shapes: Record<Kind, RegExp> = { http: /^https?:\/\/[^\s/?#]+/, tcp: /^[^\s/]+:\d{1,5}$/, ping: /^[^\s/?#@]+$/, metric: /\S/ }
async function save() {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!form.name.trim()) errors.name = t('form.required')
  if (!shapes[form.kind].test(form.target.trim())) errors.target = t(`service.err.${form.kind}`)
  const every_s = whole(form.every_s, 10, 86_400)
  const timeout_s = whole(form.timeout_s, 1, 60)
  const tolerance = whole(form.tolerance, 1, 100)
  const sort = whole(form.sort, -1_000_000, 1_000_000)
  if (every_s === null) errors.every_s = t('form.between', { a: 10, b: 86400 })
  if (timeout_s === null) errors.timeout_s = t('form.between', { a: 1, b: 60 })
  if (tolerance === null) errors.tolerance = t('form.between', { a: 1, b: 100 })
  if (sort === null) errors.sort = t('form.number')
  if (form.kind !== 'metric' && !form.panel && !form.servers.length) errors.from = t('service.err.from')
  if (Object.keys(errors).length) return
  const body = { name: form.name, kind: form.kind, target: form.target, expect: form.kind === 'http' ? form.expect : '', every_s, timeout_s, tolerance, panel: form.panel, servers: form.servers, notify: form.notify, paused: form.paused, sort }
  const saved = await run(async () => {
    const id = props.service?.id
    if (!id) return post('/services', body)
    await put(`/services/${id}`, body)
    await put('/alias', { thing: `service:${id}`, alias: form.alias })
  })
  if (saved) close()
}
async function remove() {
  if (sure('remove') && (await run(() => del(`/services/${props.service!.id}`)))) {
    emit('removed')
    close()
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="t(service ? 'service.edit' : 'settings.add_service')" @update:model-value="emit('update:modelValue', $event)">
    <form class="h-grid" @submit.prevent="save">
      <div class="span two">
        <Field v-model="form.name" :label="t('form.name')" :maxlength="60" :error="errors.name" />
        <Field v-model="form.kind" type="select" :label="t('service.f.kind')" :options="kinds" />
      </div>
      <Field v-if="service" v-model="form.alias" class="span" :label="t('alias.field')" :maxlength="60" :hint="t('alias.field_hint')" />
      <Field v-model="form.target" :class="{ span: form.kind !== 'http' }" :label="t(`service.f.target.${form.kind}`)" :error="errors.target" />
      <Field v-if="form.kind === 'http'" v-model="form.expect" :label="t('service.f.expect')" :maxlength="200" />
      <div class="span three">
        <Field v-model="form.every_s" type="number" :label="t('service.f.every')" :error="errors.every_s" />
        <Field v-model="form.timeout_s" type="number" :label="t('service.f.timeout')" :error="errors.timeout_s" />
        <Field v-model="form.tolerance" type="number" :label="t('service.f.tolerance')" :error="errors.tolerance" />
      </div>
      <div v-if="form.kind !== 'metric'" class="span">
        <h3 class="h-group-title">{{ t('service.seen_from') }}</h3>
        <ServerPicker v-model="form.servers">
          <label class="check"><input v-model="form.panel" type="checkbox" /><span>{{ t('service.panel') }}</span></label>
        </ServerPicker>
        <p v-if="errors.from" class="h-error" role="alert">{{ errors.from }}</p>
      </div>
      <div class="span switches">
        <label class="check"><input v-model="form.notify" type="checkbox" /><span>{{ t('service.f.notify') }}</span></label>
        <label class="check"><input v-model="form.paused" type="checkbox" /><span>{{ t('service.f.paused') }}</span></label>
      </div>
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <p v-else-if="asking" class="h-error" role="alert">{{ t('service.confirm_remove') }}</p>
    <template #footer>
      <button v-if="service" type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'form.delete_sure' : 'form.delete') }}</button>
      <span class="spacer" />
      <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
    </template>
  </HDialog>
</template>

<style scoped>
.three { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: .875rem; }
.h-group-title { margin: .25rem 0; }
.switches { display: flex; flex-wrap: wrap; gap: 0 2rem; }
@media (max-width: 560px) { .three { gap: .5rem; } }
</style>
