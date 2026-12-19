<script setup lang="ts">
import {UserPageContent} from "@/types/UserPage";
import {UserAction} from "@/types/dialog/UserAction";
import {useSessionStore} from "@/store";
import {useI18n} from "vue-i18n";
const globalStore = useSessionStore();
const {locale} = useI18n()

defineProps<{
  card: UserAction;
  loading: boolean;
}>()

const cardIconColorClass = (cardIsDanger: boolean) => {
  if (cardIsDanger == null || cardIsDanger === false) return '';
  switch (locale.value) {
    case 'zh':
      return 'cn';
    case 'ja':
      return 'jp';
    case 'ko':
      return 'kr';
    case 'en':
      return 'us';
    default:
      return 'defaultRed';
  }
}

function openActionDialog(id: number) {
  globalStore.userActionDialogVisible = true
  // globalStore.userActionDialogLoading = true
  globalStore.userActionDialogId = id

  // CLose loading
  // setTimeout(() => {
  //   globalStore.userActionDialogLoading = false
  // }, 1250)
}
</script>

<template>
<!--  <div class="cards-container">-->
    <div class="user-action-card"
         role="button"
         tabindex="0"
         :class="[{'danger': card.isDanger === true}, cardIconColorClass(card.isDanger === true)]"
         :key="card.id"
         @click="openActionDialog(card.id)"
         @keydown.enter="openActionDialog(card.id)"
         @keydown.space.prevent="openActionDialog(card.id)">
      <div class="card-header">
        <h2 class="card-title">{{ card.title }}</h2>
        <div class="card-icon">
          <Component :is="card.icon"/>
        </div>
      </div>
      <el-skeleton :loading="loading"
                   animated
                   :throttle="{ leading: 0, trailing: 500, initVal: true }">
        <template #template>
          <div class="card-content" style="gap:0.25rem;">
            <el-skeleton-item variant="p" class="is-first" style="margin-left: 0; margin-right: auto;"/>
            <el-skeleton-item variant="p"/>
            <el-skeleton-item variant="p"/>
          </div>
        </template>
        <template #default>
          <div class="card-content">
            <p>{{ card.text_line1 }}</p>
            <p>{{ card.text_line2 }}</p>
            <p>{{ card.text_line3 }}</p>
          </div>
        </template>
      </el-skeleton>
    </div>
<!--  </div>-->
</template>

<style scoped>
.user-action-card {
  cursor: pointer;
  display: flex;
  width: 19.6875rem;
  height: 8.125rem;
  padding: 0.625rem 1.25rem;
  flex-direction: column;
  align-items: flex-start;
  flex-shrink: 0;
  aspect-ratio: 63/26;

  border-radius: 0.75rem;

  /* 磨砂玻璃（main.css 的 --glass-*）：透出背后的光斑，按压时轻微下沉 */
  background: var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.6);
  backdrop-filter: blur(var(--glass-blur)) saturate(1.6);
  border: 1px solid var(--glass-border);
  box-shadow: var(--glass-highlight), var(--glass-shadow);
  transition: transform .2s cubic-bezier(.2, .75, .25, 1), box-shadow .2s ease, background-color .2s ease;
}

.user-action-card:hover {
  box-shadow: var(--glass-highlight), 0 12px 36px rgb(33 33 33 / 12%), 0 1px 2px rgb(33 33 33 / 6%);
}

.user-action-card:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .user-action-card { transition: none; }
  .user-action-card:active { transform: none; }
}

[data-theme="light"] .user-action-card.danger {

  /* 危险操作：同一块磨砂玻璃，染一层红 */
  background: linear-gradient(99deg, rgba(216, 30, 6, 0.16) 1.55%, rgba(216, 30, 6, 0.04) 97.74%), var(--glass-bg);
  box-shadow: var(--glass-highlight), 0 6px 24px rgba(250, 74, 51, 0.22);
}

.user-action-card.danger {
  border: 0.1rem solid #C91900; /*#DB3832;*/
}

.user-action-card.danger.cn {
  border: 0.1rem solid var(--jus-color-global-cn-red);
}

.user-action-card.danger.jp {
  border: 0.1rem solid var(--jus-color-global-jp-red);
}

.user-action-card.danger.kr {
  border: 0.1rem solid var(--jus-color-global-kr-red);
}

.user-action-card.danger.us {
  border: 0.1rem solid var(--jus-color-global-us-red);
}

.defaultRed svg {
  color: #C92000;
}

.cn svg {
  color: var(--jus-color-global-cn-red);
}

.jp svg {
  color: var(--jus-color-global-jp-red);
}

.kr svg {
  color: var(--jus-color-global-kr-red);
}

.us svg {
  color: var(--jus-color-global-us-red);
}

[data-theme="dark"] .user-action-card.danger {
  border: 0.1rem solid #D81E06;
  background: linear-gradient(99deg, rgba(216, 30, 6, 0.22) 1.55%, rgba(216, 30, 6, 0.06) 97.74%), var(--glass-bg);
  box-shadow: var(--glass-highlight), 0 6px 24px rgba(250, 74, 51, 0.18);
}



.card-header {
  display: flex;
  height: 2.5rem;
  justify-content: space-between;
  align-items: center;
  flex-shrink: 0;
  align-self: stretch;
}

.card-title {
  font-family: 'PingFang SC', sans-serif;
  color: var(--jus-color-global-neutrals-text-primary);
  font-size: 1.25rem;
  font-style: normal;
  font-weight: 600;
  line-height: 2.5rem; /* 200% */
  letter-spacing: -0.05rem;
}

.card-icon {
  display: flex;
  width: 2.5rem;
  height: 2.5rem;
  flex-direction: column;
  justify-content: center;
  align-items: flex-end;
  aspect-ratio: 1/1;

  color: var(--jus-color-global-icon-blue);
}

.card-icon svg {
  width: 1.35rem;
  height: 1.35rem;
}

.card-icon img {
  width: 1.35rem;
  height: 1.35rem;
}

.card-content {
  display: flex;
  width: 100%;
  height: 3.875rem;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;
}

.card-content p {
  display: flex;
  flex-direction: column;
  justify-content: start;
  flex: 1 0 0;
  align-self: stretch;

  color: var(--jus-color-global-neutrals-text-primary);
  font-size: max(11px, 0.875rem);
  font-style: normal;
  font-weight: 400;
  line-height: normal;

  /* 控制文本靠左 */
  text-align: left;
}

@media (max-width: 767px) {
  .user-action-card {
    width: 100%;
    height: auto;
    min-height: 6.5rem;
    aspect-ratio: auto;
    box-sizing: border-box;
    padding-bottom: 0.875rem;
  }
}
</style>