<script setup lang="ts">
import LeftSide from "@/components/user/security/userContainer/leftSide/LeftSide.vue"
import RightContent from "@/components/user/security/userContainer/rightContent/RightContent.vue";

import {useSessionStore} from "@/store"
import {computed, ComputedRef, ref, Ref} from "vue";
import {UserPageContent} from "@/types/UserPage";
import { provide } from "vue";

const sessionStore = useSessionStore()

const menuItemIndex: Ref<number> = ref(0);
// 切换方向：往右一段时内容从右滑入，往左则从左滑入（只在窄屏有动画，见样式）
const slideName: Ref<string> = ref('seg-next')

function setMenuItemIndex(val: number) {
  if (val === menuItemIndex.value) return
  slideName.value = val > menuItemIndex.value ? 'seg-next' : 'seg-prev'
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

</script>

<template>
  <div class="jus-apollo-user-container">
    <!-- 左侧边栏 -->
    <!-- 桌面吸顶用 CSS sticky，不用 el-affix：后者在加载时用 JS 算一次偏移，改窗口大小后会错位、
         甚至在 Safari 里把手机分段控件钉在页头上。手机上侧边栏在内容上方，不吸顶。 -->
    <LeftSide class="jus-apollo-user-container-leftSide"/>

    <!-- 右侧内容区域 -->
<!--    <div class="jus-apollo-user-container-content" v-if="globalStore.userPageItemIndex === 0" style="color: var(&#45;&#45;jus-color-global-neutrals-text-primary)">Hello, World!</div>-->
    <Transition :name="slideName" mode="out-in">
      <RightContent :key="menuItemIndex" class="jus-apollo-user-container-content" :page-content="pageContent"/>
    </Transition>

  </div>
</template>

<style scoped>
/* 内容区域 */
.jus-apollo-user-container {
  display: flex;
  flex-direction: row;
  align-items: flex-start;
  justify-content: space-between;
  /* 左 1.25rem：头像与用户名的文字边，和页头标题对齐；右 0：卡片框伸到容器边，
     卡片内 1.25rem 内边距让卡片里的文字/图标右缘正好落在页头“退出登录”的右缘上 */
  padding: 3.625rem 0 2.25rem 1.25rem;
  width: 62.5rem;
  margin: 0 auto;
}

.jus-apollo-user-container-leftSide {
  position: sticky;
  top: calc(6.125rem + 3.625rem);
  flex-shrink: 0;
}
.jus-apollo-user-container-content {
  margin-top: 0;
}

@media (max-width: 979px) {
  .jus-apollo-user-container-leftSide { position: static; }
  .jus-apollo-user-container {
    width: 100%;
    flex-direction: column;
    align-items: stretch;
    gap: 1.5rem;
    /* 两侧 20pt 留白，与页头对齐 */
    padding: 1rem max(1.25rem, env(safe-area-inset-left)) calc(2rem + env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-right));
    /* 平板竖屏（768–979）不把一列卡片拉满整屏：限制在 42rem 的阅读宽度里居中，页头同宽（UserHead.vue） */
    max-width: 42rem;
    margin: 0 auto;
    box-sizing: border-box;
  }
}

/* 窄屏切换分段：旧内容向一侧滑出并淡出，新内容从另一侧滑入并淡入；桌面不做动画（没有 transition 即瞬时完成） */
@media (max-width: 979px) {
  .jus-apollo-user-container { overflow-x: clip; } /* 滑动中的内容不会撑出横向滚动 */
  .seg-next-enter-active, .seg-next-leave-active,
  .seg-prev-enter-active, .seg-prev-leave-active { transition: transform .2s cubic-bezier(.3, .8, .25, 1), opacity .2s ease; }
  .seg-next-enter-from, .seg-prev-leave-to { transform: translateX(1.5rem); opacity: 0; }
  .seg-next-leave-to, .seg-prev-enter-from { transform: translateX(-1.5rem); opacity: 0; }
}
@media (max-width: 979px) and (prefers-reduced-motion: reduce) {
  .seg-next-enter-from, .seg-prev-leave-to, .seg-next-leave-to, .seg-prev-enter-from { transform: none; }
}
</style>