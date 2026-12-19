<template>
<!--  <div class="jus-apollo-user-security-page">-->
<!--  </div>-->
  <!-- 头部区域 -->
  <!-- 页头吸顶用 CSS sticky（不再依赖 el-affix 在加载时算死的位置）。
       静止时和设计稿一样是透明的 1000px 页头；只有内容滚到它下面时，页头这块（不是整条通栏）才浮起一层
       Figma 里的 Glass Blur 10 磨砂，把滚过的内容柔化掉。 -->
  <header :class="['jus-apollo-user-head-bar', { scrolled }]">
    <UserHead/>
  </header>

  <!-- 内容区域 -->
<!--  <div class="content-wrapper">-->
  <UserContainer class="jus-apollo-user-page-container-component"/>
  <UserActionDialog/>
<!--  </div>-->
</template>

<script setup lang="ts">
import UserHead from "@/components/user/security/userHead/UserHead.vue";
import UserContainer from "@/components/user/security/userContainer/UserContainer.vue";
import UserActionDialog from "@/components/user/basic/UserActionDialog.vue";
import {onBeforeUnmount, onMounted, ref} from "vue";

// 页面滚动发生在 App.vue 的 .jus-apollo-page 容器里
const scrolled = ref(false)
let scroller: HTMLElement | null = null
const onScroll = () => { scrolled.value = (scroller?.scrollTop ?? 0) > 4 }
onMounted(() => {
  scroller = document.querySelector('.jus-apollo-page')
  scroller?.addEventListener('scroll', onScroll, {passive: true})
  onScroll()
})
onBeforeUnmount(() => scroller?.removeEventListener('scroll', onScroll))
</script>

<style scoped>
.jus-apollo-user-security-page {
  height: 100vh;
  width: 62.5rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: flex-start;

  align-self: stretch;
}

.jus-apollo-user-page-container-component{
  padding-top: calc(3.625rem /* Padding Space */);;
}
/* 内容部分独立滚动 */
/*
.content-wrapper {
  overflow: visible;
}

 */
.as{
  padding-top: calc(6.125rem /* Head Height */ + 3.625rem /* Padding Space */);
}

.jus-apollo-user-head-bar {
  position: sticky;
  top: 0;
  z-index: 5;
}
.jus-apollo-user-head-bar :deep(.jus-apollo-head) {
  transition: background-color .25s ease, box-shadow .25s ease, -webkit-backdrop-filter .25s ease, backdrop-filter .25s ease;
}
/* 滚动后页头变成一块薄玻璃（参照 cliproxy keeper 的 GlassSurface 做法）：
   - 135° 渐变薄色（38% → 22% → 32%），和页面背景有一点亮度差，才读得出“一层玻璃”；
   - 6px 模糊：滑到下面的卡片轮廓、图标、文字仍认得出形状，只是柔化了，不是被盖住；
   - 玻璃感来自 1px 亮边与上沿内高光，不靠投影（导航栏不该浮成一张卡片）；
   - 滚动时去掉页头文字的投影，叠在玻璃上更干净。 */
.jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-head) {
  background: linear-gradient(135deg,
      color-mix(in srgb, var(--jus-color-icarus-surface) 38%, transparent),
      color-mix(in srgb, var(--jus-color-icarus-surface) 22%, transparent) 48%,
      color-mix(in srgb, var(--jus-color-icarus-surface) 32%, transparent));
  -webkit-backdrop-filter: blur(6px) saturate(1.8);
  backdrop-filter: blur(6px) saturate(1.8);
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 rgb(255 255 255 / 70%), inset 0 -1px 0 rgb(0 0 0 / 4%);
}
[data-theme="dark"] .jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-head) {
  background: linear-gradient(135deg,
      color-mix(in srgb, var(--jus-color-icarus-surface) 34%, transparent),
      color-mix(in srgb, var(--jus-color-icarus-surface) 20%, transparent) 48%,
      color-mix(in srgb, var(--jus-color-icarus-surface) 28%, transparent));
  box-shadow: inset 0 0 0 1px var(--glass-border), inset 0 1px 0 rgb(255 255 255 / 10%), inset 0 -1px 0 rgb(0 0 0 / 25%);
}
.jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-header-nav-item),
.jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-head-page-title) {
  text-shadow: none;
}
@media (prefers-reduced-transparency: reduce) {
  .jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-head) { background: var(--jus-color-icarus-surface); -webkit-backdrop-filter: none; backdrop-filter: none; }
}
@media (prefers-reduced-motion: reduce) {
  .jus-apollo-user-head-bar :deep(.jus-apollo-head) { transition: none; }
}

@media (max-width: 767px) {
  .jus-apollo-user-page-container-component { padding-top: 1.25rem; }
}
</style>
