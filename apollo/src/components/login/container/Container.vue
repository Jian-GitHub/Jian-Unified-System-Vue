<script setup lang="ts">
import {ref, computed, ComputedRef, VNode, RendererNode, RendererElement, h} from 'vue'
import AccountEditorDialog from '@/components/user/basic/dialog/editor/AccountEditorDialog.vue'
const recoveryVisible = ref(false)
import CustomInputLong from '../basic/InputLong.vue'
import passkeys from "@/assets/logo/passkeys_20x20.svg"
import google from "@/assets/logo/google_20x20.svg"
import gitHub from "@/assets/logo/github_20x20.svg"
import Divider from "../basic/Divider.vue";
import {ElButton} from "element-plus";
import ThirdPartyButton from "@/components/login/basic/ThirdPartyButton.vue";
import {cf_token, resetTurnstile} from '@/assets/logic/cloudflareTurnstile';
import axios from 'axios'
import CloudflareTurnstile from "@/components/CloudflareTurnstile.vue";
import {
  LoginFormData,
  PasskeysRegisterFinish,
  PasskeysRegisterStart,
  Register,
  RegisterFormData, PasskeysLoginStart, PasskeysLoginFinish, ThirdPartyContinue
} from "@/api/AccountActions";
import {
  parseCreationOptions,
  parseRequestOptions,
  serializeAuthenticationCredential,
  serializeRegistrationCredential,
} from '@/utils/webauthn'
import {apiErrorKey} from '@/api/errors'

// 登录/注册的失败提示：401 既可能是人机验证未通过，也可能是邮箱或密码不对，两者要分开说。
// 无论哪种，Turnstile 令牌都已被服务器用掉，必须换一个新的才能再试。
function authErrorKey(error: unknown): string {
  resetTurnstile()
  if (axios.isAxiosError(error) && error.response?.status === 401) {
    return error.response.data?.message === 'challenge rejected' ? 'challenge_failed' : 'login_failed'
  }
  return apiErrorKey(error)
}
import {ThirdPartyProvider, ThirdPartyProviderLabel} from "@/types/thirdParty/ThirdParty";
import {Login} from "@/api/AccountActions"
import {useRouter} from 'vue-router';

const router = useRouter();
import {useI18n} from 'vue-i18n'

const {t, locale} = useI18n()

function sideToButtonClass(id: number) {
  const classNames: string[] = ['jus-apollo-container-title-spacing', 'jus-apollo-container-text-spacing', 'container-action-button-zh-spacing']
  if (locale.value === 'zh') {
    return classNames[id];
  } else {
    return '';
  }
}

const forgetPassword: ComputedRef<string> = computed(() => t('container.login.FORGET_PASSWORD'))
const passkeysText: ComputedRef<string> = computed(() => t('container.THIRD_PARTY.PASSKEYS'))
const googleText: ComputedRef<string> = computed(() => t('container.THIRD_PARTY.GOOGLE'))
const githubText: ComputedRef<string> = computed(() => t('container.THIRD_PARTY.GITHUB'))


const passkeysProvider: ThirdPartyProvider = {label: 'passkeys', icon: passkeys, text: passkeysText}
const googleProvider: ThirdPartyProvider = {label: 'google', icon: google, text: googleText}
const githubProvider: ThirdPartyProvider = {label: 'github', icon: gitHub, text: githubText}
const thirdPartyProviders: ThirdPartyProvider[] = [passkeysProvider, googleProvider, githubProvider]

import {useSessionStore, useLocalStore} from "@/store";

const sessionStore = useSessionStore();
const localStore = useLocalStore();
const authFeedback = ref('')

function normalizeLanguage(value?: string): string {
  const language = (value || 'en').split('-')[0].toLowerCase()
  return ['zh', 'en', 'ja', 'ko'].includes(language) ? language : 'en'
}

