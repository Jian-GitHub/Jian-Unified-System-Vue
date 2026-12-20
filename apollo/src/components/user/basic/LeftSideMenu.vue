<script setup lang="ts">
import {computed, ComputedRef, inject, Ref} from "vue";
import {useI18n} from "vue-i18n";
import GlassSurface from "@/components/GlassSurface.vue";
import {useSessionStore} from "@/store"

const globalStore = useSessionStore()
const {t} = useI18n()
const menu_user_info: ComputedRef<string> = computed(() => t('user_container.left_side.menu.user_info'))
const menu_security: ComputedRef<string> = computed(() => t('user_container.left_side.menu.security'))

const menuItemIndex: Ref<number> = inject<Ref<number>>('menuItemIndex')
const setMenuItemIndex = inject<(val: number) => void>('setMenuItemIndex')!

const menuItems = [
  menu_user_info,
  menu_security
]
</script>

<template>
  <div class="side-menu">
    <!-- 手机上整条菜单是一枚液体玻璃分段控件；桌面隐藏 -->
    <GlassSurface class="side-menu-glass"/>
    <!-- 选中滑块：切换时从一段滑到另一段（iOS 分段控件），而不是瞬间跳过去 -->
    <span class="seg-thumb" aria-hidden="true" :style="{ transform: `translateX(${menuItemIndex * 100}%)` }"/>
    <div v-for="(item, index) in menuItems"
         :key="menuItems.indexOf(item)"
         role="button"
         tabindex="0"
         :aria-current="index === menuItemIndex ? 'page' : undefined"
         :class="['menu-item', {'active': index === menuItemIndex}]"
         @click="setMenuItemIndex(index)"
         @keydown.enter="setMenuItemIndex(index)"
         @keydown.space.prevent="setMenuItemIndex(index)">
      {{ item }}
    </div>
  </div>
</template>

<style scoped>
.side-menu-glass, .seg-thumb { display: none; }

.side-menu {
  margin-top: 2.44rem;
  display: inline-flex;
  flex-direction: column;
  justify-content: center;
  align-items: flex-start;
  /* each row is a 44px-high hit area (HIG), so no extra gap */
  gap: 0;
}

.menu-item {
  min-height: 44px;
  display: flex;
  align-items: center;
  font-family: 'PingFang SC', sans-serif;
  font-weight: 600;
  font-size: 1.125rem;
  color: var(--jus-color-global-neutrals-text-primary);
  white-space: nowrap;
  cursor: pointer;

  font-style: normal;
  line-height: normal;
  letter-spacing: -0.0675rem;
}

.menu-item:focus-visible {
  outline: 2px solid var(--jus-color-global-icon-blue);
  outline-offset: 2px;
  border-radius: 0.25rem;
}

.menu-item.active {
  color: var(--jus-color-global-text-blue);
  font-size: 1.125rem;
  font-style: normal;
  font-weight: 600;
  line-height: normal;
  letter-spacing: -0.045rem;
}

/* 手机：iOS 分段控件（segmented control），两段等宽，选中段是浮起的胶囊 */
@media (max-width: 979px) {
  .side-menu {
    display: flex;
    flex-direction: row;
    align-items: stretch;
    width: 100%;
    margin-top: 1rem;
    padding: 0.125rem;
    position: relative;
    border-radius: 0.5625rem; /* iOS 分段控件：外 9pt，内 7pt，高 32pt */
  }
  .side-menu-glass { display: block; }
  .menu-item { position: relative; z-index: 1; }
  .seg-thumb {
    display: block;
    position: absolute;
    z-index: 1;
    top: 0.125rem; bottom: 0.125rem; left: 0.125rem;
    width: calc((100% - 0.25rem) / 2);
    border-radius: 0.4375rem;
    background: var(--jus-color-icarus-surface);
    box-shadow: 0 1px 3px rgba(0, 0, 0, 0.12), 0 1px 1px rgba(0, 0, 0, 0.04);
    /* 带一点回弹感的缓动，时长与 iOS 分段控件相近 */
    transition: transform .32s cubic-bezier(.3, .8, .25, 1);
    will-change: transform;
  }
  .menu-item { z-index: 2; }
  .menu-item {
    flex: 1;
    justify-content: center;
    min-height: 1.75rem;
    padding: 0.125rem 0.5rem;
    border-radius: 0.4375rem;
    font-size: 0.8125rem;
    letter-spacing: 0;
    transition: color .25s ease;
  }
  /* iOS 分段控件：未选中 = 次要色常规字重，选中 = 主色加粗（之前反过来，未选中的看起来更醒目） */
  .menu-item { color: var(--jus-color-global-neutrals-text-secondary); font-weight: 500; }
  .menu-item.active {
    font-size: 0.8125rem;
    letter-spacing: 0;
    color: var(--jus-color-global-neutrals-text-primary);
    font-weight: 600;
  }
}
@media (max-width: 979px) and (prefers-reduced-motion: reduce) {
  .menu-item, .seg-thumb { transition: none; }
}
</style>