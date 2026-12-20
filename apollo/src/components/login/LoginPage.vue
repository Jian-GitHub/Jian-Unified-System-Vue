<script setup lang="ts">
import Side from "@/components/login/side/Side.vue";
import Container from "@/components/login/container/Container.vue";
import WiredGlass, {WIRED_GLASS} from "@/components/WiredGlass.vue";
import '@/assets/css/login/theme-transition.css';
import { useRoute, useRouter } from 'vue-router'
import {onBeforeUnmount, onMounted, provide, ref, watch} from "vue";
import {useLocalStore, useSessionStore} from "@/store";
import {providerCallbackUrl, ThirdPartyHandoff} from "@/api/AccountActions";
import {useI18n} from "vue-i18n";
import {ElMessage} from "element-plus";

const {t} = useI18n()

const sessionStore = useSessionStore();

const isLogin = ref(sessionStore.isLogin)

// 窄屏（<768）把宽屏的左右滑动竖过来：登录时品牌面板在上、表单在下；切到注册时面板滑到下方、表单滑上来。
// 两块各自平移对方的高度，所以要把两者的实时高度交给 CSS（--side-h / --container-h），卡片总高度也随之过渡。
const card = ref<HTMLElement>()
const side = ref<{ $el: HTMLElement }>()
const container = ref<{ $el: HTMLElement }>()
let sizes: ResizeObserver | null = null
onMounted(() => {
  const sideEl = side.value?.$el, containerEl = container.value?.$el
  if (!card.value || !sideEl || !containerEl) return
  sizes = new ResizeObserver(() => {
    card.value?.style.setProperty('--side-h', `${sideEl.offsetHeight}px`)
    card.value?.style.setProperty('--container-h', `${containerEl.offsetHeight}px`)
  })
  sizes.observe(sideEl)
  sizes.observe(containerEl)
})
onBeforeUnmount(() => sizes?.disconnect())
// 切换时窄屏页面回到顶部，新表单从标题开始看；切换期间（与动画同长）表单与面板文字先淡出、互换后再淡入，
// 不让人看到内容在半路上突然换掉
const narrow = window.matchMedia('(max-width: 767px)')
const switching = ref(false)
let switchTimer = 0
watch(isLogin, () => {
  // 圆形涟漪扫过时内容在涟漪盖满时瞬间互换，不做竖向滑动的淡入淡出
  if (!narrow.matches || sweeping.value) return
  switching.value = true
  clearTimeout(switchTimer)
  switchTimer = window.setTimeout(() => { switching.value = false }, 1100)
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  card.value?.closest('.jus-apollo-page')?.scrollTo({top: 0, behavior: reduce ? 'auto' : 'smooth'})
})

// 窄屏切换登录/注册：圆形涟漪扫过（Jian 12-20）。一层面板色的“涟漪”覆盖在卡片上：
// 前沿以卡片右上角为圆心从 0 扩到对角线长，盖满卡片；此刻在下面一次换完内容（不做滑动）；
// 停一瞬后，尾沿以同一圆心扩开，把涟漪推向左下角离开，露出新界面。切回登录时圆心在左下角，方向相反。
// 前沿有一道细亮边，读起来像水波。用 rAF 逐帧写 mask，不依赖 @property，Safari/Chrome 一致。
const sweeping = ref(false)
const ripple = ref<HTMLElement>()
const ease = (t: number) => t < .5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2
function frame(el: HTMLElement, at: string, rin: number, rout: number) {
  const f = 1.5 // 柔边
  el.style.setProperty('--ripple-at', at)
  el.style.setProperty('--rin', `${rin}px`)
  el.style.setProperty('--rout', `${rout}px`)
  const mask = rin <= 0
      ? `radial-gradient(circle at ${at}, #000 ${Math.max(rout - f, 0)}px, transparent ${rout}px)`
      : `radial-gradient(circle at ${at}, transparent ${rin}px, #000 ${rin + f}px, #000 ${Math.max(rout - f, rin + f)}px, transparent ${rout}px)`
  el.style.maskImage = mask
  el.style.setProperty('-webkit-mask-image', mask)
}
function tween(ms: number, step: (k: number) => void): Promise<void> {
  return new Promise(resolve => {
    const start = performance.now()
    const tick = (now: number) => {
      const t = Math.min((now - start) / ms, 1)
      step(ease(t))
      if (t < 1) requestAnimationFrame(tick); else resolve()
    }
    requestAnimationFrame(tick)
  })
}
async function loginSweep(toRegister: boolean, swap: () => void): Promise<void> {
  const el = ripple.value, box = card.value
  const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  if (!el || !box || reduce) { swap(); return }
  sweeping.value = true
  const at = toRegister ? '100% 0' : '0 100%'
  const r = Math.hypot(box.offsetWidth, box.offsetHeight) + 4
  try {
    el.hidden = false
    await tween(450, k => frame(el, at, 0, k * r))
    swap()
    box.closest('.jus-apollo-page')?.scrollTo({top: 0})
    await new Promise(res => setTimeout(res, 60))
    // 换完后卡片高度可能变了，尾沿要扫过新的对角线
    const r2 = Math.hypot(box.offsetWidth, box.offsetHeight) + 4
    await tween(450, k => frame(el, at, k * r2, r2))
  } finally {
    el.hidden = true
    sweeping.value = false
  }
}
provide('loginSweep', loginSweep)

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
      <div ref="card" :class="['jus-apollo-login', {switching, sweeping, wired: WIRED_GLASS}]" v-loading="isWaitingForServer" element-loading-background="var(--jus-color-icarus-primary-200)">
        <!-- 夹丝压花磨砂玻璃（WiredGlass.vue；WIRED_GLASS=false 即回到之前的实色面板） -->
        <WiredGlass v-if="WIRED_GLASS"/>
        <Side ref="side" v-model:is-login="isLogin" :class="['jus-apollo-login-side',{ 'move-right': !isLogin }]"/>
        <Container ref="container" v-model:is-waiting-for-server="isWaitingForServer" :class="['jus-apollo-login-container', { 'move-left': !isLogin }]"/>
        <!-- 窄屏切换时的圆形涟漪（见 loginSweep） -->
        <div ref="ripple" class="jus-apollo-login-ripple" hidden aria-hidden="true">
          <span>Jian Unified System</span>
        </div>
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

