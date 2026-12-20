<script setup lang="ts">
import {ref, watch, onMounted, onBeforeUnmount} from 'vue';
import {useSessionStore} from "@/store";
import type {Theme} from "@/store"

const globalStore = useSessionStore()

import {useI18n} from "vue-i18n";

const {locale} = useI18n()

// 屏幕阅读器和浏览器的断字、字体选择都依赖 <html lang>
const htmlLang: Record<string, string> = {zh: 'zh-CN', en: 'en', ja: 'ja', ko: 'ko'}
watch(locale, (lang) => { document.documentElement.lang = htmlLang[lang] ?? lang }, {immediate: true})


// listener
let mediaQuery: MediaQueryList | null = null;

const setTheme = (mode: Theme) => {
  document.documentElement.setAttribute('data-theme', mode);
  globalStore.theme = mode;
};

// default language: en
const systemLanguage = ref('en');
const updateSystemLanguage = (customizedLanguage: string | null) => {
  if (customizedLanguage === null) {
    const lang = navigator.language || (navigator as any).userLanguage || 'en';
    systemLanguage.value = lang.split('-')[0].toLowerCase();
  } else {
    systemLanguage.value = customizedLanguage;
  }
  locale.value = systemLanguage.value;
};

onMounted(() => {
  console.info(
      "%c Apollo - Jian Unified System %c v" + "0.2.0",
      "padding: 2px 6px; border-radius: 3px 0 0 3px; color: #fff; background: #FF6699; font-weight: bold;",
      "padding: 2px 6px; border-radius: 0 3px 3px 0; color: #fff; background: #FF9999; font-weight: bold;"
  );
  // Check System Language
  if (!globalStore.language) {
    // init system language
    updateSystemLanguage(null);
  } else {
    updateSystemLanguage(globalStore.language);
  }
  // watch system language changes
  window.addEventListener('languagechange', () => updateSystemLanguage(null));

  // check system mode
  if (window.matchMedia) {
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)');
    let initTheme: Theme = mediaQuery.matches ? 'dark' : 'light';
    if (globalStore.preferredTheme) {
      initTheme = globalStore.preferredTheme as Theme;
    }
    setTheme(initTheme);

    mediaQuery.addEventListener('change', themeListener);
  }
});

const themeListener = (e: MediaQueryListEvent) => {
  if (globalStore.preferredTheme) return;
  setTheme(e.matches ? 'dark' : 'light');
}

onBeforeUnmount(() => {
  mediaQuery?.removeEventListener('change', themeListener);
  window.removeEventListener('languagechange', () => updateSystemLanguage(null));
});

import Settings from "@/components/login/setting/Settings.vue";
import HdrGlow from "@/components/HdrGlow.vue";
</script>

<template>
  <main class="jus-apollo-page">
    <!-- 背景里两小团缓慢漂移的“HDR”光（keeper 的 WebGL 写法，见 HdrGlow.vue） -->
    <HdrGlow/>
    <router-view/>
    <!-- 账户页的主题/语言在页头导航行里（UserHead），其它页面放右上角 -->
    <Settings class="jus-apollo-page-settings"/>
  </main>
</template>

<style scoped>
@import "assets/main.css";

.jus-apollo-page {
  min-width: 768px;
  width: 100vw;
  height: 100vh;
  overflow: auto;
  position: relative;
}
.jus-apollo-page-content {
  /*
  min-width: 980px;
   */
  width: 100vw;
  height: 100vh;
  min-width: 980px;
  min-height: 330px;
  overflow: auto;
  position: relative;
}

.jus-apollo-page-settings {
  position: fixed;
  right: 0;
  left: auto;
  top: 0;
  bottom: auto;
}

@media (max-width: 979px) {
  .jus-apollo-page { min-width: 0; height: 100dvh; }
  /* 窄屏的外观与语言按钮跟着页面一起动（Jian）：登录页随页面滚动/回弹（absolute 在滚动容器里）；
     账户页由页头里的那一份负责（UserHead.vue），这里隐藏 */
  .jus-apollo-page-settings { position: absolute; padding-top: env(safe-area-inset-top); }
  html:has(.jus-apollo-user-head-bar) .jus-apollo-page-settings { display: none; }
}
/* 设置胶囊永远在吸顶页头之上 */
.jus-apollo-page-settings { z-index: 20; }
</style>
