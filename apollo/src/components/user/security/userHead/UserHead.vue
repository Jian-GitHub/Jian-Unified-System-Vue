<script setup lang="ts">
import SearchIcon from "@/assets/icon/search_20x20.svg"
import HeadDivider from "@/assets/svg/head_divider.svg"
import {computed, ComputedRef} from "vue";
import ApolloLogoNormal from "@/components/user/basic/ApolloLogoNormal.vue";
import {useLocalStore, useSessionStore} from "@/store";

const localStore = useLocalStore()
const sessionStore = useSessionStore()

import {useI18n} from "vue-i18n";
import router from "@/router";
import axios from "@/api/axiosInstance";
import {ElMessage} from "element-plus";
import {clearAuthorization} from "@/utils/sso";
import {hephaestusUrl} from "@/config/apps";

const {t, locale} = useI18n()

const titleText: ComputedRef<string> = computed(() => t('head.title'))
const logoutText: ComputedRef<string> = computed(() => t('head.logout'))

const menu_alfheim: ComputedRef<string> = computed(() => t('head.menu.alfheim'))
const menu_argus: ComputedRef<string> = computed(() => t('head.menu.argus'))
const menu_hermes: ComputedRef<string> = computed(() => t('head.menu.hermes'))

const logout = async () => {
  try {
    await axios.post('/api/v1/sso/logout');
  } catch (e: any) {
    if (e.response?.status !== 401) {
      ElMessage.error(locale.value.startsWith('zh') ? '退出失败，请稍后重试' : 'Sign out failed. Please try again.');
      return;
    }
  }
  clearAuthorization();
  localStore.clear();
  sessionStore.clear();
  await router.push({name: 'Login'});
}

</script>

<template>
  <div class="jus-apollo-head">
    <div class="jus-apollo-header">
      <!-- Apollo Icon -->
      <div class="apple-icon">
        <ApolloLogoNormal/>
      </div>
      <!-- Navigation Menu -->
      <div class="jus-apollo-header-nav-items">
        <a class="jus-apollo-header-nav-item app-link" :href="hephaestusUrl()">Hephaestus</a>
        <div class="jus-apollo-header-nav-item">{{ menu_alfheim }}</div>
        <div class="jus-apollo-header-nav-item">{{ menu_argus }}</div>
        <div class="jus-apollo-header-nav-item">{{ menu_hermes }}</div>
        <div class="jus-apollo-header-nav-item">
          <SearchIcon class="search-icon"/>
        </div>
      </div>
    </div>
    <!-- Title -->
    <div class="jus-apollo-head-title-section">
      <div class="jus-apollo-head-page-title">{{ titleText }}</div>
      <button type="button"
              :class="['jus-apollo-head-logout-button', {'jus-apollo-head-logout-button-ja': locale === 'ja'}]"
              @click="logout()">
        {{ logoutText }}
      </button>
    </div>
    <!-- Divider -->
    <div class="jus-apollo-head-divider">
      <HeadDivider alt="jus-apollo-head-divider"/>
    </div>
  </div>
</template>

<style scoped>
/* Head */
.jus-apollo-head {
  z-index: 1;
  top: 0;
  margin: 0 auto;
  display: flex;
  width: 62.5rem;
  height: 6.125rem;
  /* 文字网格：页头左右文字边与下方内容的文字边对齐（左 1.25rem = 头像/用户名，右 1.25rem = 卡片内图标右缘） */
  padding: 0 1.25rem;
  flex-direction: column;
  align-items: center;

  border-radius: 0.75rem;

  /* Figma 的 Glass Blur 10 现在由外层通栏 .jus-apollo-user-head-bar 提供（UserPage.vue） */

  color: var(--jus-color-global-neutrals-text-primary);
  /* 不用 border：1px 透明边会把页头文字整体推右 1px，偏离文字网格；滚动后玻璃的亮边由 UserPage 的 inset box-shadow 画 */
}

.jus-apollo-header {
  height: 2.875rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 0.625rem 0;
  opacity: 0.7;
  align-self: stretch;
}

.apple-icon svg {
  width: 1rem; /* Figma: 16 */
  height: 1rem;
  aspect-ratio: 1/1;
  margin-top: 0.15rem;
}

.apple-icon img {
  width: 1rem;
  height: 1rem;
  aspect-ratio: 1/1;
  margin-top: 0.15rem;
}

.jus-apollo-header-nav-items {
  display: flex;
  gap: 1.5625rem;
  align-items: center;
  justify-content: flex-end;
}

