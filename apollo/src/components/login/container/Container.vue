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

// 登录与注册共用一份输入（同一张表单，切换时邮箱和密码不丢）
const loginData = registerData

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
    <!-- 登录与注册是同一张表单（独立评审：两者八成相同，共有的邮箱、密码、人机验证、主按钮原地不动）。
         只有不同的行在变：注册时“确认密码”展开、“忘记密码”收起，按钮文字随之更换；行高用 grid 0fr↔1fr 过渡。 -->
    <form class="jus-apollo-container-top-section" novalidate
          @submit.prevent="sessionStore.isLogin ? handleLogin() : handleRegister()"
          @focusin="startTurnstile(sessionStore.isLogin)" @pointerdown="startTurnstile(sessionStore.isLogin)">
      <!-- 标题 -->
      <h1 :class="['jus-apollo-container-title', sideToButtonClass(0)]">{{ containerTitle }}</h1>
      <div :class="['jus-apollo-container-text', sideToButtonClass(1)]">{{ containerText }}</div>
      <CustomInputLong
          class="jus-apollo-container-input"
          v-model="registerData.email"
          :placeholder="t('container.FIELDS.email')"
          type="email" name="email" autocomplete="username"
      />
      <CustomInputLong
          class="jus-apollo-container-input"
          v-model="registerData.password"
          :placeholder="t('container.FIELDS.password')"
          type="password" name="password"
          :autocomplete="sessionStore.isLogin ? 'current-password' : 'new-password'"
      />
      <div :class="['jus-apollo-container-row', {open: !sessionStore.isLogin}]" :inert="sessionStore.isLogin">
        <div class="jus-apollo-container-row-inner">
          <CustomInputLong
              class="jus-apollo-container-input"
              v-model="registerData.confirmPassword"
              :placeholder="t('container.FIELDS.confirmPassword')"
              type="password" name="confirmPassword" autocomplete="new-password"
          />
        </div>
      </div>
      <div :class="['jus-apollo-container-row', 'recovery-row', {open: sessionStore.isLogin}]" :inert="!sessionStore.isLogin">
        <div class="jus-apollo-container-row-inner">
          <button type="button" class="jus-apollo-container-action-section-text recovery-link" @click="recoveryVisible = true">{{ forgetPassword }}</button>
        </div>
      </div>
      <!-- 人机验证的 action 必须与接口一致（login / register），切换时换一个新的小组件 -->
      <CloudflareTurnstile :key="sessionStore.isLogin ? 'login' : 'register'"
                           :show="sessionStore.isLogin ? showLoginTurnstile : showRegisterTurnstile"
                           :action="sessionStore.isLogin ? 'login' : 'register'"/>
      <p v-if="authFeedback" class="auth-feedback" role="status">{{ t(`account_ui.${authFeedback}`) }}</p>
      <div class="jus-apollo-container-action-section">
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
  /*
  background: linear-gradient(91deg, rgba(255, 255, 255, 0.30) 0%, rgba(191, 184, 184, 0.09) 100%);
  */
}

/* 只在登录或注册出现的行：高度从 0fr 过渡到 1fr，内容稍后淡入并下落 6px；收起时先淡出再收高（独立评审的时序） */
.jus-apollo-container-row {
  display: grid;
  grid-template-rows: 0fr;
  align-self: stretch;
  margin-top: calc(-1 * var(--form-gap, 1.125rem)); /* 收起时抵掉父级 gap，不留空隙 */
  transition: grid-template-rows .28s cubic-bezier(.2, .8, .2, 1), margin-top .28s cubic-bezier(.2, .8, .2, 1); /* 与展开同步同时长：总高度单调变化，不会先胀后缩 */
}
.jus-apollo-container-row.open {
  grid-template-rows: 1fr;
  margin-top: 0;
  transition: grid-template-rows .28s cubic-bezier(.2, .8, .2, 1), margin-top .28s cubic-bezier(.2, .8, .2, 1);
}
.jus-apollo-container-row-inner {
  min-height: 0;
  overflow: hidden;
  display: flex;
  justify-content: center;
  /* 输入框的聚焦光圈在行内不被裁掉 */
  padding: 3px;
  margin: -3px;
  opacity: 0;
  transform: translateY(-6px);
  transition: opacity .12s ease, transform .12s ease;
}
.jus-apollo-container-row.open > .jus-apollo-container-row-inner {
  opacity: 1;
  transform: none;
  transition: opacity .2s ease .08s, transform .2s cubic-bezier(.2, .8, .2, 1) .08s;
}
@media (prefers-reduced-motion: reduce) {
  .jus-apollo-container-row, .jus-apollo-container-row-inner { transition: none !important; }
}

