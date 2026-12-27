<script setup lang="ts">
// 一个通知渠道：邮件，或向一个网址 POST 一段 JSON。常见的几家给好模板，填网址就行。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import { del, post, put, type Channel } from '@/api'
import { useSubmit } from '@/form'

const props = defineProps<{ modelValue: boolean; channel: Channel | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>()
const { t } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

const TEMPLATES: Record<string, { url: string; body: string }> = {
  telegram: { url: 'https://api.telegram.org/bot<TOKEN>/sendMessage', body: '{"chat_id":"<CHAT_ID>","text":"{title}\\n{detail}\\n{time}"}' },
  bark: { url: 'https://api.day.app/<KEY>', body: '{"title":"{title}","body":"{detail}\\n{time}","group":"Argus"}' },
  discord: { url: 'https://discord.com/api/webhooks/<ID>/<TOKEN>', body: '{"content":"**{title}**\\n{detail}\\n{time}"}' },
  custom: { url: '', body: '{"title":"{title}","detail":"{detail}","time":"{time}"}' },
}
const NAMES: Record<string, string> = { telegram: 'Telegram', bark: 'Bark', discord: 'Discord' }

/** kind：mail，或某个模板的名字；已有的 Webhook 一律当作自定义。 */
const form = reactive({ kind: 'mail', name: '', url: '', body: '', enabled: true })
const errors = reactive<Record<string, string>>({})
const outcome = ref<{ ok: boolean; error: string | null } | null>(null)
watch(() => props.modelValue, (open) => {
  if (!open) return
  const c = props.channel
  Object.assign(form, { kind: c ? (c.kind === 'mail' ? 'mail' : 'custom') : 'mail', name: c?.name ?? t('channel.kind.mail'), url: c?.url ?? '', body: c?.body ?? '', enabled: c?.enabled ?? true })
  for (const k of Object.keys(errors)) delete errors[k]
  outcome.value = null
  reset()
}, { immediate: true })

const label = (k: string) => NAMES[k] ?? t(`channel.kind.${k}`)
const kinds = computed(() => ['mail', 'telegram', 'bark', 'discord', 'custom'].map((k) => ({ value: k, label: label(k) })))
function pick(k: string) {
  // 名字还是上一种的默认名就跟着换；自己起的不动
  if (!form.name.trim() || form.name === label(form.kind)) form.name = label(k)
  form.kind = k
  if (k !== 'mail') Object.assign(form, TEMPLATES[k])
}
const close = () => emit('update:modelValue', false)

function check() {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!form.name.trim()) errors.name = t('form.required')
  if (form.kind !== 'mail') {
    if (!/^https?:\/\/[^\s/]+/.test(form.url.trim()) || /<[A-Z_]+>/.test(form.url)) errors.url = t('channel.err.url')
    try {
      JSON.parse(form.body.replace(/\{(title|detail|time)\}/g, 'x') || '{}')
      if (/<[A-Z_]+>/.test(form.body)) errors.body = t('channel.err.fill')
    } catch {
      errors.body = t('channel.err.body')
    }
  }
  return !Object.keys(errors).length
}
const body = () => ({ name: form.name, kind: form.kind === 'mail' ? 'mail' : 'webhook', url: form.kind === 'mail' ? '' : form.url, body: form.kind === 'mail' ? '' : form.body, enabled: form.enabled })
async function save() {
  if (check() && (await run(() => (props.channel ? put(`/channels/${props.channel.id}`, body()) : post('/channels', body()))))) {
    emit('saved')
    close()
  }
}
/** 测的是屏幕上这一份，所以先存再发。 */
async function test() {
  outcome.value = null
  if (!check()) return
  await run(async () => {
    await put(`/channels/${props.channel!.id}`, body())
    emit('saved')
    outcome.value = await post(`/channels/${props.channel!.id}/test`)
  })
}
async function remove() {
  if (sure('remove') && (await run(() => del(`/channels/${props.channel!.id}`)))) {
    emit('saved')
    close()
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="t(channel ? 'channel.edit' : 'settings.add_channel')" @update:model-value="emit('update:modelValue', $event)">
    <form class="h-grid" @submit.prevent="save">
      <Field v-if="!channel" :model-value="form.kind" type="select" :label="t('channel.f.kind')" :options="kinds" @update:model-value="pick" />
      <Field v-model="form.name" :class="{ span: !!channel }" :label="t('form.name')" :maxlength="60" :error="errors.name" />
      <template v-if="form.kind !== 'mail'">
        <Field v-model="form.url" class="span" :label="t('channel.f.url')" :maxlength="1000" :error="errors.url" />
        <Field v-model="form.body" class="span" type="textarea" :label="t('channel.f.body')" :maxlength="4000" :error="errors.body" :hint="t('channel.f.body_hint', { list: '{title} {detail} {time}' })" />
      </template>
      <p v-else class="h-hint span">{{ t('channel.mail_hint') }}</p>
      <label class="check span"><input v-model="form.enabled" type="checkbox" /><span>{{ t('form.enabled') }}</span></label>
      <button type="submit" hidden />
    </form>
    <p v-if="failure || (outcome && !outcome.ok)" class="h-error" role="alert">{{ failure || t('channel.test_failed', { e: outcome!.error ?? '' }) }}</p>
    <p v-else-if="outcome" class="h-hint" role="status">{{ t(form.kind === 'mail' ? 'channel.test_mail' : 'channel.test_ok') }}</p>
    <template #footer>
      <template v-if="channel">
        <button type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'form.delete_sure' : 'form.delete') }}</button>
        <button type="button" class="btn" :disabled="busy" @click="test">{{ t('channel.test') }}</button>
      </template>
      <span class="spacer" />
      <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
    </template>
  </HDialog>
</template>
