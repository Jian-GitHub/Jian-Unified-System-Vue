<script setup lang="ts">
// 修改一台服务器（添加在 AddServerDialog）。换密钥之后换成第二步：带着新密钥的安装命令，只在这里出现一次；
// 命令一跑起来，这里就看到它上线。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import { del, live, me, post, put, type Server } from '@/api'
import { copyText, useSubmit, whole } from '@/form'

/** removing：一打开就停在“确认删除”那一步（详情页的删除按钮）。 */
const props = defineProps<{ modelValue: boolean; server: Server | null; removing?: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; removed: [] }>()
const { t } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

const form = reactive({ name: '', alias: '', region: '', plan: '', expires_on: '', sort: '0' })
const errors = reactive<Record<string, string>>({})
/** 新密钥与它属于谁。 */
const issued = ref<{ id: number; key: string; at: number } | null>(null)
const copied = ref(false)
/** 让探针也数这台机器上 nginx 的流量；要多一项读文件的权限，所以由人来选。 */
const nginx = ref(false)
watch(nginx, () => (copied.value = false))

watch(() => props.modelValue, (open) => {
  if (!open) return
  const s = props.server
  Object.assign(form, { name: s?.original ?? '', alias: s && s.name !== s.original ? s.name : '', region: s?.region ?? '', plan: s?.plan ?? '', expires_on: s?.expires_on ?? '', sort: String(s?.sort ?? 0) })
  for (const k of Object.keys(errors)) delete errors[k]
  issued.value = null
  copied.value = false
  nginx.value = false
  reset()
  if (props.removing) asking.value = 'remove'
}, { immediate: true })

const close = () => emit('update:modelValue', false)
function issue(r: { id: number; key: string }) {
  issued.value = { ...r, at: live.now() }
}

async function save() {
  for (const k of Object.keys(errors)) delete errors[k]
  if (!form.name.trim()) errors.name = t('form.required')
  if (form.region.trim() && !/^[a-z]{2}$/i.test(form.region.trim())) errors.region = t('server.err.region')
  const sort = whole(form.sort, -1_000_000, 1_000_000)
  if (sort === null) errors.sort = t('form.number')
  if (Object.keys(errors).length) return
  const { alias, ...rest } = form
  const body = { ...rest, sort, expires_on: form.expires_on || null }
  const saved = await run(async () => {
    await put(`/servers/${props.server!.id}`, body)
    await put('/alias', { thing: `server:${props.server!.id}`, alias })
  })
  if (saved) close()
}
async function rekey() {
  if (sure('rekey')) await run(async () => issue(await post<{ id: number; key: string }>(`/servers/${props.server!.id}/key`)))
}
async function remove() {
  if (sure('remove') && (await run(() => del(`/servers/${props.server!.id}`)))) {
    emit('removed')
    close()
  }
}
/** 面板停不了那台机器上的探针，得让人自己去卸。 */
const uninstall = computed(() => `curl -fsSL ${me.value?.install_url} | sudo sh -s -- --uninstall`)

const command = computed(() => (issued.value ? `curl -fsSL ${me.value?.install_url} | sudo ARGUS_KEY=${issued.value.key}${nginx.value ? ' ARGUS_NGINX=yes' : ''} sh` : ''))
const connected = computed(() => !!issued.value && (live.servers.value.find((s) => s.id === issued.value!.id)?.last_seen ?? 0) > issued.value.at)
const pre = ref<HTMLElement | null>(null)
async function copy(text = command.value) {
  copied.value = await copyText(text, pre.value)
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="issued ? t('server.install_title') : asking === 'remove' ? t('server.remove_title', { name: server?.name }) : t('server.edit')"
           :subtitle="issued ? t('server.install_body') : undefined" @update:model-value="emit('update:modelValue', $event)">
    <template v-if="issued">
      <pre ref="pre" class="argus-command">{{ command }}</pre>
      <p class="h-hint">{{ t('server.install_once') }}</p>
      <label class="check"><input v-model="nginx" type="checkbox" /><span>{{ t('server.install_nginx') }}</span></label>
      <p v-if="nginx" class="h-hint">{{ t('server.install_nginx_hint') }}</p>
      <p class="wait" role="status"><i class="dot" :class="{ up: connected }" />{{ t(connected ? 'server.connected' : 'server.waiting') }}</p>
    </template>
    <template v-else-if="asking === 'remove'">
      <p class="lead">{{ t('server.confirm.remove') }}</p>
      <p class="h-hint argus-after">{{ t('server.uninstall') }}</p>
      <pre ref="pre" class="argus-command">{{ uninstall }}</pre>
      <button type="button" class="link" @click="copy(uninstall)">{{ t(copied ? 'form.copied' : 'form.copy') }}</button>
    </template>
    <form v-else class="h-grid" @submit.prevent="save">
      <Field v-model="form.name" :label="t('form.name')" :maxlength="60" :error="errors.name" />
      <Field v-model="form.alias" :label="t('alias.field')" :maxlength="60" :hint="t('alias.field_hint')" />
      <div class="span two">
        <Field v-model="form.region" :label="t('server.f.region')" :maxlength="2" :error="errors.region" :hint="t('server.f.region_hint')" />
        <Field v-model="form.sort" type="number" :label="t('form.sort')" :error="errors.sort" :hint="t('form.sort_hint')" />
      </div>
      <Field v-model="form.plan" :label="t('server.f.plan')" :maxlength="120" />
      <Field v-model="form.expires_on" type="date" :label="t('server.f.expires')" />
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <p v-else-if="asking === 'rekey'" class="h-error" role="alert">{{ t(`server.confirm.${asking}`) }}</p>
    <template #footer>
      <template v-if="issued">
        <button type="button" class="btn" @click="copy()">{{ t(copied ? 'form.copied' : 'form.copy') }}</button>
        <button type="button" class="btn primary" @click="close">{{ t('common.done') }}</button>
      </template>
      <template v-else>
        <button type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'form.delete_sure' : 'form.delete') }}</button>
        <button v-if="asking !== 'remove'" type="button" class="btn" :disabled="busy" @click="rekey">{{ t(asking === 'rekey' ? 'server.rekey_sure' : 'server.rekey') }}</button>
        <span class="spacer" />
        <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
        <button v-if="asking !== 'remove'" type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
      </template>
    </template>
  </HDialog>
</template>

<style>
.argus-after { margin: .75rem 0 .5rem; }
.argus-command {
  margin: 0 0 .75rem; padding: .875rem 1rem; border-radius: .75rem; white-space: pre-wrap; overflow-wrap: anywhere; user-select: all;
  font: 500 max(11px, .8125rem)/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 12%, transparent);
}
.argus-command ~ .check { margin: .375rem 0; }
.h-dialog .wait { display: flex; align-items: center; gap: .5rem; margin: 1rem 0 0; font-size: max(11px, .9375rem); font-weight: 500; }
</style>