.jus-apollo-header-nav-item {
  font-family: 'PingFang SC', sans-serif;
  font-weight: 600;
  font-size: max(11px, 0.75rem); /* Figma: PingFang SC Semibold 12 / 16；窄窗口不小于 11pt（HIG） */
  line-height: 1rem;
  white-space: nowrap;

  text-shadow: 0 4px 4px rgba(0, 0, 0, 0.25);

  /* Web/Caption */
  font-style: normal;
  letter-spacing: 0.01275rem;
}
.app-link { color:inherit; text-decoration:none; transition:opacity .2s ease,color .2s ease; }
.app-link:hover,.app-link:focus-visible { color:var(--jus-color-global-icon-blue); opacity:1; }

.search-icon {
  width: 1.25rem; /* Figma: Search 20x20 */
  height: 1.25rem;
  overflow: hidden;
  aspect-ratio: 1/1;
  margin-top: 0.15rem;
}

.jus-apollo-head-title-section {
  height: 2.9375rem;
  display: flex;
  align-items: center;
  justify-content: space-between;

  align-self: stretch;
}

.jus-apollo-head-page-title {
  font-weight: 500;
  font-size: 1.25rem; /* Figma: Medium 20 / 28 */
  line-height: 1.75rem;
  text-shadow: rgba(0, 0, 0, 0.25) 0 4px 8px;
  white-space: nowrap;
  letter-spacing: -0.08px;
}

.jus-apollo-head-logout-button {
  border: none;
  background: var(--jus-color-global-icon-blue);
  border-radius: 0.6875rem;
  padding: 0 0.6875rem;
  height: 1.5rem; /* Figma: 70 × 24 */
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.625rem;
  box-shadow: 0 0.125rem 0.25rem 0 rgba(0, 0, 0, 0.25);
  min-width: 4.375rem;
  cursor: pointer;
  font-family: 'Inter', 'Noto Sans JP', 'Noto Sans SC', sans-serif;
  font-weight: 400;
  font-size: max(11px, 0.75rem); /* Figma: Inter 12 */
  color: white;
  white-space: nowrap;
}

.jus-apollo-head-logout-button:focus-visible {
  outline: 2px solid var(--jus-color-global-icon-blue);
  outline-offset: 3px;
}

.jus-apollo-head-logout-button-ja {
  min-width: 5rem;
}

.jus-apollo-head-divider {
  display: flex;
  align-items: center;
  justify-content: center;

  flex-direction: column;
  align-self: stretch;

  height: 0.0625rem;
}

.jus-apollo-head-divider svg {
  height: 0.0625rem;
  width: 100%;
  color: var(--jus-color-global-neutrals-text-dividers);
  background: var(--jus-color-global-neutrals-text-dividers);
}

/* 紧凑布局（<980）：页头与内容同宽（最多 42rem）居中；只保留可用的入口（Hephaestus），占位的 Alfheim/Argus/Hermes/搜索 隐藏。
   右上角固定的设置胶囊（Settings.vue）占据视口右侧 --pill-reserve 的宽度，第一行只在它真的会压到时才让位，
   所以缩到最小也不会被胶囊盖住；第二行（标题、退出登录）在胶囊下方，保持在文字线上。 */
@media (max-width: 979px) {
  .jus-apollo-head {
    --pill-reserve: 10.5rem;   /* 胶囊 8.75rem + 右边距 1rem + 与文字至少 0.75rem 的间隔 */
    width: 100%;
    max-width: 42rem;
    margin: 0 auto;
    box-sizing: border-box;
    height: auto;
    /* 手机文字线 = 卡片外边距 1.25rem + 卡片内边距 1rem：页头文字与卡片里的文字落在同一条竖线上 */
    padding: env(safe-area-inset-top) calc(max(1.25rem, env(safe-area-inset-right)) + 1rem) 0 calc(max(1.25rem, env(safe-area-inset-left)) + 1rem);
    border-radius: 0;
  }
  .jus-apollo-header-nav-item:not(.app-link) { display: none; }
  /* 让位 = 胶囊占的宽度 − 页头右侧到视口右缘的距离（页头外边距 + 文字线内边距 2.25rem），不足 0 则不让 */
  .jus-apollo-header { padding-right: max(0px, calc(var(--pill-reserve) - (100vw - min(100vw, 42rem)) / 2 - 2.25rem)); }
  .jus-apollo-head-title-section { min-height: 2.75rem; }
  .jus-apollo-head-page-title { font-size: 1.25rem; text-shadow: none; }
  .jus-apollo-header-nav-item { text-shadow: none; }
  .jus-apollo-head-logout-button { height: 1.75rem; font-size: .8125rem; box-shadow: none; }
}
@media (max-width: 767px) {
  .jus-apollo-head { --pill-reserve: 10rem; } /* 手机上胶囊更小（8.25rem，右边距 1rem，Settings.vue） */
}
</style>
