// 外观与语言偏好。Apollo 的设置胶囊、昼夜开关与 logo 直接引用自 Apollo 源码，它们从 `@/store` 取
// `useSessionStore()`；在 Hephaestus 里这个名字指向这里（vite.config.ts），只有它们用到的几个字段。

import { reactive, watch } from 'vue'

export type Theme = 'light' | 'dark'
export type DateFormat = '' | 'dmy' | 'mdy' | 'ymd'

const KEY = 'hephaestus.appearance'
const saved = (() => {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? '{}') as { preferredTheme?: string; language?: string; dateFormat?: string }
  } catch {
    return {}
  }
})()

const state = reactive({
  languages: ['zh', 'ja', 'ko', 'en'],
  /** 当前生效的主题。 */
  theme: '' as string,
  /** 用户手动选过的主题；空 = 跟随系统。 */
  preferredTheme: saved.preferredTheme ?? '',
  /** 用户手动选过的语言；空 = 跟随浏览器。 */
  language: saved.language ?? '',
  /** 日期写法：空 = 跟随语言；dmy 日/月/年、mdy 月/日/年、ymd 年-月-日。只存在这台设备上，与语言一样。 */
  dateFormat: (['dmy', 'mdy', 'ymd'].includes(saved.dateFormat ?? '') ? saved.dateFormat : '') as DateFormat,
})

watch(
  () => [state.preferredTheme, state.language, state.dateFormat],
  () =>
    localStorage.setItem(KEY, JSON.stringify({ preferredTheme: state.preferredTheme, language: state.language, dateFormat: state.dateFormat })),
)

export const useSessionStore = () => state
