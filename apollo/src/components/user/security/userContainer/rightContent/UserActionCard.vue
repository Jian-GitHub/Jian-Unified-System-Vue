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
  width: calc((43.75rem - 1.25rem) / 2);
  height: 8.125rem;
  box-sizing: border-box;
  /* 文字网格：减去 1px 边框，让卡片文字/图标正好落在页标题与页头的文字线上 */
  padding: 0.625rem calc(1.25rem - 1px);
  flex-direction: column;
  align-items: flex-start;
  flex-shrink: 0;

  border-radius: 0.75rem;

  /* 设计稿的 99° 斜向渐变（左上偏透、右下实）就是卡片的光影，保留它；
     底下垫磨砂玻璃（main.css 的 --glass-*），透出背后的光斑，按压时轻微下沉 */
  background: var(--card-sheen), var(--glass-bg);
  -webkit-backdrop-filter: blur(var(--glass-blur)) saturate(1.6);
  backdrop-filter: blur(var(--glass-blur)) saturate(1.6);
  border: 1px solid var(--glass-border);
  /* 白卡片落在浅色背景上时白色描边看不见：外加一圈很淡的深色细线，四边都清楚 */
  box-shadow: var(--glass-highlight), 0 0 0 .5px rgb(17 24 39 / 9%), var(--glass-shadow);
  transition: transform .2s cubic-bezier(.2, .75, .25, 1), box-shadow .2s ease, background-color .2s ease;
}

.user-action-card:hover {
  box-shadow: var(--glass-highlight), 0 0 0 .5px rgb(17 24 39 / 9%), 0 12px 36px rgb(33 33 33 / 12%), 0 1px 2px rgb(33 33 33 / 6%);
}

.user-action-card:active {
  transform: scale(0.985);
}

@media (prefers-reduced-motion: reduce) {
  .user-action-card { transition: none; }
  .user-action-card:active { transform: none; }
}

/* 亮色：设计稿原值 rgba(255,255,255,.45) → #F5F5F5；暗色：同方向的一道微光 */
.user-action-card { --card-sheen: linear-gradient(99deg, rgba(255, 255, 255, 0.45) 1.55%, rgba(245, 245, 245, 0.82) 97.74%); }
[data-theme="dark"] .user-action-card { --card-sheen: linear-gradient(99deg, rgba(255, 255, 255, 0.11) 1.55%, rgba(255, 255, 255, 0.02) 97.74%); }

[data-theme="light"] .user-action-card.danger {

  /* 危险操作：同一道斜向光影，再染一层红 */
  background: linear-gradient(99deg, rgba(216, 30, 6, 0.16) 1.55%, rgba(216, 30, 6, 0.04) 97.74%), var(--card-sheen), var(--glass-bg);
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
  background: linear-gradient(99deg, rgba(216, 30, 6, 0.22) 1.55%, rgba(216, 30, 6, 0.06) 97.74%), var(--card-sheen), var(--glass-bg);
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
  width: 1.25rem; /* Figma: 20x20 */
  height: 1.25rem;
}

.card-icon img {
  width: 1.25rem; /* Figma: 20x20 */
  height: 1.25rem;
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

/* 窄屏（<980）：卡片仍是设计稿的卡片（130 高、标题 20 半粗、内容 14、右上角 20 图标、同样的内边距与光影），
   不改成列表行；只有宽度跟着网格列走（RightContent.vue：每列至少 15rem，放得下就两列） */
@media (max-width: 979px) {
  .user-action-card { width: auto; min-width: 0; }
}
/* 手机（<768）：两列方块卡片（iOS“设置/健康”的卡片做法）。图标在左上，下方 15 粗体标题，
   再下方 13 灰色摘要；每行单行截断，不换行撑高。整块可点，远大于 44pt。保留 99° 光影与玻璃。 */
@media (max-width: 767px) {
  /* 手机两列卡片：横向长方形（约 2:1，Jian），结构和宽屏卡片一致——标题在左、图标在右，下面是摘要 */
  .user-action-card {
    height: auto;
    min-height: 5.25rem;
    padding: .875rem calc(.875rem - 1px);
    border-radius: 1rem;
    gap: .25rem;
    justify-content: space-between; /* 同一行等高时摘要贴底 */
  }
  .card-header {
    height: auto;
    align-items: flex-start;
    gap: .5rem;
    min-width: 0;
  }
  .card-icon { flex: none; width: 1.25rem; height: 1.25rem; }
}
@media (max-width: 359px) {
  .user-action-card { min-height: 4rem; }
}
@media (max-width: 767px) {
  .card-icon svg, .card-icon img { width: 1.25rem; height: 1.25rem; }
  /* 标题不截断（日文等长标题最多两行），摘要才单行截断 */
  .card-title {
    flex: 1;
    min-width: 0;
    font-size: .9375rem; line-height: 1.25rem; letter-spacing: 0;
    white-space: normal; overflow-wrap: anywhere;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }
  .card-content { height: auto; min-width: 0; align-items: stretch; }
  .card-content p {
    display: block;
    flex: none; /* 桌面的 flex:1 0 0 遇到 overflow:hidden 会把行高压成 0 */
    font-size: .8125rem; line-height: 1.125rem;
    color: var(--jus-color-global-neutrals-text-secondary);
    overflow: hidden; white-space: nowrap; text-overflow: ellipsis;
  }
  .card-content p:empty { display: none; }
}

</style>