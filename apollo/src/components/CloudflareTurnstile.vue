<script setup lang="ts">
import VueTurnstile from "vue-turnstile"
import {useI18n} from 'vue-i18n'
const {t, locale} = useI18n()
import {useSessionStore} from "@/store";

const globalStore = useSessionStore();

import { cf_token, cf_reset } from "@/assets/logic/cloudflareTurnstile";
import {computed, ComputedRef, ref, watch} from "vue";

defineProps<{
  show: boolean;
  action: string;
}>()

const turnstile = ref<{ reset(): void } | null>(null)
watch(cf_reset, () => turnstile.value?.reset())
// The store is empty before theme initialization and after clearing a session.
// Type assertions do not validate the value passed to the Turnstile SDK.
const turnstileTheme = computed<'dark' | 'light' | 'auto'>(() => {
  const theme = globalStore.theme
  return theme === 'dark' || theme === 'light' ? theme : 'auto'
})
const loadingText: ComputedRef<string> = computed(() => t('cloudflare.turnstile.loadingText'))
// Production widget "Account - Jian Unified System" (domains include jianunifiedsystem.com and localhost).
// The matching secret lives only in the server config ([apollo.turnstile] in jus.toml).
// Cloudflare test keys, for debugging only: 1x00000000000000000000AA always passes,
// 2x00000000000000000000AB always blocks, 3x00000000000000000000FF forces an interactive challenge.
const TURNSTILE_SITE_KEY = '0x4AAAAAAANVWc7MkXgqcP22'

// Turnstile 把裸的 "zh" 当成繁体；按界面语言给出明确的语言代码，换语言时重新渲染。
const turnstileLanguage = computed(() => ({zh: 'zh-cn', en: 'en', ja: 'ja', ko: 'ko'} as Record<string, string>)[locale.value] ?? 'auto')
// flexible 最窄 300px，放不进 320pt 宽手机上的卡片；那时改用 compact（150×140）。
const narrowQuery = window.matchMedia('(max-width: 360px)')
const isNarrow = ref(narrowQuery.matches)
narrowQuery.addEventListener('change', e => { isNarrow.value = e.matches })
</script>

<template>
    <div class="cloudflare-checker-box">
      <div class="cloudflare-checker-loading" role="status">
        <span v-if="show" class="cloudflare-checker-spinner" aria-hidden="true"></span>
        <span class="cloudflare-checker-loading-text">{{ loadingText }}</span>
      </div>
      <vue-turnstile class="cf"
                     v-if="show"
                     :key="turnstileLanguage + (isNarrow ? '-c' : '-f')"
                     :site-key="TURNSTILE_SITE_KEY"
                     v-model="cf_token"
                     ref="turnstile"
                     :size="isNarrow ? 'compact' : 'flexible'"
                     :action="action"
                     :language="turnstileLanguage"
                     :theme="turnstileTheme"/>
    </div>
</template>
<style scoped>

.cloudflare-checker-loading-text {
  color: var(--jus-color-global-neutrals-text-primary);
}

/* 加载层铺满整个框，图标与文字并排，横竖都居中；Turnstile 加载完会盖在它上面。 */
.cloudflare-checker-loading {
  z-index: 0;
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  padding: 0 .75rem;
  text-align: center;
  pointer-events: none;
}

.cloudflare-checker-spinner {
  width: 1.125rem;
  height: 1.125rem;
  flex-shrink: 0;
  border-radius: 50%;
  border: 2px solid var(--jus-color-icarus-primary-300);
  border-right-color: transparent;
  animation: cloudflare-checker-spin 0.8s linear infinite;
}

@keyframes cloudflare-checker-spin {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .cloudflare-checker-spinner { animation-duration: 2.4s; }
}


.cf {
  z-index: 1;
  width: calc(21.875rem + 20px);
  height: 3.5rem;
  margin-top: -5px;
  margin-left: 20px;
  margin-right: -2px;
  padding-bottom: 65px;
  padding-right: 320px;

  overflow: hidden;
  border-radius: 0.5rem;
}

.cloudflare-checker-box {
  position: relative;
  width: 100%;
  max-width: 21.875rem; /* 与输入框同宽；窄屏时随卡片收窄，不再被裁掉两端 */
  height: 3.5rem;
  align-items: center;
  justify-content: center;
  padding-top: 0.2rem;
  display: flex;
  overflow: hidden;

  flex-shrink: 0;

  border-radius: 0.5rem;
  background: var(--jus-color-doraemon-surface);

  /* Input/Inner Default */
  /*box-shadow: -2px -2px 4px 0 var(--jus-color-global-shadow-bottom-right) inset, 2px 2px 4px 0 var(--jus-color-global-shadow-top-left) inset;

   */
  box-shadow: 0 1px inset var(--jus-color-icarus-surface);
}
/* 窄屏玻璃卡片里（原型）：浅灰底、10 圆角、次要色小字；高度保留 3.5rem，给 Turnstile 自己的勾选框 */
@media (max-width: 767px) {
  .cloudflare-checker-box {
    max-width: none;
    border-radius: .625rem;
    background: rgba(118, 118, 128, .12);
    box-shadow: none;
  }
  [data-theme="dark"] .cloudflare-checker-box { background: rgba(118, 118, 128, .24); }
  .cloudflare-checker-loading { font-size: .8125rem; }
  .cloudflare-checker-loading-text { color: var(--jus-color-global-neutrals-text-secondary); }
  .cloudflare-checker-spinner { width: .875rem; height: .875rem; border-color: rgba(60, 60, 67, .4); border-top-color: #2F66E0; border-right-color: rgba(60, 60, 67, .4); }
}
@media (max-width: 360px) {
  /* compact 组件 150×140 自带“正在验证”，我们的占位文字收起，组件在行内居中 */
  .cloudflare-checker-box:has(.cf) { height: auto; min-height: 3.5rem; justify-content: center; padding-top: 0; }
  .cloudflare-checker-box:has(.cf) .cloudflare-checker-loading { display: none; }
  .cf { width: auto; height: auto; margin: 0; }
}
</style>