const containerTitle: ComputedRef<string> = computed(() => sessionStore.isLogin ? t('container.login.CONTAINER_TITLE') : t('container.registration.CONTAINER_TITLE'))
const containerText: ComputedRef<string> = computed(() => sessionStore.isLogin ? t('container.login.CONTAINER_TEXT') : t('container.registration.CONTAINER_TEXT'))
const dividerText: ComputedRef<string> = computed(() => t('container.THIRD_PARTY.THIRD_PARTY_CONTINUE'))
const containerActionButtonText: ComputedRef<string> = computed(() => sessionStore.isLogin ? t('container.login.LOGIN_BUTTON') : t('container.registration.REGISTER_BUTTON'))
const containerActionButton: ComputedRef<VNode<RendererNode, RendererElement, { [p: string]: any }>> = computed(() => {
  return h(
      ElButton,
      {
        style: {
          backgroundColor: 'var(--jus-color-login-container-action-button-background)',
          letterSpacing: locale.value === 'zh' ? '0.1875rem' : 'normal',
          color: 'var(--jus-color-global-neutrals-pure-black)'
        },
        disabled: isButtonDisabled.value,
        // 提交交给外层 <form>：回车即可提交，钥匙串与密码管理器也能识别这是登录/注册表单。
        nativeType: 'submit',
      },
      () => containerActionButtonText.value
  );
});

const isButtonDisabled = computed(() => {
  if (sessionStore.isLogin) {
    return !loginData.value.email || !loginData.value.password || !cf_token.value;
  } else {
    return !registerData.value.email ||
        !registerData.value.password ||
        !registerData.value.confirmPassword ||
        registerData.value.password != registerData.value.confirmPassword ||
        !cf_token.value;
  }
})

async function passkeysLogin() {
  authFeedback.value = ''
  emit('update:isWaitingForServer', true)
  try {
    const {data: startData} = await PasskeysLoginStart()
    const assertion = await navigator.credentials.get({
      publicKey: parseRequestOptions(startData.data.options_json),
    }) as PublicKeyCredential | null
    if (!assertion) {
      authFeedback.value = 'passkey_cancelled'
      return
    }
    const {data: finishData} = await PasskeysLoginFinish(
        startData.data.session_id,
        serializeAuthenticationCredential(assertion),
    )
    localStore.token = finishData.data.token;
    await router.push({name: 'User'});
  } catch (err) {
    authFeedback.value = err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'passkey_cancelled'
        : apiErrorKey(err)
  } finally {
    emit('update:isWaitingForServer', false)
  }
}

async function passkeysRegister() {
  authFeedback.value = ''
  emit('update:isWaitingForServer', true)
  try {
    const {data: startData} = await PasskeysRegisterStart()
    const credential = await navigator.credentials.create({
      publicKey: parseCreationOptions(startData.data.options_json),
    }) as PublicKeyCredential | null
    if (!credential) {
      authFeedback.value = 'passkey_cancelled'
      return
    }
    const {data: finishData} = await PasskeysRegisterFinish(
        startData.data.session_id,
        normalizeLanguage(sessionStore.language || locale.value),
        serializeRegistrationCredential(credential),
    )
    localStore.token = finishData.data.token;
    await router.push({name: 'User'});
  } catch (err) {
    authFeedback.value = err instanceof DOMException && err.name === 'NotAllowedError'
        ? 'passkey_cancelled'
        : apiErrorKey(err)
  } finally {
    emit('update:isWaitingForServer', false)
  }
}

async function handleThirdPartyContinue(label: ThirdPartyProviderLabel): Promise<void> {
  switch (label) {
    case passkeysProvider.label: // Passkeys
      if (sessionStore.isLogin) await passkeysLogin();
      else await passkeysRegister();
      break;
    case googleProvider.label: // google
    case githubProvider.label:  // github
      authFeedback.value = ''
      emit('update:isWaitingForServer', true)
      try {
        const resp = await ThirdPartyContinue(label);
        if (resp.status === 200 && resp.data.code === 200) {
          window.location.href = resp.data.data.url;
        }
      } catch (e) {
        authFeedback.value = apiErrorKey(e)
      } finally {
        emit('update:isWaitingForServer', false)
      }
      break;
    default:
      return;
  }
}

function setTheme(theme: 'light' | 'dark'): void {
  document.documentElement.setAttribute('data-theme', theme)
  localStorage.setItem('theme', theme)
}

// 切换语言
const switchLanguage = (lang: string): void => {
  locale.value = lang
}

// 表单数据
const registerData = ref({
  email: '',
  password: '',
  confirmPassword: ''
})
// 配置每个字段的类型和 placeholder
const registerFields = {
  email: {type: 'email', placeholder: 'Email', autocomplete: 'username'},
  password: {type: 'password', placeholder: 'Password', autocomplete: 'new-password'},
  confirmPassword: {type: 'password', placeholder: 'ConfirmPassword', autocomplete: 'new-password'}
}

const loginData = ref({
  email: '',
  password: '',
})
const loginFields = {
  email: {type: 'email', placeholder: 'Email', autocomplete: 'username'},
  password: {type: 'password', placeholder: 'Password', autocomplete: 'current-password'},
}

