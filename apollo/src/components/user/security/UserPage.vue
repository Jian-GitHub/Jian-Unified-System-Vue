<template>
<!--  <div class="jus-apollo-user-security-page">-->
<!--  </div>-->
  <!-- 头部区域 -->
  <!-- 页头吸顶用 CSS sticky（不再依赖 el-affix 在加载时算死的位置）。
       静止时页头透明、无边框无底色；内容滚到它下面时，背后浮起下沿渐隐的模糊，其上再叠一层通栏直角的液态玻璃（GlassSurface）。 -->
  <header :class="['jus-apollo-user-head-bar', { scrolled }]">
    <GlassSurface class="jus-apollo-head-glass"/>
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
import GlassSurface from "@/components/GlassSurface.vue";
import UserContainer from "@/components/user/security/userContainer/UserContainer.vue";
import UserActionDialog from "@/components/user/basic/UserActionDialog.vue";
import {onBeforeUnmount, onMounted, ref} from "vue";
import {useSessionStore} from "@/store";
import {tokenRequested} from "@/utils/tokenRequest";

const store = useSessionStore()

// 页面滚动发生在 App.vue 的 .jus-apollo-page 容器里
const scrolled = ref(false)
let scroller: HTMLElement | null = null
const onScroll = () => { scrolled.value = (scroller?.scrollTop ?? 0) > 4 }
onMounted(() => {
  scroller = document.querySelector('.jus-apollo-page')
  scroller?.addEventListener('scroll', onScroll, {passive: true})
  onScroll()
  if (tokenRequested()) {
    store.userActionDialogId = store.actionsIdsObject.securityAction.security
    store.userActionDialogVisible = true
  }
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
/* 滚动后：页头本身不加任何边框、底色、圆角，不做成“一块板”——
   只在页头背后铺一层没有边界的模糊，下沿用遮罩渐隐到 0，和页面背景融为一体（类似 iOS 26 的滚动边缘效果）。
   滑到下面的内容在页头处被柔化，文字依然清楚，但看不出哪里是页头的边。 */
.jus-apollo-user-head-bar::before {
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
.jus-apollo-user-head-bar.scrolled::before { opacity: 1; }
/* 在这层渐隐模糊之上，再叠 keeper 的液态玻璃（GlassSurface：边缘折射、薄色、高光、渐变描边），通栏、直角、无圆角 */
.jus-apollo-user-head-bar > :deep(.jus-apollo-head-glass) {
  position: absolute;
  inset: 0;
  border-radius: 0;
  opacity: 0;
  transition: opacity .25s ease;
}
.jus-apollo-user-head-bar.scrolled > :deep(.jus-apollo-head-glass) { opacity: 1; }
.jus-apollo-user-head-bar > :not(.jus-apollo-head-glass) { position: relative; }
.jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-header-nav-item),
.jus-apollo-user-head-bar.scrolled :deep(.jus-apollo-head-page-title) {
  text-shadow: none;
}
@media (prefers-reduced-transparency: reduce) {
  .jus-apollo-user-head-bar::before {
    -webkit-backdrop-filter: none; backdrop-filter: none;
    background: var(--jus-color-icarus-surface);
  }
}
@media (prefers-reduced-motion: reduce) {
  .jus-apollo-user-head-bar::before,
  .jus-apollo-user-head-bar > :deep(.jus-apollo-head-glass) { transition: none; }
}


@media (max-width: 979px) {
  .jus-apollo-user-page-container-component { padding-top: 1.25rem; }
}
</style>
