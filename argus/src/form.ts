// 每个编辑对话框都一样的那部分：正在提交、失败的一句话、删除要点两次。

import { ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { explain, live } from '@/api'

export function useSubmit() {
  const { t } = useI18n()
  const busy = ref(false)
  const failure = ref('')
  /** 正等着第二次点击的动作。 */
  const asking = ref('')

  /** 执行一次提交；成功后刷新实时画面并返回 true。 */
  async function run(work: () => Promise<unknown>) {
    if (busy.value) return false
    busy.value = true
    failure.value = ''
    try {
      await work()
      await live.refresh().catch(() => {})
      return true
    } catch (e) {
      failure.value = explain(e, t)
      return false
    } finally {
      busy.value = false
      asking.value = ''
    }
  }
  /** 第一次点只是问，第二次才算数。 */
  function sure(action: string) {
    if (asking.value === action) return true
    asking.value = action
    return false
  }
  function reset() {
    failure.value = ''
    asking.value = ''
  }
  return { busy, failure, asking, run, sure, reset }
}

/** 输入框里的整数；不是数字或越界给 null。 */
export function whole(text: string | number, min: number, max: number) {
  const n = Number(String(text).trim())
  return String(text).trim() !== '' && Number.isInteger(n) && n >= min && n <= max ? n : null
}

/** 复制；不给剪贴板权限时选中整段让人自己复制，返回 false。 */
export async function copyText(text: string, shown: Element | null) {
  try {
    await navigator.clipboard.writeText(text)
    return true
  } catch {
    if (shown) getSelection()?.selectAllChildren(shown)
    return false
  }
}
