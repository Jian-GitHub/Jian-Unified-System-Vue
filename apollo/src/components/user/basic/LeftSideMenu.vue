<script setup lang="ts">
import {computed, ComputedRef, inject, Ref} from "vue";
import {useI18n} from "vue-i18n";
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
    <div v-for="(item, index) in menuItems"
         :key="menuItems.indexOf(item)"
         role="button"
         tabindex="0"
         :class="['menu-item', {'active': index === menuItemIndex}]"
         :aria-current="index === menuItemIndex ? 'page' : undefined"
         @click="setMenuItemIndex(index)"
         @keydown.enter="setMenuItemIndex(index)"
         @keydown.space.prevent="setMenuItemIndex(index)">
      {{ item }}
    </div>
  </div>
</template>

<style scoped>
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
</style>