// 表单验证
const isFormValid = computed(() => {
  return registerData.value.email &&
      registerData.value.password &&
      registerData.value.confirmPassword &&
      registerData.value.password === registerData.value.confirmPassword
})

import {RegisterResponseData} from "@/api/AccountActions";

const handleRegister = async () => {
  if (!isFormValid.value || !cf_token.value) return

  authFeedback.value = ''
  emit('update:isWaitingForServer', true);

  let language: string;
  if (sessionStore.language) {
    language = normalizeLanguage(sessionStore.language);
  } else {
    language = normalizeLanguage(navigator.language || (navigator as any).userLanguage || 'en');
  }
  const data: RegisterFormData = {
    email: registerData.value.email,
    password: registerData.value.password,
    confirmedPassword: registerData.value.confirmPassword,
    language: language,
    cloudflareToken: cf_token.value,
  }
  try {
    const response: AxiosResponse<RegisterResponseData> = await Register(data)
    if (response.status != 200 || response.data.code != 200) {
      emit('update:isWaitingForServer', false);
      authFeedback.value = 'service_unavailable'
      return;
    }

    localStore.token = response.data.data.token;
    await router.push({name: 'User'});
  } catch (error) {
    authFeedback.value = authErrorKey(error)
  }
  emit('update:isWaitingForServer', false);
}

// Turnstile 只在用户开始填写密码表单时才加载。它的 iframe 会往控制台打大量自己的日志，
// 用通行密钥或 Google/GitHub 登录的人因此完全不加载它。
const showLoginTurnstile = ref(false)
const showRegisterTurnstile = ref(false)
function startTurnstile(forLogin: boolean): void {
  if (forLogin) showLoginTurnstile.value = true
  else showRegisterTurnstile.value = true
}
watch(
    () => sessionStore.isLogin,
    (isLogin) => {
      // 切换表单时卸载另一边的小组件，各自在下次互动时再加载
      if (isLogin) showRegisterTurnstile.value = false
      else showLoginTurnstile.value = false
    },
    {immediate: true}
)

import {watch} from 'vue'
import {AxiosResponse} from "axios";

const handleLogin = async () => {
  if (!loginData.value.email || !loginData.value.password || !cf_token.value) {
    return
  }
  authFeedback.value = ''
  emit('update:isWaitingForServer', true);
  const data: LoginFormData = {
    email: loginData.value.email,
    password: loginData.value.password,
    cloudflareToken: cf_token.value,
  }
  try {
    const response = await Login(data)
    if (response.status === 200) {
      if (response.data && response.data.code === 200) {
        // save token
        localStore.token = response.data.data.token;
        // set language
        if (response.data.data.language) {
          let lang = response.data.data.language.split('-')[0]
          sessionStore.user.info.language = lang;
          sessionStore.language = lang;
          switchLanguage(lang)
          sessionStore.setActionCardStatus(0, sessionStore.actionsIds.infoActions[3], false);
        }
        // short info
        sessionStore.user.id = response.data.data.id;
        sessionStore.user.info.name.givenName = response.data.data.name.givenName;
        sessionStore.user.info.name.middleName = response.data.data.name.middleName;
        sessionStore.user.info.name.familyName = response.data.data.name.familyName;
        sessionStore.setActionCardStatus(0, sessionStore.actionsIds.infoActions[0], false);
        sessionStore.user.avatar = response.data.data.avatar;

        // info
        sessionStore.user.info.birthday.year = response.data.data.birthday.year
        sessionStore.user.info.birthday.month = response.data.data.birthday.month
        sessionStore.user.info.birthday.day = response.data.data.birthday.day
        sessionStore.setActionCardStatus(0, sessionStore.actionsIds.infoActions[1], false);

        sessionStore.user.info.locale = response.data.data.locale;
        sessionStore.setActionCardStatus(0, sessionStore.actionsIds.infoActions[2], false);

        await router.push({name: 'User'});
      }
    }
  } catch (error) {
    authFeedback.value = authErrorKey(error)
  }

  emit('update:isWaitingForServer', false);
}

defineProps<{
  isWaitingForServer: boolean;
}>()

const emit = defineEmits<{
  (e: 'update:isWaitingForServer', value: boolean): void
}>()
</script>

