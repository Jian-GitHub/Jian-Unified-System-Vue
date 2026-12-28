<script setup lang="ts">
// 应用外壳：主题与语言（与 Apollo 的 App.vue 同一套规则）、登录态、启动时接上实时画面；页面只在这些就绪之后出现。

import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import HdrBackdrop from '@apollo/components/HdrBackdrop.vue'
import Settings from '@apollo/components/login/setting/Settings.vue'
import { useSessionStore, type Theme } from '@/appearance'
import Mark from '@/components/Mark.vue'
import { live, loadSession, signIn, whenSignedOut } from '@/api'
import { version } from '../package.json'

const appearance = useSessionStore()
const { t, locale } = useI18n()
const route = useRoute()
const router = useRouter()

// ── 语言：用户选过的优先，否则跟随浏览器；只认四种
const htmlLang: Record<string, string> = { zh: 'zh-CN', en: 'en', ja: 'ja', ko: 'ko' }
const pickLanguage = () => {
  const wanted = appearance.language || (navigator.language || 'en').split('-')[0].toLowerCase()
  locale.value = appearance.languages.includes(wanted) ? wanted : 'en'
}
watch(() => appearance.language, pickLanguage)
watch(locale, (l) => (document.documentElement.lang = htmlLang[l] ?? l), { immediate: true })

// ── 主题：用户选过的优先，否则跟随系统
const dark = window.matchMedia('(prefers-color-scheme: dark)')
const setTheme = (mode: Theme) => {
  document.documentElement.setAttribute('data-theme', mode)
  appearance.theme = mode
}
const onSystemTheme = (e: MediaQueryListEvent) => {
  if (!appearance.preferredTheme) setTheme(e.matches ? 'dark' : 'light')
}

// ── 页面标题
watch(
  () => [route.name, locale.value],
  () => {
    const known = ['servers', 'services', 'traffic', 'incidents', 'settings'].includes(String(route.name))
    document.title = known ? `${t(`nav.${String(route.name)}`)} · Argus` : 'Argus'
  },
)

// ── 登录态与实时画面
const state = ref<'loading' | 'ready' | 'offline'>('loading')
async function boot() {
  state.value = 'loading'
  try {
    const s = await loadSession()
    if (!s) {
      signIn()
      return
    }
    await live.start()
    state.value = 'ready'
  } catch {
    state.value = 'offline'
  }
}
whenSignedOut(() => signIn())

onMounted(async () => {
  // 与 Apollo 同款的一行版本信息。写成 window.console：生产构建会去掉所有的 console.xxx，这一行要留着
  window.console.info(
    `%c Argus - Jian Unified System %c v${version}`,
    'padding: 2px 6px; border-radius: 3px 0 0 3px; color: #fff; background: #FF6699; font-weight: bold;',
    'padding: 2px 6px; border-radius: 0 3px 3px 0; color: #fff; background: #FF9999; font-weight: bold;',
  )
  pickLanguage()
  window.addEventListener('languagechange', pickLanguage)
  setTheme((appearance.preferredTheme as Theme) || (dark.matches ? 'dark' : 'light'))
  dark.addEventListener('change', onSystemTheme)
  // 路由就绪后才知道是不是公开页面（登录失败的说明页不需要登录态）
  await router.isReady()
  if (route.meta.public) state.value = 'ready'
  else await boot()
})
onBeforeUnmount(() => {
  window.removeEventListener('languagechange', pickLanguage)
  dark.removeEventListener('change', onSystemTheme)
})

</script>

<template>
  <main class="heph-main argus-scroller">
    <HdrBackdrop />
    <router-view v-if="state === 'ready'" />
    <div v-else class="boot" role="status" :aria-busy="state === 'loading'">
      <template v-if="state === 'loading'">
        <Mark watch class="boot-mark" />
        <span class="visually-hidden">{{ t('common.loading') }}</span>
      </template>
      <div v-else class="boot-error">
        <h1>{{ t('common.offline_title') }}</h1>
        <p>{{ t('common.offline_body') }}</p>
        <button type="button" class="btn primary" @click="boot">{{ t('common.retry') }}</button>
      </div>
    </div>
    <!-- ≥980：右上角的设置胶囊；<980 由页头里的那一份负责 -->
    <Settings class="argus-page-settings" />
  </main>
</template>

<style scoped>
/* Apollo 的主题 token 写成 :global([data-theme=…])，只有经过 Vue 的 scoped 处理才成立（与 Apollo 的 App.vue 相同） */
@import "@apollo/assets/colors/themes/light.css";
@import "@apollo/assets/colors/themes/dark.css";

.argus-scroller {
  width: 100vw;
  height: 100vh;
  overflow: auto;
  position: relative;
}
.argus-page-settings { position: fixed; right: 0; left: auto; top: 0; bottom: auto; z-index: 20; }
@media (max-width: 979px) {
  .argus-scroller { height: 100dvh; }
  .argus-page-settings { display: none; }
}

.boot { min-height: 100%; display: grid; place-items: center; padding: 1.25rem; box-sizing: border-box; }
.boot-mark { width: 3.5rem; }
.boot-error { text-align: center; max-width: 24rem; }
.boot-error h1 { font-size: 1.375rem; font-weight: 600; margin-bottom: .5rem; }
.boot-error p { color: var(--jus-text-on-backdrop-secondary); margin-bottom: 1.5rem; line-height: 1.5; }
</style>
