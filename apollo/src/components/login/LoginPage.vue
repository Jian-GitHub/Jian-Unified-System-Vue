<script setup lang="ts">
import Side from "@/components/login/side/Side.vue";
import Container from "@/components/login/container/Container.vue";
import '@/assets/css/login/theme-transition.css';
import { useRoute, useRouter } from 'vue-router'
import {onBeforeUnmount, onMounted, ref, watch} from "vue";
import {useLocalStore, useSessionStore} from "@/store";
import {providerCallbackUrl, ThirdPartyHandoff} from "@/api/AccountActions";
import {useI18n} from "vue-i18n";
import {ElMessage} from "element-plus";

const {t} = useI18n()

const sessionStore = useSessionStore();

const isLogin = ref(sessionStore.isLogin)
// 窄屏分段控件直接改 store；宽屏的面板位置跟着同步，转成宽窗口时不会错位
watch(() => sessionStore.isLogin, v => { isLogin.value = v })
// 窄屏切到注册时背景缎带缓慢漂移一点（原型；HdrBackdrop.vue 里按这个属性做 1.1s 的位移），离开登录页即复原
watch(() => sessionStore.isLogin, v => { document.documentElement.dataset.authMode = v ? 'login' : 'register' }, {immediate: true})
onBeforeUnmount(() => { delete document.documentElement.dataset.authMode })
const isWaitingForServer = ref(false)
const route = useRoute()
const router = useRouter()
// 第三方登录回跳：URL 只带一次性交换码（handoff）或错误类别，令牌从不出现在地址栏与浏览历史里。
onMounted(async () => {
  // 提供方直接回到了 /login：整页转交后端回调（浏览器会带上发起时种下的 cookie）
  const callback = providerCallbackUrl(window.location.search)
  if (callback) {
    isWaitingForServer.value = true
    window.location.replace(callback)
    return
  }
  const handoff = typeof route.query.handoff === 'string' ? route.query.handoff : ''
  const failure = typeof route.query.error === 'string' ? route.query.error : ''
  if (failure) {
    await router.replace({name: 'Login'})
    const known = ['identity_taken', 'last_credential', 'unavailable', 'rejected']
    ElMessage.error(t(`third_party_error.${known.includes(failure) ? failure : 'rejected'}`))
    return
  }
  if (!handoff) return
  isWaitingForServer.value = true
  try {
    const response = await ThirdPartyHandoff(handoff)
    useLocalStore().token = response.data.data.token
    await router.replace({name: 'User'})
  } catch {
    await router.replace({name: 'Login'})
    ElMessage.error(t('third_party_error.expired'))
  } finally {
    isWaitingForServer.value = false
  }
})
</script>

<template>
  <div class="jus-apollo-login-page">
    <div class="jus-apollo-login-panel">
      <div class="jus-apollo-login" v-loading="isWaitingForServer" element-loading-background="var(--jus-color-icarus-primary-200)">
        <Side v-model:is-login="isLogin" :class="['jus-apollo-login-side',{ 'move-right': !isLogin }]"/>
        <Container v-model:is-waiting-for-server="isWaitingForServer" :class="['jus-apollo-login-container', { 'move-left': !isLogin }]"/>
      </div>
    </div>

  </div>
</template>

<style>
.jus-apollo-login .el-loading-mask:not(.cloudflare-checker-loading) {
  opacity: 0.7;
}
.jus-apollo-login .el-loading-spinner:not(.cloudflare-checker-loading) .path {
  stroke: #F4BEBD;
  stroke-width: 3;
}
.jus-apollo-login .el-loading-spinner:not(.cloudflare-checker-loading) svg {
  stroke: #F4BEBD;
  stroke-width: 5;
  width: 10rem;
  height: 10rem;
  filter: drop-shadow(0 0px 6px var(--jus-color-global-neutrals-text-primary));
}
/* 手机上卡片比屏幕高，按卡片居中会落在按钮上；改为钉在可视区域正中。 */
@media (max-width: 767px) {
  .jus-apollo-login .el-loading-spinner { position: fixed; top: 50%; left: 0; right: 0; }
  .jus-apollo-login .el-loading-spinner:not(.cloudflare-checker-loading) svg { width: 6rem; height: 6rem; }
}

</style>
<style scoped>
.jus-apollo-login-page {
  display: flex;
  width: 100vw;
  height: 100vh;
  justify-content: center;
  align-items: center;
  min-width: 768px;
  min-height: 625px;
  overflow: auto;

  /*
  background: linear-gradient(115deg, var(--jus-color-doraemon-surface, #F5F5F5) 21.73%, var(--jus-color-doraemon-primary-200, #E3F2FD) 116.53%);

   */
}


.jus-apollo-login-panel {

  display: flex;
  justify-content: center;
  align-items: center;
}

.jus-apollo-login {
  overflow: hidden;
  display: flex;
  width: 62.5rem;
  height: 43.75rem;
  justify-content: center;
  align-items: center;
  flex-shrink: 0;

  border-radius: 0.75rem;
  background: linear-gradient(122deg, var(--jus-color-icarus-primary-200, #F9E8E7) 13.11%, var(--jus-color-icarus-primary-300, #F4BEBD) 155.91%);
  box-shadow: 10px 10px 10px 0 var(--jus-color-global-shadow-bottom-right, #F9F9F9), -10px -10px 10px 0 var(--jus-color-global-shadow-top-left, #D1D9E6);


  position: relative;
}

.jus-apollo-login-side {
  z-index: 1;
}

.jus-apollo-login-container {
  z-index: 0;
}

/* 子元素宽度固定 */
.jus-apollo-login > * {
  transition: transform 1.5s ease;
}

/* 默认布局：LeftSide 左，UserContainer 右 */
.move-left {
  transform: translateX(0);
}

.move-right {
  transform: translateX(0);
}

/* 切换状态时平移动画 */
.jus-apollo-login > .move-right {
  transform: translateX(37.5rem); /* LeftSide 向右移动 UserContainer 宽度 */
}

.jus-apollo-login > .move-left {
  transform: translateX(-25rem); /* UserContainer 向左移动 LeftSide 宽度 */
}

/* 手机（Jian 12-20 选定的浅色原型）：整页一列——顶部品牌行与大标题（Side.vue），
   底部一张磨砂玻璃卡片（Container.vue）贴近拇指区；页面比屏幕矮时卡片靠底，比屏幕高时整页滚动。 */
@media (max-width: 767px) {
  .jus-apollo-login-page {
    min-width: 0;
    min-height: 100dvh;
    height: auto;
    align-items: stretch;
    padding: 0 env(safe-area-inset-right) 0 env(safe-area-inset-left);
  }
  .jus-apollo-login-panel { width: 100%; align-items: stretch; }
  .jus-apollo-login {
    width: 100%;
    height: auto;
    min-height: 100dvh;
    flex-direction: column;
    align-items: stretch;
    justify-content: flex-start;
    overflow: visible;
    border-radius: 0;
    background: transparent;
    box-shadow: none;
    padding-bottom: max(28px, env(safe-area-inset-bottom));
    box-sizing: border-box;
  }
  .jus-apollo-login > *,
  .jus-apollo-login > .move-left,
  .jus-apollo-login > .move-right {
    transform: none;
    transition: none;
  }
  .jus-apollo-login-side { order: 0; }
  .jus-apollo-login-container { order: 1; margin-top: auto; }
}
</style>
