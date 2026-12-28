<script setup lang="ts">
// 给流量图上的一个点起别名。服务器与服务的别名在它们自己的编辑框里。

import { ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@heph/components/HDialog.vue'
import Field from '@heph/components/Field.vue'
import { put, type FlowNode } from '@/api'
import { useSubmit } from '@/form'

const props = defineProps<{ modelValue: boolean; node: FlowNode }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [] }>()
const { t } = useI18n()
const { busy, failure, run, reset } = useSubmit()
const alias = ref('')
watch(() => props.modelValue, (open) => {
  if (!open) return
  alias.value = props.node.name === props.node.original ? '' : props.node.name
  reset()
}, { immediate: true })
const close = () => emit('update:modelValue', false)
async function save() {
  if (!(await run(() => put('/alias', { thing: props.node.id, alias: alias.value })))) return
  emit('saved')
  close()
}
</script>

<template>
  <HDialog :model-value="modelValue" :title="t('alias.title')" @update:model-value="emit('update:modelValue', $event)">
    <form class="h-grid" @submit.prevent="save">
      <Field v-model="alias" class="span" :label="t('alias.label')" :maxlength="60" :hint="t('alias.hint', { name: node.original || node.id })" />
      <button type="submit" hidden />
    </form>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <span class="spacer" />
      <button type="button" class="btn" @click="close">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="busy" @click="save">{{ t(busy ? 'common.saving' : 'common.save') }}</button>
    </template>
  </HDialog>
</template>
