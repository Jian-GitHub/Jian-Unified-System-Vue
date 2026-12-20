<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {computed, Ref, ref} from 'vue'
import {ElButton} from "element-plus";
import {useSessionStore} from "@/store";
const sessionStore = useSessionStore()
import {h, ComputedRef, VNode, RendererNode, RendererElement} from "vue";
import CircleTop from "@/components/login/basic/CircleTop.vue";
import CircleBottom from "@/components/login/basic/CircleBottom.vue";

const {t, locale} = useI18n()

const title: ComputedRef<string> = computed(() => t('side.SIDE_TITLE'))
const loginSideText1: ComputedRef<string> = computed(() => t('side.login.SIDE_TEXT_1'))
const loginSideText2: ComputedRef<string> = computed(() => t('side.login.SIDE_TEXT_2'))
const registerSideText1: ComputedRef<string> = computed(() => t('side.registration.SIDE_TEXT_1'))
const registerSideText2: ComputedRef<string> = computed(() => t('side.registration.SIDE_TEXT_2'))
const loginButtonText: ComputedRef<string> = computed(() => t('side.login.TO_REGISTER'))
const registerButtonText: ComputedRef<string> = computed(() => t('side.registration.TO_LOGIN'))
const sideTextLine1: ComputedRef<string> = computed(() => sessionStore.isLogin ? loginSideText1.value : registerSideText1.value)
const sideTextLine2: ComputedRef<string> = computed(() => sessionStore.isLogin ? loginSideText2.value : registerSideText2.value)
import { cf_token } from "@/assets/logic/cloudflareTurnstile";

const props = defineProps<{
  isLogin: boolean;
}>()

const isSwitching: Ref<boolean> = ref(false);
const emit = defineEmits<{
  (e: 'update:isLogin', value: boolean): void
}>()

import { toRefs, watch } from 'vue'
const { isLogin } = toRefs(props)

let timerId = null;
function setIsLogin(): void {
  if (isSwitching.value) return
  if (timerId) clearTimeout(timerId)

  cf_token.value = '';
  isSwitching.value = true;
  emit('update:isLogin', !props.isLogin)

  timerId = setTimeout(() => {
    isSwitching.value = false;
  }, 1200);

  setTimeout(() => {
    sessionStore.isLogin = !sessionStore.isLogin
  }, 400);
}

const sideToButton: ComputedRef<VNode<RendererNode, RendererElement, { [p: string]: any }>> = computed(() => {
  return h(
      ElButton,
      {
        style: {
          backgroundColor: '#E3F2FD', //'var(--jus-color-doraemon-primary-200)'
        },
        color: '#E3F2FD',
        onClick: setIsLogin,
      },
      () => sessionStore.isLogin ? loginButtonText.value : registerButtonText.value
  );
});

// 窄屏（<768）：品牌面板收成卡片顶部的标题 + iOS 分段控件“登录 | 注册”（参考 Apple 账户登录页与 HIG 分段控件），
// 点哪段立即切到哪张表单：不再有面板滑动或涟漪，只有滑块滑过去、表单里不同的部分交叉淡入淡出（Container.vue）。
function selectMode(login: boolean, e?: KeyboardEvent): void {
  // 方向键切换时焦点跟着选中段走（单选组的键盘约定）
  if (e) ((e.currentTarget as HTMLElement).parentElement?.querySelectorAll('button')[login ? 0 : 1] as HTMLElement | undefined)?.focus()
  if (login === props.isLogin) return
  cf_token.value = ''
  emit('update:isLogin', login)
  sessionStore.isLogin = login
}
const loginSegment: ComputedRef<string> = computed(() => t('container.login.LOGIN_BUTTON'))
const registerSegment: ComputedRef<string> = computed(() => t('container.registration.REGISTER_BUTTON'))

function sideCircleClass(position: 'top' | 'bottom'): string {
  if (position === 'top') {
    return isLogin.value ? 'jus-apollo-side-circle--top-right' : 'jus-apollo-side-circle--top-left'
  } else {
    return isLogin.value ? 'jus-apollo-side-circle--bottom-left' : 'jus-apollo-side-circle--bottom-right'
  }
}

function sideToButtonClass() {
  if (locale.value === 'zh') {
    return 'sideToButton-zh-spacing'
  }
}
</script>

<template>
  <div class="jus-apollo-side">
    <div class="jus-apollo-side-background">
      <CircleTop :class="sideCircleClass('top')"/>
      <CircleBottom :class="sideCircleClass('bottom')"/>
    </div>
    <div class="jus-apollo-side-content">
      <div class="jus-apollo-side-title">{{ title }}</div>
      <div class="jus-apollo-side-segments" role="radiogroup" :aria-label="title">
        <span class="jus-apollo-side-segments-thumb" aria-hidden="true" :style="{ transform: `translateX(${isLogin ? 0 : 100}%)` }"/>
        <button type="button" role="radio" :aria-checked="isLogin" :tabindex="isLogin ? 0 : -1"
                :class="['jus-apollo-side-segment', {active: isLogin}]" @click="selectMode(true)"
                @keydown.right.prevent="selectMode(false, $event)" @keydown.left.prevent="selectMode(true, $event)">{{ loginSegment }}</button>
        <button type="button" role="radio" :aria-checked="!isLogin" :tabindex="isLogin ? -1 : 0"
                :class="['jus-apollo-side-segment', {active: !isLogin}]" @click="selectMode(false)"
                @keydown.right.prevent="selectMode(false, $event)" @keydown.left.prevent="selectMode(true, $event)">{{ registerSegment }}</button>
      </div>
      <div class="jus-apollo-side-text">
        {{ sideTextLine1 }}
        <br/>
        {{ sideTextLine2 }}
      </div>
      <component :is="sideToButton" :class="['sideToButton', sideToButtonClass()]"/>
    </div>
  </div>
</template>

<style scoped>
@import "@/assets/css/login/side/index.css";
</style>