<template>
  <div class="jus-apollo-container">
    <AccountEditorDialog v-if="recoveryVisible" v-model="recoveryVisible" :action-id="207" />
    <!-- Register -->
    <form class="jus-apollo-container-top-section" v-show="!sessionStore.isLogin" novalidate
          @submit.prevent="handleRegister"
          @focusin="startTurnstile(false)" @pointerdown="startTurnstile(false)">
      <!-- 标题 -->
      <h1 :class="['jus-apollo-container-title', sideToButtonClass(0)]">{{ containerTitle }}</h1>
      <div :class="['jus-apollo-container-text', sideToButtonClass(1)]">{{ containerText }}</div>
      <CustomInputLong
          v-for="(field, key) in registerFields"
          :key="key"
          class="jus-apollo-container-input"
          v-model="registerData[key]"
          :placeholder="t(`container.FIELDS.${key}`)"
          :type="field.type"
          :name="key"
          :autocomplete="field.autocomplete"
      />
      <CloudflareTurnstile :show="showRegisterTurnstile" action="register"/>
      <p v-if="authFeedback" class="auth-feedback" role="status">{{ t(`account_ui.${authFeedback}`) }}</p>
      <div class="jus-apollo-container-action-section register">
        <component :is="containerActionButton" :class="['container-action-button', sideToButtonClass(2)]"/>
      </div>
    </form>

    <!-- Login   -->
    <form class="jus-apollo-container-top-section" v-show="sessionStore.isLogin" novalidate
          @submit.prevent="handleLogin"
          @focusin="startTurnstile(true)" @pointerdown="startTurnstile(true)">
      <!-- 标题 -->
      <h1 :class="['jus-apollo-container-title', sideToButtonClass(0)]">{{ containerTitle }}</h1>
      <div :class="['jus-apollo-container-text', sideToButtonClass(1)]">{{ containerText }}</div>
      <CustomInputLong
          v-for="(field, key) in loginFields"
          :key="key"
          class="jus-apollo-container-input"
          v-model="loginData[key]"
          :placeholder="t(`container.FIELDS.${key}`)"
          :type="field.type"
          :name="key"
          :autocomplete="field.autocomplete"
      />
      <CloudflareTurnstile :show="showLoginTurnstile" action="login"/>
      <p v-if="authFeedback" class="auth-feedback" role="status">{{ t(`account_ui.${authFeedback}`) }}</p>
      <div class="jus-apollo-container-action-section">
        <button type="button" class="jus-apollo-container-action-section-text recovery-link" @click="recoveryVisible = true">{{ forgetPassword }}</button>
        <component :is="containerActionButton" :class="['container-action-button', sideToButtonClass(2)]"/>
      </div>
    </form>


    <!-- 底部第三方登录区域 -->
    <div class="jus-apollo-container-bottom-section">
      <Divider class="jus-apollo-container-bottom-section-divider" :text="dividerText"/>
      <div class="jus-apollo-container-bottom-section-third-party-buttons">
        <ThirdPartyButton
            v-for="provider in thirdPartyProviders"
            :key="provider.label"
            :icon="provider.icon"
            :text="provider.text"
            @click="handleThirdPartyContinue(provider.label)"/>
      </div>
    </div>
  </div>
</template>

<style scoped>
@import "@/assets/css/login/container/index.css";

.cloudflare-turnstile-container {
  width: 21.875rem;
  height: 3.5rem;
  align-items: center;
  justify-content: center;
  padding-top: 0.2rem;
  display: flex;
  overflow: hidden;

  flex-shrink: 0;

  border-radius: 0.5rem;
  background: var(--jus-color-doraemon-surface);

  /* Input/Inner Default */
  /*box-shadow: -2px -2px 4px 0 var(--jus-color-global-shadow-bottom-right) inset, 2px 2px 4px 0 var(--jus-color-global-shadow-top-left) inset;

   */
  box-shadow: 0 1px inset var(--jus-color-icarus-surface);
}

.jus-apollo-container {
  display: flex;
  width: 37.5rem;
  height: 43.75rem;
  padding: 2.8125rem 2.9375rem;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  gap: 1.875rem;
  flex-shrink: 0;
  font-family: "PingFang SC", system-ui, -apple-system, Segoe UI, Roboto, sans-serif;
  background-color: transparent;
  /*
    background: linear-gradient(148deg, var(--jus-color-icarus-primary-200, #F9E8E7) 31.82%, var(--jus-color-icarus-primary-300, #F4BEBD) 106.82%);
   */
  transition: all 5s ease-in-out 0s;
  /*
  background: linear-gradient(91deg, rgba(255, 255, 255, 0.30) 0%, rgba(191, 184, 184, 0.09) 100%);
  */
}