.jus-apollo-container-top-section {
  display: flex;
  /* 注册比登录多一行确认密码：至少原设计的高度，放不下时自然长高，不压到下面的“或” */
  min-height: 22.5rem;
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
    padding: 1.5rem 1.25rem;
    gap: 1.5rem;
  }
  /* 分段控件已经说明是“登录”还是“注册”，表单标题只留给读屏；副标题与分段控件重复，去掉（HIG / 独立评审） */
  .jus-apollo-container-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
  .jus-apollo-container-text { display: none; }
  /* 组内 12px、组间 24px */
  .jus-apollo-container-top-section { --form-gap: .75rem; gap: var(--form-gap); height: auto; min-height: 0; width: 100%; }
  .jus-apollo-container-input,
  .cloudflare-turnstile-container,
  .auth-feedback { width: 100%; max-width: 21.875rem; }
  .jus-apollo-container-input { height: 2.75rem; }
  .jus-apollo-container-input :deep(.el-input__wrapper) { width: 100%; height: 2.75rem; box-sizing: border-box; }
  /* iOS 在输入框字号 <16px 时会在聚焦时自动放大页面 */
  .jus-apollo-container-input :deep(.el-input__inner) { font-size: 16px; }
  /* 输入框去掉浮雕内阴影（左侧那道蓝影），12px 圆角 + 1px 细边，聚焦时品牌蓝边 + 柔和光圈 */
  .jus-apollo-container-input :deep(.el-input__wrapper),
  .jus-apollo-container-input :deep(.el-input__wrapper:hover) {
    border-radius: .75rem;
    box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 12%, transparent);
  }
  .jus-apollo-container-input :deep(.el-input__wrapper.is-focus) {
    box-shadow: inset 0 0 0 1px var(--jus-color-global-icon-blue), 0 0 0 3px color-mix(in srgb, var(--jus-color-global-icon-blue) 25%, transparent);
  }
  /* 忘记密码：贴在密码框下方右侧，无下划线的蓝色链接 */
  .recovery-row .jus-apollo-container-row-inner { justify-content: flex-end; width: 100%; max-width: 21.875rem; margin-inline: auto; box-sizing: border-box; }
  .recovery-row { justify-items: center; }
  .recovery-row.open { margin-top: -0.375rem; margin-bottom: -0.25rem; }
  .recovery-link { min-height: 2rem; padding-inline: .25rem; color: var(--jus-color-global-text-blue); font-size: .875rem; text-decoration: none; }
  /* 主按钮：通栏、品牌蓝、白字，是卡片里最重的元素 */
  .jus-apollo-container-action-section { width: 100%; }
  .jus-apollo-container-action-section :deep(.container-action-button) {
    width: 100%;
    max-width: 21.875rem;
    height: 2.75rem;
    border: 0;
    border-radius: .75rem;
    background-color: var(--jus-color-global-icon-blue) !important;
    color: #fff !important;
    font-size: 1.0625rem;
    font-weight: 600;
    letter-spacing: 0 !important;
    box-shadow: none;
  }
  /* 未填好时：iOS 式灰底灰字，而不是半透明的蓝（在粉色卡片上会发紫） */
  .jus-apollo-container-action-section :deep(.container-action-button.is-disabled) {
    background-color: color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 10%, transparent) !important;
    color: color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 38%, transparent) !important;
  }
  .jus-apollo-container-bottom-section { height: auto; width: 100%; }
  .jus-apollo-container-bottom-section-divider { width: 100%; }
  .jus-apollo-container-bottom-section-third-party-buttons { width: 100%; max-width: 21.875rem; height: auto; gap: .75rem; }
}
/* 宽屏保持原设计的顺序：忘记密码在人机验证之后、按钮之前 */
@media (min-width: 768px) {
  .recovery-row { order: 1; }
  .jus-apollo-container-action-section { order: 2; }
}
</style>
