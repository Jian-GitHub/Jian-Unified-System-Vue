<script setup lang="ts">
// 添加或修改一台服务器。添加之后、换密钥之后，换成第二步：一条安装命令，密钥只在这里出现一次；
// 命令一跑起来，这里就看到它上线。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import { del, live, me, post, put, type Server } from '@/api'
import { useSubmit, whole } from '@/form'

const props = defineProps<{ modelValue: boolean; server: Server | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const { t } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

const form = reactive({ name: '', region: '', plan: '', expires_on: '', sort: '0' })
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
  Object.assign(form, { name: s?.name ?? '', region: s?.region ?? '', plan: s?.plan ?? '', expires_on: s?.expires_on ?? '', sort: String(s?.sort ?? 0) })
  for (const k of Object.keys(errors)) delete errors[k]
  issued.value = null
  copied.value = false
  nginx.value = false
  reset()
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
  const body = { ...form, sort, expires_on: form.expires_on || null }
  if (props.server) {
    if (await run(() => put(`/servers/${props.server!.id}`, body))) close()
  } else await run(async () => issue(await post<{ id: number; key: string }>('/servers', body)))
}
async function rekey() {
  if (sure('rekey')) await run(async () => issue(await post<{ id: number; key: string }>(`/servers/${props.server!.id}/key`)))
}
async function remove() {
  if (sure('remove') && (await run(() => del(`/servers/${props.server!.id}`)))) close()
}

const command = computed(() => (issued.value ? `curl -fsSL ${me.value?.install_url} | sudo ARGUS_URL=${me.value?.agent_url} ARGUS_KEY=${issued.value.key}${nginx.value ? ' ARGUS_NGINX=yes' : ''} sh` : ''))
const connected = computed(() => !!issued.value && (live.servers.value.find((s) => s.id === issued.value!.id)?.last_seen ?? 0) > issued.value.at)
async function copy() {
  try {
    await navigator.clipboard.writeText(command.value)
    copied.value = true
  } catch {
    // 不给剪贴板权限时，选中整段让人自己复制
    const el = document.querySelector('.argus-command')
    if (el) getSelection()?.selectAllChildren(el)
  }
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="issued ? t('server.install_title') : t(server ? 'server.edit' : 'settings.add_server')"
           :subtitle="issued ? t('server.install_body') : undefined" @update:model-value="emit('update:modelValue', $event)">
    <template v-if="issued">
      <pre class="argus-command">{{ command }}</pre>
      <p class="h-hint">{{ t('server.install_once') }}</p>
      <label class="check"><input v-model="nginx" type="checkbox" /><span>{{ t('server.install_nginx') }}</span></label>
      <p v-if="nginx" class="h-hint">{{ t('server.install_nginx_hint') }}</p>
      <p class="wait" role="status"><i class="dot" :class="{ up: connected }" />{{ t(connected ? 'server.connected' : 'server.waiting') }}</p>
    </template>
    <form v-else class="h-grid" @submit.prevent="save">
      <Field v-model="form.name" class="span" :label="t('form.name')" :maxlength="60" :error="errors.name" />
      <div class="span two">
        <Field v-model="form.region" :label="t('server.f.region')" :maxlength="2" :error="errors.region" :hint="t('server.f.region_hint')" />
        <Field v-model="form.sort" type="number" :label="t('form.sort')" :error="errors.sort" :hint="t('form.sort_hint')" />
      </div>
      <Field v-model="form.plan" :label="t('server.f.plan')" :maxlength="120" />
      <Field v-model="form.expires_on" type="date" :label="t('server.f.expires')" />
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <p v-else-if="asking" class="h-error" role="alert">{{ t(`server.confirm.${asking}`) }}</p>
    <template #footer>
      <template v-if="issued">
        <button type="button" class="btn" @click="copy">{{ t(copied ? 'form.copied' : 'form.copy') }}</button>
        <button type="button" class="btn primary" @click="close">{{ t('common.done') }}</button>
      </template>
      <template v-else>
        <template v-if="server">
          <button type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'form.delete_sure' : 'form.delete') }}</button>
          <button type="button" class="btn" :disabled="busy" @click="rekey">{{ t(asking === 'rekey' ? 'server.rekey_sure' : 'server.rekey') }}</button>
        </template>
        <span class="spacer" />
        <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
      </template>
    </template>
  </HDialog>
</template>

<style>
.argus-command {
  margin: 0 0 .75rem; padding: .875rem 1rem; border-radius: .75rem; white-space: pre-wrap; overflow-wrap: anywhere; user-select: all;
  font: 500 max(11px, .8125rem)/1.55 ui-monospace, SFMono-Regular, Menlo, Consolas, monospace;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 12%, transparent);
}
.argus-command ~ .check { margin: .375rem 0; }
.h-dialog .wait { display: flex; align-items: center; gap: .5rem; margin: 1rem 0 0; font-size: max(11px, .9375rem); font-weight: 500; }
</style>
