<script setup lang="ts">
// 接上 Cloudflare：不经过 nginx 与入口网关的域名，来处要问它。令牌当场验过才存，存下就不再显示。
// 接上之后，这里列出它看见的每个域名；别处已经记着的不重复算，其余的可以逐个关掉。

import { computed, onBeforeUnmount, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import { del, explain, get, put, type Cloudflare } from '@/api'
import { useSubmit } from '@/form'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>()
const { t } = useI18n()
const { busy, failure, asking, run, sure, reset } = useSubmit()

/** 权限与域都替人选好，只差点两下“继续”。 */
const CREATE = `https://dash.cloudflare.com/profile/api-tokens?${new URLSearchParams({
  permissionGroupKeys: JSON.stringify([{ key: 'zone', type: 'read' }, { key: 'analytics', type: 'read' }]), accountId: '*', zoneId: 'all', name: 'Argus',
})}`

const link = ref<Cloudflare | null>(null)
const token = ref('')
const wrong = ref('')
const replacing = ref(false)
const asks = computed(() => link.value && (!link.value.connected || replacing.value))
let timer = 0
async function load() {
  clearTimeout(timer)
  try {
    link.value = await get<Cloudflare>('/cloudflare')
    // 刚接上时一天一天往回补，几秒就看得到多一些
    if (props.modelValue && link.value.connected && !link.value.problem && !caughtUp.value) timer = window.setTimeout(load, 3000)
  } catch (e) {
    failure.value = explain(e, t)
  }
}
const caughtUp = computed(() => !!link.value?.synced && Date.now() / 1000 - link.value.synced < 3600)
watch(() => props.modelValue, (open) => {
  clearTimeout(timer)
  if (!open) return void (token.value = '')
  link.value = null
  token.value = wrong.value = ''
  replacing.value = false
  reset()
  load()
}, { immediate: true })
onBeforeUnmount(() => clearTimeout(timer))
const close = () => emit('update:modelValue', false)

async function save() {
  wrong.value = token.value.trim() ? '' : t('form.required')
  if (wrong.value) return
  const ok = await run(async () => {
    const r = await put<{ ok: boolean; problem?: string }>('/cloudflare', { token: token.value })
    if (!r.ok) wrong.value = t(`cloudflare.problem.${r.problem}`)
  })
  if (!ok || wrong.value) return
  token.value = ''
  replacing.value = false
  emit('saved')
  await load()
}
async function remove() {
  if (sure('remove') && (await run(() => del('/cloudflare')))) {
    emit('saved')
    close()
  }
}
async function toggle(h: Cloudflare['hosts'][number]) {
  const was = h.state
  h.state = was === 'off' ? 'on' : 'off'
  if (!(await run(() => put('/cloudflare/skip', { host: h.host, skip: h.state === 'off' })))) h.state = was
  else await load()
}
</script>

<template>
  <HDialog :model-value="modelValue" title="Cloudflare" @update:model-value="emit('update:modelValue', $event)">
    <p v-if="!link && !failure" class="h-hint" role="status">{{ t('common.loading') }}</p>
    <form v-else-if="asks" class="h-grid" @submit.prevent="save">
      <p class="h-hint span">{{ t('cloudflare.why') }}</p>
      <ol class="span">
        <li><a class="link" :href="CREATE" target="_blank" rel="noreferrer">{{ t('cloudflare.create') }}</a>{{ t('cloudflare.create_how') }}</li>
        <li>{{ t('cloudflare.paste') }}</li>
      </ol>
      <Field v-model="token" class="span" type="password" :label="t('cloudflare.token')" :maxlength="200" :error="wrong" :hint="t('cloudflare.token_hint')" autocomplete="off" />
      <button type="submit" hidden />
    </form>
    <template v-else-if="link">
      <p v-if="link.problem" class="h-error" role="alert">{{ t(`cloudflare.problem.${link.problem}`) }}</p>
      <p v-else-if="!caughtUp" class="h-hint" role="status">{{ t('cloudflare.filling') }}</p>
      <template v-if="link.hosts.length">
        <p class="h-hint">{{ t('cloudflare.hosts') }}</p>
        <div class="h-scroll hosts">
          <label v-for="h in link.hosts" :key="h.host" class="check" :class="{ told: h.state === 'gateway' }">
            <input type="checkbox" :checked="h.state === 'on' || h.state === 'nginx'" :disabled="busy || h.state === 'gateway'" @change="toggle(h)" />
            <span>{{ h.host }}</span><small>{{ h.state === 'gateway' ? t('cloudflare.by_gateway') : h.hits.toLocaleString() }}</small>
          </label>
        </div>
      </template>
    </template>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <template v-if="link?.connected && !replacing">
        <button type="button" class="btn danger" :class="{ primary: asking === 'remove' }" :disabled="busy" @click="remove">{{ t(asking === 'remove' ? 'cloudflare.remove_sure' : 'cloudflare.remove') }}</button>
        <button type="button" class="btn" :disabled="busy" @click="replacing = true">{{ t('cloudflare.replace') }}</button>
        <span class="spacer" />
        <button type="button" class="btn primary" @click="close">{{ t('common.done') }}</button>
      </template>
      <template v-else>
        <span class="spacer" />
        <button type="button" class="btn" @click="replacing ? (replacing = false) : close()">{{ t('common.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="busy || !link" @click="save">{{ t(busy ? 'cloudflare.checking' : 'cloudflare.connect') }}</button>
      </template>
    </template>
  </HDialog>
</template>

<style scoped>
ol { margin: 0; padding-left: 1.25rem; display: grid; gap: .5rem; line-height: 1.5; }
ol .link { min-height: 0; padding: 0; font: inherit; }
.hosts { max-height: 18rem; margin-top: .5rem; }
.hosts .check { display: flex; align-items: center; min-width: 0; }
.hosts span { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.hosts small { font-size: max(11px, .75rem); font-variant-numeric: tabular-nums; color: var(--jus-color-global-neutrals-text-secondary); }
.told span { color: var(--jus-color-global-neutrals-text-secondary); }
</style>
