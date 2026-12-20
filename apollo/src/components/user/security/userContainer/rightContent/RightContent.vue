<script lang="ts">
// 本会话（这个 token）是否已经加载过一次卡片数据；模块级，组件重挂载时保留
let loadedForToken: string | null = null
</script>

<script setup lang="ts">
import UserActionCard from "@/components/user/security/userContainer/rightContent/UserActionCard.vue";
// import { useRouter } from 'vue-router';
// const router = useRouter();
import {useI18n} from "vue-i18n";
const {locale} = useI18n()

import {useSessionStore} from "@/store";
import {UserPageContent} from "@/types/UserPage";
import {onMounted} from "vue";
import {GetUserInfo, GetUserSecurityInfo, UserInfoResponseData, UserSecurityInfoResponseData} from "@/api/AccountActions";
import {AxiosResponse} from "axios";

const store = useSessionStore();

defineProps<{
  pageContent: UserPageContent
}>()

function loadUserSecurityInfo(resp: AxiosResponse<UserSecurityInfoResponseData>) {
  if (resp.status != 200 || resp.data.code != 200) return;
  const securityInfo = resp.data.data;
  // Security
  let i = 0;
  // Contacts
  store.user.security.contacts = securityInfo.contacts;
  store.setActionCardStatus(1, store.actionsIds.securityActions[i++], false);
  // Password
  store.user.security.passwordUpdatedDate.year = securityInfo.passwordUpdatedDate.year;
  store.user.security.passwordUpdatedDate.month = securityInfo.passwordUpdatedDate.month;
  store.user.security.passwordUpdatedDate.day = securityInfo.passwordUpdatedDate.day;
  store.setActionCardStatus(1, store.actionsIds.securityActions[i++], false);
  // Account Security
  store.user.security.accountSecurityTokenNum = securityInfo.accountSecurityTokenNum;
  store.setActionCardStatus(1, store.actionsIds.securityActions[i++], false);
  // Skip Notification Email
  i++;
  // Passkeys
  store.user.security.passkeysNum = securityInfo.passkeysNum;
  store.setActionCardStatus(1, store.actionsIds.securityActions[i++], false);
  // Third-party Accounts
  store.user.security.thirdPartyAccounts = securityInfo.thirdPartyAccounts;
  store.setActionCardStatus(1, store.actionsIds.securityActions[i++], false);
}

function loadUserInfo(resp: AxiosResponse<UserInfoResponseData>) {
  if (resp.status != 200 || resp.data.code != 200) return;
  const userInfo = resp.data.data;
  store.user.id = userInfo.id;
  store.user.avatar = userInfo.avatar;

  // Info
  let i = 0;
  // name
  store.user.info.name.givenName = userInfo.given_name
  store.user.info.name.middleName = userInfo.middle_name
  store.user.info.name.familyName = userInfo.family_name
  store.setActionCardStatus(0, store.actionsIds.infoActions[i++], false)

  // birthday
  store.user.info.birthday.year = userInfo.birthday_year;
  store.user.info.birthday.month = userInfo.birthday_month;
  store.user.info.birthday.day = userInfo.birthday_day;
  store.setActionCardStatus(0, store.actionsIds.infoActions[i++], false)

  // country or region
  store.user.info.locale = userInfo.locate;
  store.setActionCardStatus(0, store.actionsIds.infoActions[i++], false)

  // language
  if (userInfo.language) {
    store.user.info.language = userInfo.language.split('-')[0];
    store.language = store.user.info.language
    locale.value = store.user.info.language
  } else store.user.info.language = '';
  store.setActionCardStatus(0, store.actionsIds.infoActions[i++], false)

  // Security
  // notification email
  store.user.security.notificationEmail = userInfo.notification_email;
  store.setActionCardStatus(1, store.actionsIds.securityActions[3], false)
}

onMounted(async () => {
  // 窄屏切换分段时本组件会重新挂载（滑动动画需要）。数据已经加载过就不再显示骨架屏，只在后台静默刷新。
  if (loadedForToken !== store.token) {
    loadedForToken = store.token
    store.actionsIds.infoActions.forEach(id => {
      store.setActionCardStatus(0, id, true)
    })
    store.actionsIds.securityActions.forEach(id => {
      if (id === 206) return
      store.setActionCardStatus(1, id, true)
    })
  }

  const [userInfo, securityInfo] = await Promise.allSettled([
    GetUserInfo(),
    GetUserSecurityInfo(),
  ])

  if (userInfo.status === 'fulfilled') {
    loadUserInfo(userInfo.value)
  }
  if (securityInfo.status === 'fulfilled') {
    loadUserSecurityInfo(securityInfo.value)
  }

})

</script>

<template>
  <div class="right-content">
    <!-- Title -->
    <div class="page-header">
      <h1 class="main-title">{{ pageContent.title }}</h1>
      <p class="page-description">{{ pageContent.description }}</p>
    </div>

    <!-- User Action Cards -->
    <div class="cards-container">
      <UserActionCard
          v-for="cardAction in pageContent.actions"
          :card="cardAction"
          :loading="cardAction.isFetching"/>
    </div>
  </div>
</template>

<style scoped>
/* Right Content */
.right-content {
  width: 43.75rem;
  display: flex;
  flex-direction: column;
  min-height: 0;
}

.main-title {
  font-weight: 600;
  font-size: 1.75rem;
  line-height: 2.25rem;
  white-space: nowrap;
  letter-spacing: 0.035rem;

  color: var(--jus-color-global-neutrals-text-primary);
  font-style: normal;
}

.page-description {
  font-weight: 400;
  font-size: max(11px, 0.875rem);
  white-space: wrap;

  color: var(--jus-color-global-neutrals-text-primary);
  font-style: normal;
  line-height: normal;
  margin-top: 0.94rem;
}

.page-header {
  /* 标题与说明的文字边对齐卡片里的文字（卡片内边距 1.25rem），而不是对齐卡片的框 */
  padding-left: 1.25rem;
}

.cards-container {
  display: flex;
  flex-wrap: wrap;
  width: 100%;
  gap: 1.25rem;

  margin-top: 2.69rem;
  padding-bottom: 1rem;

}



@media (max-width: 979px) {
  .right-content { width: 100%; }
  .page-header { padding-left: 0; } /* 窄屏：页标题左缘 = 分界线左端 = 卡片外框左缘 */
  .main-title { font-size: 1.375rem; line-height: 1.75rem; white-space: normal; }
  .page-description { font-size: .875rem; line-height: 1.25rem; color: var(--jus-color-global-neutrals-text-secondary); }
  /* 避免最后一行只挂一两个字（如“言。”） */
  .main-title, .page-description { text-wrap: pretty; }
  /* 卡片网格：间距与桌面一致 1.25rem；每列至少 15rem，平板与横屏两列、竖屏手机一列 */
  .cards-container {
    display: grid;
    grid-template-columns: repeat(auto-fill, minmax(min(100%, 15rem), 1fr));
    width: 100%;
    gap: 1.25rem;
    margin-top: 1.5rem;
  }
}
@media (max-width: 767px) {
  .cards-container { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: .75rem; }
}
/* 很窄的手机（<360）：两列会把卡片挤回近似正方形，改单列，卡片仍是横向长方形 */
@media (max-width: 359px) {
  .cards-container { grid-template-columns: minmax(0, 1fr); gap: .625rem; }
}
</style>