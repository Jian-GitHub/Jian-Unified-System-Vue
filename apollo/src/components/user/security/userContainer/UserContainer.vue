<script setup lang="ts">
import LeftSide from "@/components/user/security/userContainer/leftSide/LeftSide.vue"
import RightContent from "@/components/user/security/userContainer/rightContent/RightContent.vue";

import {useSessionStore} from "@/store"
import {computed, ComputedRef, onBeforeUnmount, onMounted, ref, Ref} from "vue";
import {UserPageContent} from "@/types/UserPage";
import { provide } from "vue";

const sessionStore = useSessionStore()

const menuItemIndex: Ref<number> = ref(0);

function setMenuItemIndex(val: number) {
  menuItemIndex.value = val
}

const pageContent: ComputedRef<UserPageContent> = computed(() => {
  return menuItemIndex.value === 0 ? sessionStore.infoPageContent : sessionStore.securityPageContent
})
// onMounted(()=>{
//   alert("进入")
// })
// onBeforeUnmount(()=>{
//   alert("执行")
// })

provide('menuItemIndex', menuItemIndex)
provide('setMenuItemIndex', setMenuItemIndex)

const offsetTop = 9.75 * parseFloat(getComputedStyle(document.documentElement).fontSize);

// 与 CSS 断点一致（max-width: 767px）
const compactQuery = window.matchMedia('(max-width: 767px)');
const isCompact = ref(compactQuery.matches);
const onCompactChange = (e: MediaQueryListEvent) => { isCompact.value = e.matches };
onMounted(() => compactQuery.addEventListener('change', onCompactChange));
onBeforeUnmount(() => compactQuery.removeEventListener('change', onCompactChange));
</script>

<template>
  <div class="jus-apollo-user-container">
    <!-- 左侧边栏 -->
    <!-- 手机上侧边栏在内容上方，不再吸顶 -->
    <LeftSide v-if="isCompact" class="jus-apollo-user-container-leftSide"/>
    <el-affix v-else :offset="offsetTop" :z-index="0" target=".jus-apollo-user-container">
      <LeftSide class="jus-apollo-user-container-leftSide"/>
    </el-affix>

    <!-- 右侧内容区域 -->
<!--    <div class="jus-apollo-user-container-content" v-if="globalStore.userPageItemIndex === 0" style="color: var(&#45;&#45;jus-color-global-neutrals-text-primary)">Hello, World!</div>-->
    <RightContent class="jus-apollo-user-container-content" :page-content="pageContent"/>

  </div>
</template>

<style scoped>
/* 内容区域 */
.jus-apollo-user-container {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: space-between;
  padding: 3.625rem 1.25rem 2.25rem 1.25rem;
  width: 62.5rem;
  margin: 0 auto;
}

.jus-apollo-user-container-leftSide {
  top: calc(6.125rem + 3.625rem);
}
.jus-apollo-user-container-content {
  margin-top: 0;
}

@media (max-width: 767px) {
  .jus-apollo-user-container {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 1.5rem;
    padding: 1.25rem 1rem calc(2rem + env(safe-area-inset-bottom));
  }
}
</style>