<script setup lang="ts">
import {useI18n} from 'vue-i18n'
import {computed, inject, Ref, ref} from 'vue'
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

let timerId: ReturnType<typeof setTimeout> | null = null;
const sweep = inject<((toRegister: boolean, swap: () => void) => Promise<void>) | null>('loginSweep', null)
function setIsLogin(): void {
  if (isSwitching.value) return
  if (timerId) clearTimeout(timerId)

  cf_token.value = '';
  isSwitching.value = true;

  // 窄屏：圆形涟漪扫过（Jian 12-20，LoginPage.vue 提供）。面板色的涟漪从右上角扫向左下（切回时反向），
  // 盖满卡片的那一刻在下面一次换完内容，再由涟漪尾部露出新界面。
  if (sweep && window.matchMedia('(max-width: 767px)').matches) {
    sweep(props.isLogin, () => {
      emit('update:isLogin', !props.isLogin)
      sessionStore.isLogin = !sessionStore.isLogin
    }).finally(() => { isSwitching.value = false })
    return
  }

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