<script setup lang="ts">
// 页头：与 Apollo 账户页同一个页头（UserHead + UserPage 的吸顶玻璃），只是第一行是本应用的导航。
// 第一行：铁砧标 + 概览 / 工作 / 发票 / 设置（宽屏再加 Apollo 账户的入口）；第二行：页面标题 + 右侧的主操作（插槽）；下面一条分界线。
// 静止时与页面融为一体；内容滚到它下面时，背后浮起下沿渐隐的模糊，再叠一层通栏直角的液态玻璃。

import { onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import GlassSurface from '@apollo/components/GlassSurface.vue'
import Settings from '@apollo/components/login/setting/Settings.vue'
import { apolloUrl } from '@/api'

defineProps<{ title: string }>()
const { t } = useI18n()

const nav = ['overview', 'work', 'invoices', 'settings'] as const
const paths: Record<(typeof nav)[number], string> = { overview: '/', work: '/work', invoices: '/invoices', settings: '/settings' }

const scrolled = ref(false)
let scroller: HTMLElement | null = null
const onScroll = () => (scrolled.value = (scroller?.scrollTop ?? 0) > 4)
onMounted(() => {
  scroller = document.querySelector('.heph-scroller')
  scroller?.addEventListener('scroll', onScroll, { passive: true })
  onScroll()
})
onBeforeUnmount(() => scroller?.removeEventListener('scroll', onScroll))
</script>

<template>
  <!-- jus-apollo-user-head-bar：Apollo 的全局样式据此在 <980 用 16px 根字号（main.css） -->
  <header :class="['jus-apollo-user-head-bar', 'bar', { scrolled }]">
    <GlassSurface class="bar-glass" />
    <div class="head">
      <nav class="nav-row" :aria-label="t('nav.label')">
        <router-link to="/" class="mark" :aria-label="t('nav.overview')">
          <svg viewBox="0 0 32 32" aria-hidden="true">
            <rect width="32" height="32" rx="7" fill="#3B68C8" />
            <path d="M7 11h15.5c1.9 0 3.5 1.2 3.5 3h-5.5l-1.5 3v2h2.5v3h-11v-3H13v-2l-1.2-1.6C10 14.7 7 14 7 11z" fill="#fff" />
          </svg>
        </router-link>
        <div class="nav-items">
          <router-link v-for="n in nav" :key="n" :to="paths[n]" class="jus-apollo-header-nav-item nav-item"
                       active-class="" exact-active-class="current">
            {{ t(`nav.${n}`) }}
          </router-link>
          <a class="jus-apollo-header-nav-item nav-item apollo" :href="apolloUrl()">Apollo</a>
        </div>
      </nav>
      <div class="title-row">
        <h1 class="title">{{ title }}</h1>
        <div class="actions"><slot /></div>
      </div>
      <!-- 窄屏：外观与语言按钮在第一行右端，随页头一起动（宽屏用 App 里的胶囊） -->
      <Settings in-head class="head-settings" />
      <div class="divider" />
    </div>
  </header>
</template>

<style scoped>
.bar { position: sticky; top: 0; z-index: 5; }
.bar::before {
  content: "";
  position: absolute;
  inset: 0 0 -2rem 0;
  pointer-events: none;
  opacity: 0;
  transition: opacity .25s ease;
  -webkit-backdrop-filter: blur(10px) saturate(1.4);
  backdrop-filter: blur(10px) saturate(1.4);
  -webkit-mask-image: linear-gradient(to bottom, #000 0%, #000 55%, transparent 100%);
  mask-image: linear-gradient(to bottom, #000 0%, #000 55%, transparent 100%);
}
.bar.scrolled::before { opacity: 1; }
.bar > :deep(.bar-glass) { position: absolute; inset: 0; border-radius: 0; opacity: 0; transition: opacity .25s ease; }
.bar.scrolled > :deep(.bar-glass) { opacity: 1; }
.bar > :not(.bar-glass) { position: relative; }
@media (prefers-reduced-transparency: reduce) {
  .bar::before { -webkit-backdrop-filter: none; backdrop-filter: none; background: var(--jus-color-icarus-surface); }
}
@media (prefers-reduced-motion: reduce) {
  .bar::before, .bar > :deep(.bar-glass) { transition: none; }
}

.head {
  margin: 0 auto;
  width: 62.5rem;
  padding: 0 1.25rem;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  color: var(--jus-color-global-neutrals-text-primary);
}

.nav-row {
  height: 2.875rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
}
.mark { display: inline-flex; position: relative; }
.mark::after { content: ""; position: absolute; inset: -14px; }
.mark svg { width: 1rem; height: 1rem; margin-top: .15rem; }
.nav-items { display: flex; gap: 1.5625rem; align-items: center; min-width: 0; }
.nav-item {
  font-weight: 600;
  font-size: max(11px, .75rem);
  line-height: 1rem;
  letter-spacing: .01275rem;
  white-space: nowrap;
  color: inherit;
  text-decoration: none;
  opacity: .7;
  text-shadow: 0 4px 4px rgba(0, 0, 0, .25);
  transition: opacity .2s ease, color .2s ease;
}
.nav-item:hover { opacity: 1; }
.nav-item.current { opacity: 1; color: var(--jus-color-global-text-blue); text-shadow: none; }
.nav-item:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 4px; border-radius: 2px; opacity: 1; }
.bar.scrolled .nav-item, .bar.scrolled .title { text-shadow: none; }

.title-row { min-height: 2.9375rem; display: flex; align-items: center; justify-content: space-between; gap: 1rem; }
.title {
  font-weight: 500;
  font-size: 1.25rem;
  line-height: 1.75rem;
  letter-spacing: -.08px;
  text-shadow: rgba(0, 0, 0, .25) 0 4px 8px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  min-width: 0;
}
.actions { display: flex; align-items: center; gap: 1rem; flex: none; }

.divider { height: 1px; background: var(--jus-color-global-neutrals-text-dividers); }

/* 宽屏不渲染页头里的设置（Settings 自己按宽度决定）；这里只给窄屏定位 */
@media (max-width: 979px) {
  .head {
    width: 100%;
    max-width: 42rem;
    position: relative;
    padding: env(safe-area-inset-top) max(1.25rem, env(safe-area-inset-right)) 0 max(1.25rem, env(safe-area-inset-left));
  }
  /* 第一行右端给 22px 的外观按钮让出位置（图标 + .75rem） */
  .nav-row { padding-right: calc(22px + .75rem); }
  .nav-items { gap: 1.125rem; }
  .apollo { display: none; }
  .head-settings {
    position: absolute;
    z-index: 3;
    top: calc(env(safe-area-inset-top) + (2.875rem - 44px) / 2);
    right: calc(max(1.25rem, env(safe-area-inset-right)) - 11px);
  }
  .title-row { min-height: 2.75rem; }
  .title, .nav-item { text-shadow: none; }
  .nav-item { opacity: .75; }
}
@media (max-width: 399px) {
  .nav-items { gap: .75rem; }
  .nav-item { font-size: 11px; }
}
</style>
