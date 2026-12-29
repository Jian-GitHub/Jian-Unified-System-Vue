// 外观与语言偏好，以及列表的几个显示选择；都只存在这台设备上。
// Apollo 的设置胶囊与昼夜开关从 `@/store` 取 `useSessionStore()`，在本应用里这个名字指向这里（vite.config.ts）。

import { reactive, watch } from 'vue'
import { SORTS, defaultDirection } from './serverOrder'

export type Theme = 'light' | 'dark'

const KEY = 'argus.appearance'
const saved = (() => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) ?? '{}') ?? {}) as Record<string, unknown>
  } catch {
    return {}
  }
})()
const text = (k: string) => (typeof saved[k] === 'string' ? (saved[k] as string) : '')

const sort = SORTS.find(s => s === saved.sort) ?? 'default'
const state = reactive({
  languages: ['zh', 'ja', 'ko', 'en'],
  /** 当前生效的主题。 */
  theme: '',
  /** 用户手动选过的主题；空 = 跟随系统。 */
  preferredTheme: text('preferredTheme'),
  /** 用户手动选过的语言；空 = 跟随浏览器。 */
  language: text('language'),
  /** 服务器列表用卡片还是行、按什么排。 */
  inline: saved.inline === true,
  sort,
  direction: saved.direction === 'asc' || saved.direction === 'desc' ? saved.direction : defaultDirection(sort),
  // 只记 ID，不保存服务器资料或实时数据。
  serverOrder: Array.isArray(saved.serverOrder) ? saved.serverOrder.filter((id): id is number => Number.isSafeInteger(id) && id > 0) : [],
})

watch(
  () => ({
    preferredTheme: state.preferredTheme, language: state.language, inline: state.inline,
    sort: state.sort, direction: state.direction, serverOrder: state.serverOrder,
  }),
  (v) => {
    try { localStorage.setItem(KEY, JSON.stringify(v)) }
    catch { /* 浏览器禁用存储时仍可在本页切换顺序。 */ }
  },
)

export const useSessionStore = () => state
