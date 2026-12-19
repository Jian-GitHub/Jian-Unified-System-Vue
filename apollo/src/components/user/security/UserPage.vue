<template>
<!--  <div class="jus-apollo-user-security-page">-->
<!--  </div>-->
  <!-- 头部区域 -->
  <!-- 页头吸顶用 CSS sticky + 整条通栏的磨砂材质（像 iOS/macOS 的导航栏）：内容从下面滚过时被柔化遮住，
       不会和页头文字叠在一起；也不再依赖 el-affix 在加载时算好的固定位置。 -->
  <header class="jus-apollo-user-head-bar">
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
  background: color-mix(in srgb, var(--jus-color-icarus-surface) 72%, transparent);
  -webkit-backdrop-filter: blur(20px) saturate(1.8);
  backdrop-filter: blur(20px) saturate(1.8);
}
@media (prefers-reduced-transparency: reduce) {
  .jus-apollo-user-head-bar { background: var(--jus-color-icarus-surface); -webkit-backdrop-filter: none; backdrop-filter: none; }
}

@media (max-width: 767px) {
  .jus-apollo-user-page-container-component { padding-top: 1.25rem; }
}
</style>
