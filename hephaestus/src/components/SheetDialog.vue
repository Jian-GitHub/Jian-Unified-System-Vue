<script setup lang="ts">
// 连接一张来源表：贴链接、填工作表名、选工作线 → 读一眼（后端猜好列映射并解析前 30 行）→ 对照着改映射 → 保存。
// 映射的每个字段可以对应多列：明细多列用 “ · ” 连起来，报酬、报销多列相加（例如停车费 + 油费）。只读表格，从不写。

import { computed, reactive, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import HDialog from '@/components/HDialog.vue'
import Field from '@/components/Field.vue'
import { ApiError, book, explain as describe, patch, post, type Mapping, type Peek, type Sheet } from '@/api'
import { day, hours, money } from '@/format'

const props = defineProps<{ modelValue: boolean; sheet?: Sheet | null }>()
const emit = defineEmits<{ 'update:modelValue': [boolean]; saved: [Sheet] }>()
const { t, locale } = useI18n()

const TARGETS = ['date', 'title', 'job', 'detail', 'duration', 'team', 'pay', 'expense', 'expense_note'] as const
const MULTI = new Set(['detail', 'pay', 'expense', 'expense_note'])

const place = reactive({ spreadsheet: '', tab: '', stream_id: '' })
const mapping = ref<Mapping | null>(null)
const peek = ref<Peek | null>(null)
const reading = ref(false)
const saving = ref(false)
const failure = ref('')
const dirty = ref(false)

watch(
  () => props.modelValue,
  (open) => {
    if (!open) return
    const s = props.sheet
    Object.assign(place, { spreadsheet: s?.spreadsheet ?? '', tab: s?.tab ?? '', stream_id: s?.stream_id ?? book.streams.find((x) => !x.archived)?.id ?? '' })
    mapping.value = s ? structuredClone({ ...s.mapping, columns: { ...s.mapping.columns } }) : null
    peek.value = null
    failure.value = ''
    dirty.value = false
    if (s) read()
  },
  { immediate: true },
)

function explain(e: unknown) {
  if (e instanceof ApiError) {
    if (e.status === 409 && /connect/i.test(e.message)) return t('sheet.connect_first')
  }
  return describe(e, t, locale.value)
}

async function read() {
  if (!place.spreadsheet.trim()) {
    failure.value = t('sheet.err.link')
    return
  }
  reading.value = true
  failure.value = ''
  try {
    const p = await post<Peek>('/v2/sheets/peek', { spreadsheet: place.spreadsheet.trim(), tab: place.tab.trim(), mapping: mapping.value ?? undefined })
    peek.value = p
    mapping.value = { ...p.mapping, columns: { ...p.mapping.columns } }
    dirty.value = false
  } catch (e) {
    failure.value = explain(e)
  } finally {
    reading.value = false
  }
}

// 列名：表头那一行的文字（没有表头就用 A、B、C）
const letters = (i: number) => (i >= 26 ? letters(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + (i % 26))
const width = computed(() => Math.max(0, ...(peek.value?.rows ?? []).map((r) => r.length)))
const columns = computed(() => {
  const head = mapping.value && mapping.value.header_row > 0 ? peek.value?.rows[mapping.value.header_row - 1] ?? [] : []
  return Array.from({ length: width.value }, (_, i) => ({ value: String(i), label: head[i]?.trim() ? `${letters(i)} · ${head[i].trim()}` : letters(i) }))
})
const colOptions = computed(() => [{ value: '', label: t('sheet.none') }, ...columns.value])
const cols = (k: string) => mapping.value?.columns[k] ?? []
function setCol(k: string, idx: number, v: string) {
  const m = mapping.value!
  const list = [...cols(k)]
  if (v === '') list.splice(idx, 1)
  else list[idx] = Number(v)
  m.columns[k] = list
  dirty.value = true
}
function addCol(k: string) {
  const m = mapping.value!
  m.columns[k] = [...cols(k), 0]
  dirty.value = true
}
const touch = () => (dirty.value = true)

async function save() {
  if (!mapping.value) return
  saving.value = true
  failure.value = ''
  const body = { stream_id: place.stream_id, spreadsheet: place.spreadsheet.trim(), tab: place.tab.trim(), mapping: mapping.value }
  try {
    let saved: Sheet
    if (props.sheet) {
      saved = await patch<Sheet>(`/v2/sheets/${props.sheet.id}`, body, props.sheet.version)
      book.sheets = book.sheets.map((s) => (s.id === saved.id ? saved : s))
    } else {
      saved = await post<Sheet>('/v2/sheets', body)
      book.sheets = [...book.sheets, saved]
    }
    emit('saved', saved)
    emit('update:modelValue', false)
  } catch (e) {
    failure.value = explain(e)
  } finally {
    saving.value = false
  }
}

const streams = computed(() => book.streams.filter((s) => !s.archived || s.id === place.stream_id).map((s) => ({ value: s.id, label: s.name })))
const sample = computed(() => peek.value?.parsed.slice(0, 8) ?? [])
</script>

<template>
  <HDialog :model-value="modelValue" :title="sheet ? t('sheet.edit') : t('sheet.new')" :subtitle="t('sheet.hint')" wide @update:model-value="emit('update:modelValue', $event)">
    <div class="h-scroll body">
      <form class="h-grid place" @submit.prevent="read">
        <Field v-model="place.spreadsheet" class="span" type="url" :label="t('sheet.f.link')" :maxlength="500" :disabled="!!sheet" />
        <Field v-model="place.tab" :label="t('sheet.f.tab')" :maxlength="100" :hint="t('sheet.tab_hint')" :disabled="!!sheet" />
        <Field v-model="place.stream_id" type="select" :label="t('sheet.f.stream')" :options="streams" :disabled="!!sheet" />
        <button type="submit" hidden />
      </form>
      <div class="read-row">
        <button type="button" class="btn" :disabled="reading" @click="read">
          {{ reading ? t('sheet.reading') : peek ? (dirty ? t('sheet.reread_mapping') : t('sheet.reread')) : t('sheet.read') }}
        </button>
        <span v-if="peek" class="h-hint">{{ t('sheet.rows', { n: peek.total_rows }) }}</span>
      </div>

      <template v-if="mapping && peek">
        <h3 class="h-group-title">{{ t('sheet.mapping') }}</h3>
        <p class="h-hint">{{ t('sheet.mapping_hint') }}</p>
        <div class="h-grid map">
          <Field :model-value="String(mapping.header_row)" type="select" :label="t('sheet.f.header_row')"
                 :options="[{ value: '0', label: t('sheet.no_header') }, ...Array.from({ length: Math.min(10, peek.rows.length) }, (_, i) => ({ value: String(i + 1), label: t('sheet.row_n', { n: i + 1 }) }))]"
                 @update:model-value="mapping.header_row = Number($event); touch()" />
          <Field :model-value="mapping.date_format" type="select" :label="t('sheet.f.date_format')"
                 :options="[{ value: 'dmy', label: '31/12/2026' }, { value: 'mdy', label: '12/31/2026' }, { value: 'iso', label: '2026-12-31' }]"
                 @update:model-value="mapping.date_format = $event as Mapping['date_format']; touch()" />
          <Field :model-value="mapping.hours ? 'h' : 'm'" type="select" :label="t('sheet.f.duration_unit')"
                 :options="[{ value: 'h', label: t('sheet.unit_hours') }, { value: 'm', label: t('sheet.unit_minutes') }]"
                 @update:model-value="mapping.hours = $event === 'h'; touch()" />
        </div>
        <div class="targets">
          <div v-for="k in TARGETS" :key="k" class="target">
            <span class="target-name">{{ t(`sheet.t.${k}`) }}</span>
            <div class="target-cols">
              <label v-for="(c, i) in cols(k).length ? cols(k) : [-1]" :key="i" class="popup">
                <span class="visually-hidden">{{ t(`sheet.t.${k}`) }}</span>
                <select :value="c < 0 ? '' : String(c)" @change="setCol(k, i, ($event.target as HTMLSelectElement).value)">
                  <option v-for="o in colOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
                </select>
              </label>
              <button v-if="MULTI.has(k) && cols(k).length > 0 && cols(k).length < 6" type="button" class="link" @click="addCol(k)">
                {{ k === 'detail' || k === 'expense_note' ? t('sheet.join_col') : t('sheet.add_col') }}
              </button>
            </div>
          </div>
        </div>

        <h3 class="h-group-title">{{ t('sheet.preview') }}</h3>
        <p v-if="dirty" class="h-hint">{{ t('sheet.preview_stale') }}</p>
        <table class="h-table sample">
          <thead>
            <tr><th>{{ t('entry.f.date') }}</th><th>{{ t('entry.f.title') }}</th><th class="r">{{ t('entry.f.hours') }}</th><th class="r">{{ t('entry.f.pay') }}</th><th class="r">{{ t('entry.f.expense') }}</th></tr>
          </thead>
          <tbody>
            <tr v-for="p in sample" :key="p.key">
              <td class="num nowrap">{{ day(p.facts.date, locale) }}</td>
              <td class="what">{{ p.facts.title || p.facts.job }}<span v-if="p.facts.title && p.facts.job" class="muted"> · {{ p.facts.job }}</span></td>
              <td class="r num">{{ p.facts.minutes ? hours(p.facts.minutes, locale) : '—' }}</td>
              <td class="r num">{{ money(p.facts.pay, locale) }}</td>
              <td class="r num">{{ p.facts.expense ? money(p.facts.expense, locale) : '—' }}</td>
            </tr>
            <tr v-if="sample.length === 0"><td colspan="5" class="muted">{{ t('sheet.nothing_parsed') }}</td></tr>
          </tbody>
        </table>
        <ul v-if="peek.problems.length" class="problems">
          <li v-for="p in peek.problems.slice(0, 6)" :key="p.row"><span class="badge red">{{ t('sync.row', { n: p.row }) }}</span> {{ p.label }} — {{ p.message }}</li>
        </ul>
      </template>
    </div>
    <p v-if="failure" class="h-error" role="alert">{{ failure }}</p>
    <template #footer>
      <button type="button" class="btn" @click="emit('update:modelValue', false)">{{ t('common.cancel') }}</button>
      <button type="button" class="btn primary" :disabled="saving || !mapping || !peek || !place.stream_id" @click="save">{{ saving ? t('common.saving') : t('common.save') }}</button>
    </template>
  </HDialog>
</template>

<style scoped>
.body { max-height: min(36rem, 64dvh); }
.read-row { display: flex; align-items: center; gap: 1rem; margin-top: .875rem; flex-wrap: wrap; }
.map { grid-template-columns: repeat(3, minmax(0, 1fr)); margin-top: .75rem; }
.targets { margin-top: 1rem; display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .625rem 1.5rem; }
.target { display: flex; align-items: center; gap: .75rem; min-width: 0; }
.target-name { flex: none; width: 7rem; font-size: max(11px, .875rem); color: var(--jus-color-global-neutrals-text-secondary); }
.target-cols { display: flex; flex-wrap: wrap; gap: .375rem .625rem; align-items: center; min-width: 0; }
.target-cols .popup select { max-width: 11rem; }
.sample .what { overflow-wrap: anywhere; }
.nowrap { white-space: nowrap; }
.problems { list-style: none; padding: 0; margin: .75rem 0 0; display: flex; flex-direction: column; gap: .375rem; font-size: max(11px, .8125rem); }
@media (max-width: 979px) {
  .targets { grid-template-columns: minmax(0, 1fr); }
  .map { grid-template-columns: minmax(0, 1fr); }
}
</style>
