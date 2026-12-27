// 外观与语言偏好，以及总览的几个显示选择；都只存在这台设备上。
// Apollo 的设置胶囊与昼夜开关从 `@/store` 取 `useSessionStore()`，在本应用里这个名字指向这里（vite.config.ts）。

import { reactive, watch } from 'vue'

export type Theme = 'light' | 'dark'
export type Sort = 'default' | 'name' | 'cpu' | 'mem' | 'disk' | 'up' | 'down' | 'total'
export const SORTS: Sort[] = ['default', 'name', 'cpu', 'mem', 'disk', 'up', 'down', 'total']

const KEY = 'argus.appearance'
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, unknown>
  } catch {
    return {}
  }
})()
const text = (k: string) => (typeof saved[k] === 'string' ? (saved[k] as string) : '')

const state = reactive({
  languages: ['zh', 'ja', 'ko', 'en'],
  /** 当前生效的主题。 */
  theme: '',
  /** 用户手动选过的主题；空 = 跟随系统。 */
  preferredTheme: text('preferredTheme'),
  /** 用户手动选过的语言；空 = 跟随浏览器。 */
  language: text('language'),
  /** 总览：服务一栏展不展开、服务器用卡片还是行、按什么排。 */
  services: saved.services !== false,
  inline: saved.inline === true,
  sort: (SORTS.includes(saved.sort as Sort) ? saved.sort : 'default') as Sort,
})

watch(
  () => ({ preferredTheme: state.preferredTheme, language: state.language, services: state.services, inline: state.inline, sort: state.sort }),
  (v) => localStorage.setItem(KEY, JSON.stringify(v)),
)

export const useSessionStore = () => state
