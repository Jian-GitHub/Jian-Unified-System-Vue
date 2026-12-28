<script setup lang="ts">
// 页头：与 Apollo 账户页同一个页头（UserHead + UserPage 的吸顶玻璃），只是第一行是本应用的导航。
// 第一行：标志 + 服务器 / 服务 / 流量 / 事件 / 设置（宽屏再加 Apollo 账户的入口）；第二行：返回、页面标题 + 右侧的内容（插槽）；下面一条分界线。
// 静止时与页面融为一体；内容滚到它下面时，背后浮起下沿渐隐的模糊，再叠一层通栏直角的液态玻璃。

import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import GlassSurface from '@apollo/components/GlassSurface.vue'
import Settings from '@apollo/components/login/setting/Settings.vue'
import Mark from '@/components/Mark.vue'
import { apolloUrl, live } from '@/api'

/** back：标题前面放返回箭头，指向这个地址（详情页回到各自的列表）。 */
defineProps<{ title: string; back?: string }>()
const { t } = useI18n()

const nav = ['servers', 'services', 'traffic', 'incidents', 'settings'] as const
const paths: Record<(typeof nav)[number], string> = { servers: '/', services: '/services', traffic: '/traffic', incidents: '/incidents', settings: '/settings' }
const open = computed(() => live.snap.value?.open_incidents ?? 0)

const scrolled = ref(false)
let scroller: HTMLElement | null = null
const onScroll = () => (scrolled.value = (scroller?.scrollTop ?? 0) > 4)
onMounted(() => {
  scroller = document.querySelector('.argus-scroller')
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
        <router-link to="/" class="mark" :aria-label="t('nav.servers')">
          <Mark />
        </router-link>
        <div class="nav-items">
          <router-link v-for="n in nav" :key="n" :to="paths[n]" class="jus-apollo-header-nav-item nav-item"
                       active-class="" exact-active-class="current">
            <span class="ink">{{ t(`nav.${n}`) }}</span><span v-if="n === 'incidents' && open" class="count" :aria-label="t('nav.open', { n: open })"><span class="ink">{{ open > 99 ? '99+' : open }}</span></span>
          </router-link>
          <a class="jus-apollo-header-nav-item nav-item apollo" :href="apolloUrl()"><span class="ink">Apollo</span></a>
        </div>
      </nav>
      <div class="title-row">
        <div class="title-side">
          <router-link v-if="back" :to="back" class="back" :aria-label="t('nav.back')">
            <svg viewBox="0 0 12 20" aria-hidden="true"><path d="M10 2 2 10l8 8" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" /></svg>
          </router-link>
          <slot name="before" />
          <h1 class="title">{{ title }}</h1>
        </div>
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
.mark svg { width: max(1.5rem, 24px); }
.nav-items { display: flex; gap: 1.5625rem; align-items: center; min-width: 0; }
.nav-item {
  display: inline-flex;
  align-items: center;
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
.title-side { display: flex; align-items: center; gap: .625rem; min-width: 0; }
/* 卡片外面的东西（标志、标题、导航、返回箭头）一律与卡片的边对齐；点击区向外扩到 44px */
.back { position: relative; display: inline-flex; flex: none; color: var(--jus-color-global-text-blue); margin-right: .125rem; }
.back svg { width: .6875rem; height: 1.125rem; margin-left: -1px; }
.back::after { content: ""; position: absolute; inset: -13px -16px; }
.back:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 6px; border-radius: 2px; }
/* 只按字形本身的高度居中，不受字体上下留白影响：文字与红圈、红圈与数字才真正在一条线上 */
.ink { display: block; font-weight: inherit; text-box: trim-both cap alphabetic; }
/* 未结束的事件数 */
.count {
  /* 用整数像素：字高 8、圈高 16，上下才能分得一样多 */
  display: inline-flex; align-items: center; justify-content: center; margin-left: .3125rem; padding: 0 5px; min-width: 16px; height: 16px;
  box-sizing: border-box; border-radius: 8px; font-size: 11px; line-height: 1; letter-spacing: 0; font-variant-numeric: tabular-nums;
  color: #fff; background: #D32F2F; text-shadow: none;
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
  /* 放不下就折行，名字要看得全 */
  .title { white-space: normal; overflow-wrap: break-word; padding-block: .125rem; }
  .title, .nav-item { text-shadow: none; }
  .nav-item { opacity: .75; }
}
@media (max-width: 399px) {
  .actions { gap: .625rem; }
  .nav-items { gap: .75rem; }
  .nav-item { font-size: 11px; }
}
/* 窄手机把宽度全让给五个导航词；英文与日文的词长，所有手机都要让 */
@media (max-width: 359px) {
  .mark { display: none; }
  .nav-items { flex: 1; justify-content: space-between; gap: .375rem; }
  .count { width: 6px; min-width: 0; height: 6px; padding: 0; margin: 0 0 .5rem 2px; font-size: 0; }
}
@media (max-width: 479px) {
  .mark:is(:lang(en), :lang(ja)) { display: none; }
  .nav-items:is(:lang(en), :lang(ja)) { flex: 1; justify-content: space-between; gap: .375rem; }
  .count:is(:lang(en), :lang(ja)) { width: 6px; min-width: 0; height: 6px; padding: 0; margin: 0 0 .5rem 2px; font-size: 0; }
}
@media (max-width: 359px) {
  .nav-item:lang(ja) { font-size: 10px; letter-spacing: -.02em; }
}
</style>
