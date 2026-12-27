<script setup lang="ts">
// 添加服务器，两条路：
// 一行命令：每台机器都一样，自己去问要一枚 Apollo 令牌；命令跑起来，这里就看到那台机器上线。
// SSH：填地址与凭据，先核对主机指纹，再由面板连上去装。凭据只随这一次请求发出，关掉对话框就清空。

import { computed, nextTick, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import Segmented from '@/components/Segmented.vue'
import { apolloUrl, live, me, post } from '@/api'
import { copyText, useSubmit, whole } from '@/form'

const props = defineProps<{ modelValue: boolean }>()
const emit = defineEmits<{ 'update:modelValue': [boolean] }>()
const { t } = useI18n()
const { busy, failure, run, reset } = useSubmit()

type Way = 'command' | 'ssh'
const way = ref<Way>('command')
const ways = computed(() => [{ value: 'command' as Way, label: t('add.command') }, { value: 'ssh' as Way, label: 'SSH' }])

/** 打开对话框时已有的机器：之后多出来的，就是刚加的。 */
const before = ref(new Set<number>())
const arrived = computed(() => live.servers.value.filter((s) => !before.value.has(s.id) && s.last_seen > 0))

const command = computed(() => `curl -fsSL ${me.value?.install_url} | sudo sh`)
const copied = ref(false)
const pre = ref<HTMLElement | null>(null)
async function copy() {
  copied.value = await copyText(command.value, pre.value)
}

const blank = { host: '', port: '22', user: 'root', by: 'password', password: '', key: '', passphrase: '', sudo: '', name: '', nginx: false }
const form = reactive({ ...blank })
const errors = reactive<Record<string, string>>({})
/** 那头亮出的主机指纹；有它就是在等人核对。 */
const fingerprint = ref('')
/** 这次对话框里核对过的主机：改了密码重来时，同一台、同一个指纹不用再认一遍。 */
let trusted = ''
/** 装完了：新机器的名字；`again` = 它早就在面板上，只是升级了。 */
const done = ref<{ name: string; again: boolean } | null>(null)
/** 没装成时脚本最后说的话。 */
const output = ref('')
const root = computed(() => form.user.trim() === 'root')

function wipe() {
  Object.assign(form, blank)
  for (const k of Object.keys(errors)) delete errors[k]
  fingerprint.value = output.value = trusted = ''
  done.value = null
  copied.value = false
  reset()
}
watch(() => props.modelValue, (open) => {
  wipe()
  if (!open) return
  way.value = 'command'
  before.value = new Set(live.servers.value.map((s) => s.id))
}, { immediate: true })
watch(way, reset)
// 窄屏上表单要滚动，说明原因的那句在最下面
const why = ref<HTMLElement | null>(null)
watch(failure, () => nextTick(() => why.value?.scrollIntoView({ block: 'nearest' })))

interface Refusal { failed?: string; output?: string }
/** 说清楚为什么没成；成了返回 false。 */
function refused(r: Refusal) {
  if (!r.failed) return false
  output.value = r.output ?? ''
  failure.value = t(`add.err.${r.failed}`)
  // 填错了的，回到表单去改
  if (['changed', 'login', 'key', 'sudo'].includes(r.failed)) fingerprint.value = ''
  return true
}
const seal = () => `${form.host.trim()}:${form.port} ${fingerprint.value}`
const at = () => ({ host: form.host.trim(), port: Number(form.port) })

async function look() {
  for (const k of Object.keys(errors)) delete errors[k]
  output.value = ''
  if (!form.host.trim()) errors.host = t('form.required')
  if (!form.user.trim()) errors.user = t('form.required')
  if (whole(form.port, 1, 65535) === null) errors.port = t('form.number')
  if (form.by === 'password' ? !form.password : !form.key.trim()) errors[form.by] = t('form.required')
  if (Object.keys(errors).length) return
  let r: Refusal & { fingerprint?: string } = {}
  if ((await run(async () => (r = await post('/ssh/look', at())))) && !refused(r)) {
    fingerprint.value = r.fingerprint!
    if (trusted === seal()) await install()
  }
}
async function install() {
  output.value = ''
  trusted = seal()
  const key = form.by === 'key'
  const body = {
    ...at(), user: form.user.trim(), fingerprint: fingerprint.value, name: form.name.trim(), nginx: form.nginx,
    password: key ? '' : form.password, key: key ? form.key : '', passphrase: key ? form.passphrase : '', sudo: root.value ? '' : form.sudo,
  }
  let r: Refusal & { id?: number | null; name?: string } = {}
  if (!(await run(async () => (r = await post('/ssh/install', body)))) || refused(r)) return
  wipe()
  done.value = { name: r.name!, again: r.id === null }
}
const close = () => emit('update:modelValue', false)
</script>

<template>
  <HDialog :model-value="modelValue" :title="t('settings.add_server')" @update:model-value="emit('update:modelValue', $event)">
    <Segmented v-if="!fingerprint && !done" v-model="way" class="ways" :options="ways" :label="t('add.way')" />

    <template v-if="way === 'command'">
      <ol class="steps">
        <li>
          <b>{{ t('add.token') }}</b>
          <p class="h-hint">{{ t('add.token_hint') }}</p>
          <a class="btn" :href="apolloUrl('/user?token=argus')" target="_blank" rel="noopener">{{ t('add.token_open') }}</a>
        </li>
        <li>
          <b>{{ t('add.run') }}</b>
          <p class="h-hint">{{ t('add.run_hint') }}</p>
          <pre ref="pre" class="argus-command">{{ command }}</pre>
        </li>
      </ol>
      <p v-if="!arrived.length" class="wait" role="status"><i class="dot" />{{ t('server.waiting') }}</p>
      <p v-for="s in arrived" :key="s.id" class="wait" role="status"><i class="dot up" />{{ t('add.arrived', { name: s.name }) }}</p>
    </template>

    <template v-else-if="done">
      <p class="wait first" role="status"><i class="dot up" />{{ t(done.again ? 'add.upgraded' : 'add.installed', { name: done.name }) }}</p>
    </template>

    <template v-else-if="fingerprint">
      <p class="lead">{{ t('add.fingerprint', { host: form.host.trim() }) }}</p>
      <pre class="argus-command">{{ fingerprint }}</pre>
      <p class="h-hint">{{ t('add.fingerprint_hint') }}</p>
      <pre class="argus-command check-with">ssh-keyscan localhost | ssh-keygen -lf -</pre>
    </template>

    <form v-else class="h-grid" @submit.prevent="look">
      <div class="span at">
        <Field v-model="form.host" :label="t('add.f.host')" :maxlength="253" :error="errors.host" />
        <Field v-model="form.port" type="number" :label="t('add.f.port')" :maxlength="5" :error="errors.port" />
      </div>
      <Field v-model="form.user" :label="t('add.f.user')" :maxlength="64" :error="errors.user" />
      <Field v-model="form.by" type="select" :label="t('add.f.by')" :options="[{ value: 'password', label: t('add.f.password') }, { value: 'key', label: t('add.f.key') }]" />
      <Field v-if="form.by === 'password'" v-model="form.password" class="span" type="password" :label="t('add.f.password')" :error="errors.password" />
      <template v-else>
        <Field v-model="form.key" class="span" type="textarea" :label="t('add.f.key')" :maxlength="20000" :error="errors.key" />
        <Field v-model="form.passphrase" class="span" type="password" :label="t('add.f.passphrase')" />
      </template>
      <Field v-if="!root" v-model="form.sudo" class="span" type="password" :label="t('add.f.sudo')" :hint="form.by === 'password' ? t('add.f.sudo_hint') : undefined" />
      <Field v-model="form.name" class="span" :label="t('add.f.name')" :hint="t('add.f.name_hint')" :maxlength="60" />
      <label class="check span"><input v-model="form.nginx" type="checkbox" /><span>{{ t('server.install_nginx') }}</span></label>
      <p class="h-hint span">{{ t('add.once') }}</p>
      <button type="submit" hidden />
    </form>

    <p v-if="failure" ref="why" class="h-error" role="alert">{{ failure }}</p>
    <pre v-if="output" class="argus-command output">{{ output }}</pre>

    <template #footer>
      <template v-if="way === 'command' || done">
        <button v-if="!done" type="button" class="btn" @click="copy">{{ t(copied ? 'form.copied' : 'form.copy') }}</button>
        <button type="button" class="btn primary" @click="close">{{ t('common.done') }}</button>
      </template>
      <template v-else-if="fingerprint">
        <button type="button" class="btn" :disabled="busy" @click="fingerprint = ''; output = ''; reset()">{{ t('common.back') }}</button>
        <button type="button" class="btn primary" :disabled="busy" @click="install">{{ t(busy ? 'add.installing' : 'add.trust') }}</button>
      </template>
      <template v-else>
        <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
        <button type="button" class="btn primary" :disabled="busy" @click="look">{{ t(busy ? 'add.connecting' : 'add.connect') }}</button>
      </template>
    </template>
  </HDialog>
</template>

<style scoped>
.ways { align-self: center; margin-bottom: 1.5rem; flex: none; }
.steps { list-style: none; margin: 0; padding: 0; display: grid; gap: 1.5rem; counter-reset: step; }
.steps li { position: relative; padding-left: 2.25rem; counter-increment: step; min-width: 0; }
.steps li::before {
  content: counter(step); position: absolute; left: 0; top: 0; width: 1.5rem; height: 1.5rem; border-radius: 50%;
  display: grid; place-items: center; font-size: max(11px, .8125rem); font-weight: 600; font-variant-numeric: tabular-nums;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-secondary) 16%, transparent);
}
.steps b { display: block; font-weight: 600; line-height: 1.5rem; }
.steps .h-hint { margin: .125rem 0 .75rem; }
.steps .btn { display: inline-flex; align-items: center; }
.steps .argus-command { margin: 0; }
.at { display: grid; grid-template-columns: minmax(0, 1fr) 7rem; gap: .875rem; align-items: start; }
.wait.first { margin-top: 0; }
.output { margin: .75rem 0 0; max-height: 10rem; overflow-y: auto; }
.lead { margin: 0 0 .5rem; }
.check-with { margin: .5rem 0 0; }
</style>