/* 夹丝玻璃面板（Jian 12-20：登录面板是玻璃，后面的流动光带背景不变）。
   磨砂与液态玻璃边画在背景画布里（HdrBackdrop），卡片只有淡淡的主题粉染色与描边，压花/丝网/光照由 WiredGlass 叠加；品牌面板是更浓一点的同色玻璃，
   宽屏滑过表单时把下面的字磨糊，而不是盖死。输入框保留实色底，字始终清楚。 */
.jus-apollo-login.wired {
  background: linear-gradient(122deg,
      color-mix(in srgb, var(--jus-color-icarus-primary-200) 34%, transparent) 13%,
      color-mix(in srgb, var(--jus-color-icarus-primary-300) 24%, transparent) 156%);
  box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 55%),
      inset 0 0 0 1px rgb(255 255 255 / 28%),
      0 18px 48px rgb(30 30 40 / 12%);
}
[data-theme="dark"] .jus-apollo-login.wired {
  box-shadow:
      inset 0 1px 0 rgb(255 255 255 / 12%),
      inset 0 0 0 1px rgb(255 255 255 / 8%),
      0 18px 48px rgb(0 0 0 / 40%);
}
.jus-apollo-login.wired > .jus-apollo-login-side {
  background: color-mix(in srgb, var(--jus-color-icarus-primary-200) 62%, transparent);
  -webkit-backdrop-filter: blur(14px) saturate(1.3);
  backdrop-filter: blur(14px) saturate(1.3);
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

/* 手机：单栏。宽屏的“面板左右互换”在这里竖过来（Jian 12-20：喜欢宽屏的滑动切换）：
   登录时品牌面板在上（“前往注册”一眼可见）、表单在下；切到注册时面板滑到下方、表单滑上来，
   面板滑过表单的途中文字互换，与宽屏同一个节奏。卡片高度随表单高度平滑变化。 */
@media (max-width: 767px) {
  .jus-apollo-login-page {
    min-width: 0;
    min-height: 100dvh;
    height: auto;
    align-items: flex-start;
    padding: calc(4rem + env(safe-area-inset-top)) max(1.25rem, env(safe-area-inset-right)) calc(1.5rem + env(safe-area-inset-bottom)) max(1.25rem, env(safe-area-inset-left));
  }
  .jus-apollo-login-panel { width: 100%; }
  .jus-apollo-login {
    width: 100%;
    height: calc(var(--side-h, auto) + var(--container-h, 0px));
    flex-direction: column;
    justify-content: flex-start;
    box-shadow: 0 8px 32px rgba(0, 0, 0, 0.08);
    transition: height .5s cubic-bezier(.65, 0, .35, 1);
  }
  .jus-apollo-login > * {
    flex-shrink: 0;
    transition: transform 1.1s cubic-bezier(.65, 0, .35, 1);
  }
  .jus-apollo-login > .move-right { transform: translateY(var(--container-h, 0px)); }
  .jus-apollo-login > .move-left { transform: translateY(calc(-1 * var(--side-h, 0px))); }
}
@media (max-width: 767px) {
  /* 内容在 400ms 互换（Side.vue），此刻两边的文字都是透明的 */
  .jus-apollo-login.switching > .jus-apollo-login-container,
  .jus-apollo-login.switching > .jus-apollo-login-side :deep(.jus-apollo-side-content) {
    animation: jus-login-swap 1.1s linear;
  }
}
/* 圆形涟漪：面板色 + 前沿一道细亮边；扫动期间卡片内的布局变化瞬间完成（藏在涟漪下面），点击被涟漪挡住 */
.jus-apollo-login-ripple {
  position: absolute;
  inset: 0;
  z-index: 5;
  display: grid;
  place-items: center;
  background:
    radial-gradient(circle at var(--ripple-at, 100% 0), transparent calc(var(--rout, 0px) - 3px), rgb(255 255 255 / 45%) calc(var(--rout, 0px) - 1px), transparent var(--rout, 0px)),
    radial-gradient(circle at var(--ripple-at, 100% 0), transparent calc(var(--rin, 0px) + 1px), rgb(255 255 255 / 25%) calc(var(--rin, 0px) + 2.5px), transparent calc(var(--rin, 0px) + 5px)),
    linear-gradient(160deg, var(--jus-color-icarus-primary-200), var(--jus-color-icarus-primary-300));
  pointer-events: auto;
}
.jus-apollo-login-ripple[hidden] { display: none; }
.jus-apollo-login-ripple span {
  font-size: 1.375rem;
  font-weight: 600;
  letter-spacing: .04em;
  color: var(--jus-color-global-neutrals-text-primary);
}
.jus-apollo-login.sweeping,
.jus-apollo-login.sweeping > * { transition: none !important; }
@keyframes jus-login-swap {
  0% { opacity: 1; }
  28%, 46% { opacity: 0; }
  100% { opacity: 1; }
}
@media (max-width: 767px) and (prefers-reduced-motion: reduce) {
  .jus-apollo-login.switching > * { animation: none !important; }
  .jus-apollo-login,
  .jus-apollo-login > * { transition: none; }
}
</style>
