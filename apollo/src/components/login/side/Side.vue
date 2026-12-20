<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {computed, Ref, ref} from 'vue'
import {ElButton} from "element-plus";
import {useSessionStore} from "@/store";
const sessionStore = useSessionStore()
import {h, ComputedRef, VNode, RendererNode, RendererElement} from "vue";
import CircleTop from "@/components/login/basic/CircleTop.vue";
import CircleBottom from "@/components/login/basic/CircleBottom.vue";
import ApolloLogoNormal from "@/components/user/basic/ApolloLogoNormal.vue";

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

// 窄屏（<768，Jian 12-20 选定的浅色原型）：顶部品牌行 + 大标题与副标题，标题随登录/注册交叉淡入、轻微模糊并朝分段方向平移。
// 分段控件与表单在底部的玻璃卡片里（Container.vue）。
const heroLoginTitle: ComputedRef<string> = computed(() => t('side.hero.login.TITLE'))
const heroLoginLede: ComputedRef<string> = computed(() => t('side.hero.login.LEDE'))
const heroRegisterTitle: ComputedRef<string> = computed(() => t('side.hero.registration.TITLE'))
const heroRegisterLede: ComputedRef<string> = computed(() => t('side.hero.registration.LEDE'))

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
    <div class="jus-apollo-side-brand"><ApolloLogoNormal class="jus-apollo-side-brand-logo"/><span>{{ title }}</span></div>
    <div class="jus-apollo-side-hero">
      <div :class="['jus-apollo-side-hero-item', 'from-left', {active: sessionStore.isLogin}]" :aria-hidden="!sessionStore.isLogin">
        <p class="jus-apollo-side-hero-title">{{ heroLoginTitle }}</p>
        <p class="jus-apollo-side-hero-lede">{{ heroLoginLede }}</p>
      </div>
      <div :class="['jus-apollo-side-hero-item', 'from-right', {active: !sessionStore.isLogin}]" :aria-hidden="sessionStore.isLogin">
        <p class="jus-apollo-side-hero-title">{{ heroRegisterTitle }}</p>
        <p class="jus-apollo-side-hero-lede">{{ heroRegisterLede }}</p>
      </div>
    </div>
    <div class="jus-apollo-side-content">
      <div class="jus-apollo-side-title">{{ title }}</div>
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