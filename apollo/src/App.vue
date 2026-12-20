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

// 标签页隐藏时暂停背景动画，省电
const backdropPaused = ref(false)
const onVisibility = () => { backdropPaused.value = document.hidden }
onMounted(() => document.addEventListener('visibilitychange', onVisibility))

onBeforeUnmount(() => {
  document.removeEventListener('visibilitychange', onVisibility);
  mediaQuery?.removeEventListener('change', themeListener);
  window.removeEventListener('languagechange', () => updateSystemLanguage(null));
});

import Settings from "@/components/login/setting/Settings.vue";
</script>

<template>
  <main class="jus-apollo-page">
    <!-- 彩色背景：借鉴 CPA Usage Keeper 登录页的 CSS 背景（MIT, © 2026 Will, github.com/Willxup/cpa-usage-keeper）。
         液体玻璃要有彩色的东西在后面才看得出折射与透光；三团光缓慢漂移，外加一层 115° 细线纹理 -->
    <div class="jus-apollo-backdrop" :data-paused="backdropPaused" aria-hidden="true">
      <span class="glow-cool"/>
      <span class="glow-green"/>
      <span class="glow-warm"/>
    </div>
    <router-view/>
    <!-- 账户页的主题/语言在页头导航行里（UserHead），其它页面放右上角 -->
    <Settings class="jus-apollo-page-settings"/>
  </main>
</template>

<style scoped>
@import "assets/main.css";

.jus-apollo-backdrop {
  --bg-blue: #2563eb61; --bg-cyan: #06b6d45c; --bg-green: #10b9814a;
  --bg-yellow: #fbbf2445; --bg-coral: #fb5a5a47; --bg-rose: #db277742;
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  opacity: .8;
  background: linear-gradient(115deg, rgb(17 24 39 / 8%) 0 1px, transparent 1px) 0 0 / 28px 28px;
}
[data-theme="dark"] .jus-apollo-backdrop {
  --bg-blue: #2563eb9e; --bg-cyan: #06b6d480; --bg-green: #10b9816b;
  --bg-yellow: #fbbf2442; --bg-coral: #fb5a5a6b; --bg-rose: #db277775;
  opacity: .94;
  background-image: linear-gradient(115deg, rgb(255 255 255 / 5%) 0 1px, transparent 1px);
}
.jus-apollo-backdrop > span {
  position: absolute;
  width: 100%;
  height: 115%;
  will-change: transform;
  animation: jus-glow-drift 10s ease-in-out infinite alternate;
}
.jus-apollo-backdrop .glow-cool {
  top: -20%; left: -12%;
  background: radial-gradient(ellipse at 25% 58%, var(--bg-blue), transparent 48%),
              radial-gradient(ellipse at 45% 45%, var(--bg-cyan), transparent 48%);
}
.jus-apollo-backdrop .glow-green {
  top: -25%; left: 0;
  background: radial-gradient(ellipse at 48% 35%, var(--bg-green), transparent 45%),
              radial-gradient(ellipse at 70% 48%, var(--bg-yellow), transparent 40%);
  animation-duration: 13s; animation-direction: alternate-reverse; animation-delay: -6s;
}
.jus-apollo-backdrop .glow-warm {
  top: 8%; left: 16%;
  background: radial-gradient(ellipse at 68% 40%, var(--bg-coral), transparent 45%),
              radial-gradient(ellipse at 48% 65%, var(--bg-rose), transparent 45%);
  animation-duration: 16s; animation-delay: -10s;
}
.jus-apollo-backdrop[data-paused="true"] > span { animation-play-state: paused; }
@keyframes jus-glow-drift {
  from { transform: translate(-5%, -5%) rotate(-8deg) scaleX(.95); }
  to { transform: translate(9%, 9%) rotate(12deg) scale(1.12, .92); }
}
@keyframes jus-glow-drift-mobile {
  from { transform: translate(-2%, -2%); }
  to { transform: translate(3%, 3%); }
}
@media (max-width: 767px) {
  .jus-apollo-backdrop > span { animation-name: jus-glow-drift-mobile; }
  .jus-apollo-backdrop .glow-green { animation: none; }
}
@media (prefers-reduced-motion: reduce) {
  .jus-apollo-backdrop > span { animation: none; }
}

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
