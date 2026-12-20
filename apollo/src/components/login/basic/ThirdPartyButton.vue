<script setup lang="ts">
import {ComputedRef, unref} from "vue"
import type {Component} from "vue"
import {useI18n} from 'vue-i18n'

const {locale} = useI18n()

function setThirdPartyContinueButtonClass(type: boolean): string {
  if (locale.value === 'zh') {
    return type ? 'third-party-button-userContainer-zh' : 'third-party-button-userContainer-zh-spacing'
  }
}

defineProps<{
  icon: Component,
  text: ComputedRef<string>,
  shortText?: ComputedRef<string>,
}>()

</script>

<template>
  <!-- 窄屏三个并排，只显示短名（Google / GitHub / 通行密钥）；读屏始终读完整的“使用 … 继续” -->
  <button type="button" class="third-party-button" :aria-label="unref(text)">
    <span :class="['third-party-button-content', setThirdPartyContinueButtonClass(true)]">
      <component :is="icon" class="third-party-button-content-icon" aria-hidden="true"/>
      <span :class="[ 'third-party-button-content-text', setThirdPartyContinueButtonClass(false)]">{{ text }}</span>
      <span v-if="shortText" class="third-party-button-content-short" aria-hidden="true">{{ shortText }}</span>
    </span>
  </button>
</template>

<style scoped>
@import "@/assets/css/login/container/thirdPartyButton.css";

.third-party-button {
  display: flex;
  width: 21rem;
  height: 3.125rem;
  justify-content: flex-start;
  align-items: center;
  gap: 0.3125rem;
  flex-shrink: 0;

  border-radius: 0.625rem;
  background: var(--jus-color-global-shadow-bottom-right);

  /* Default Shadow */
  box-shadow: 0 6px 8px 0 rgba(0, 0, 0, 0.3);
  cursor: pointer;

  color: var(--jus-color-global-neutrals-text-primary);
  -webkit-user-select: none; /* Safari / iOS / Chrome WebKit */
  -moz-user-select: none; /* Firefox */
  -ms-user-select: none; /* IE/Edge */
  user-select: none; /* 标准 */

  border: 1px solid transparent;
}


.third-party-button-content {
  height: calc(100% - 2px);
  display: flex;
  justify-content: flex-start;
  align-items: center;
  gap: 0.5rem;

  margin-left: 3.8rem;
}

.third-party-button-content-icon {
  width: 2.25rem;
  height: 2.25rem;
  aspect-ratio: 1/1;
  display: flex;
  align-items: flex-start;
  filter: drop-shadow(0 2px 6px rgba(0, 0, 0, 0.15)) drop-shadow(0 1px 4px var(--jus-color-icarus-secondary-300));
}

.third-party-button-content-text {
  color: var(--jus-color-global-neutrals-text-primary);

  /* Web/Button/Login */
  font-size: 1rem;
  font-style: normal;
  font-weight: 500;
  line-height: 1.5rem; /* 150% */

}

.third-party-button-content-zh-spacing {
  letter-spacing: 0.02rem;
}
.third-party-button-content-zh {
  margin-left: 5.2rem;
}

.third-party-button-content-short { display: none; }

@media (max-width: 767px) {
  /* 原型：一行三个，46 高、12 圆角、18 图标 + 14 字 */
  .third-party-button { height: 2.875rem !important; min-width: 0; padding: 0 .25rem; }
  .third-party-button-content { gap: .375rem !important; min-width: 0; }
  .third-party-button-content-icon { width: 1.125rem !important; height: 1.125rem !important; filter: none; }
  .third-party-button-content:has(.third-party-button-content-short) .third-party-button-content-text { display: none; }
  .third-party-button-content-short { display: block; font-size: .875rem; font-weight: 500; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; color: var(--jus-color-global-neutrals-text-primary); }
  .third-party-button {
    background: rgba(255, 255, 255, .55) !important;
    border: .5px solid rgba(60, 60, 67, .18) !important;
  }
  [data-theme="dark"] .third-party-button {
    background: rgba(44, 44, 46, .72) !important;
    border-color: rgba(235, 235, 245, .16) !important;
  }
  /* 次要选项：不再浮起（去掉阴影），1px 细边、12px 圆角，比主按钮轻一档 */
  .third-party-button {
    width: 100%; height: 2.75rem; justify-content: center;
    border-radius: .75rem;
    box-shadow: none;
    background: color-mix(in srgb, var(--jus-color-global-shadow-bottom-right) 70%, transparent);
    border: 1px solid color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 12%, transparent);
  }
  /* 固定的左缩进在窄屏上会把文字挤成两行：改为图标+文字整体居中、不换行 */
  .third-party-button-content { margin-left: 0; gap: .5rem; }
  .third-party-button-content-icon { width: 1.5rem; height: 1.5rem; }
  .third-party-button-content-text { font-size: .9375rem; white-space: nowrap; }
}
</style>