.jus-apollo-container-top-section {
  display: flex;
  height: 22.5rem;
  flex-direction: column;
  align-items: center;
  gap: 1.125rem;
  flex-shrink: 0;
  align-self: stretch;
}

.jus-apollo-container-title {
  display: flex;
  justify-content: center;
  align-items: center;
  text-align: center;
  color: var(--jus-color-global-neutrals-text-primary);
  text-overflow: ellipsis;
  font-size: 2rem;
  font-style: normal;
  font-weight: 600;
  line-height: 2.25rem;
  white-space: nowrap;
}

.jus-apollo-container-title-spacing {
  letter-spacing: 0.6rem;
}

.jus-apollo-container-text-spacing {
  letter-spacing: -0.07rem;
}

.jus-apollo-container-action-section-text {
  display: flex;
  height: 1.5rem;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;

  color: var(--jus-color-global-neutrals-text-primary);
  text-align: center;
  font-size: max(11px, 0.875rem);
  font-style: normal;
  font-weight: 400;
  line-height: 1.5rem; /* 171.429% */
  text-decoration-line: underline;
  text-decoration-style: solid;
  text-decoration-skip-ink: auto;
  text-decoration-thickness: auto;
  text-underline-offset: auto;
  text-underline-position: from-font;

  cursor: pointer;
}

.jus-apollo-container-action-section.register {
  margin-top: -0.5rem;
}

.jus-apollo-container-action-section {
  display: flex;
  flex-direction: column;
  justify-content: flex-end;
  align-items: center;
  gap: 0.625rem;
}

.jus-apollo-container-text {
  display: flex;
  height: 1.5rem;
  justify-content: center;
  align-items: center;

  color: var(--jus-color-global-neutrals-text-primary);
  font-size: 1rem;
  font-style: normal;
  font-weight: 400;
  line-height: 1.5rem; /* 150% */
}

.jus-apollo-container-input {
  display: flex;
  width: 21.875rem;
  height: 2.5rem;
  align-items: center;
  gap: 0.625rem;
  flex-shrink: 0;
}

.jus-apollo-container-bottom-section {
  height: 13.75rem;
  flex-shrink: 0;
  align-self: stretch;

  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.6rem;
}

.jus-apollo-container-bottom-section-divider {
  width: 31.625rem;
  height: 1.5rem;
  flex-shrink: 0;
}

.jus-apollo-container-bottom-section-third-party-buttons {
  width: 21rem;
  height: 11.3125rem;
  flex-shrink: 0;
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.cloudflare-checker-container {
  width: 100%;
  height: 40px;
}
.recovery-link { background: none; border: 0; padding: 0; font-family: inherit; }
.recovery-link:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 4px; border-radius: 2px; }
/* 登录卡片是粉色底，通用的错误红在上面只有约 3.7:1；这里用更深的红，深色模式用浅红，均 ≥4.5:1 */
.auth-feedback { width: 21.875rem; margin: -0.4rem 0; color: #A61B1B; font-weight: 500; font-size: max(11px, 0.8125rem); line-height: 1.25rem; text-align: center; }
[data-theme="dark"] .auth-feedback { color: #FF8A80; }

@media (max-width: 767px) {
  .jus-apollo-container {
    width: 100%;
    height: auto;
    padding: 1.75rem 1.25rem 1.5rem;
    gap: 1.25rem;
  }
  .jus-apollo-container-title { font-size: 1.625rem; line-height: 2rem; }
  .jus-apollo-container-title-spacing { letter-spacing: .25rem; }
  .jus-apollo-container-text { text-align: center; }
  .jus-apollo-container-top-section { height: auto; width: 100%; }
  .jus-apollo-container-input,
  .cloudflare-turnstile-container,
  .auth-feedback { width: 100%; max-width: 21.875rem; }
  .jus-apollo-container-input { height: 2.75rem; }
  .jus-apollo-container-input :deep(.el-input__wrapper) { width: 100%; height: 2.75rem; box-sizing: border-box; }
  /* iOS 在输入框字号 <16px 时会在聚焦时自动放大页面 */
  .jus-apollo-container-input :deep(.el-input__inner) { font-size: 16px; }
  .jus-apollo-container-bottom-section { height: auto; width: 100%; }
  .jus-apollo-container-bottom-section-divider { width: 100%; }
  .jus-apollo-container-bottom-section-third-party-buttons { width: 100%; max-width: 21rem; height: auto; }
}
</style>
