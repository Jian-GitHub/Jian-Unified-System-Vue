<script setup lang="ts">
import {computed, nextTick, onBeforeUnmount, onMounted, ref, watch} from 'vue'
import {useRoute} from 'vue-router'
import ArrowDown from "@/assets/icon/arrow_drop_down_20x20.svg";
import DayNightToggleButton from "@/components/dayNightToggleButton/DayNightToggleButton.vue";
import Translate from "@/assets/icon/translate_20x20.svg";
import {useSessionStore} from "@/store";
import {useI18n} from "vue-i18n";
import GlassSurface from "@/components/GlassSurface.vue";

const {t, locale} = useI18n()
const globalStore = useSessionStore()
// inHead：账户页窄屏时放在页头里（随页头一起动），App 里那一份就不显示（App.vue）
const props = defineProps<{ inHead?: boolean }>()
const themeLabel = computed(() => t(globalStore.theme === 'dark' ? 'appearance.dark_mode' : 'appearance.light_mode'))

const switchLanguage = (lang: string): void => {
  locale.value = lang
  globalStore.language = lang
  // localStorage.setItem('language', lang)
}

const queryLanguageText = (langCode: string): string => {
  return t('languages.' + langCode + '.original') + ' - ' + t('languages.' + langCode + '.text');
};
const nowLanguage = computed(()=> locale.value);

/* 窄屏（<980）：整枚胶囊收成右上角一个图标按钮（半明半暗的圆 = 外观），和页头导航同一行、没有底板；
   点开是一张锚在按钮下方的玻璃菜单，按 iOS 分层菜单（HIG Menus：菜单要短，选项多就放进子菜单）：
   根层只有两行：「深色模式」配设计稿原有的昼夜开关，「语言 · 当前值 ›」点进去才是语言列表；语言再多，列表也限高滚动，不会铺满屏幕。
   选中即生效并收起；点菜单外（这一下不会穿透到下面）、Esc（子菜单里先返回上一层）、再点按钮、换页面都会收起。
   ≥980 仍是常驻胶囊。 */
const compactQuery = window.matchMedia('(max-width: 979px)')
const compact = ref(compactQuery.matches)
const open = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const route = useRoute()
const view = ref<'root' | 'language'>('root')

function onQueryChange(e: MediaQueryListEvent) {
  compact.value = e.matches
  if (!e.matches) open.value = false
}
function focusables(): HTMLElement[] {
  return menu.value ? [...menu.value.querySelectorAll<HTMLElement>('button, [tabindex="0"]')] : []
}
// 只有用键盘打开/切层时才把焦点移进菜单（iOS 触控不移焦点，也就不会无端出现焦点框）
let viaKeyboard = false
function focusFirst() {
  if (!viaKeyboard) return
  nextTick(() => (menu.value?.querySelector<HTMLElement>('[aria-checked="true"]') ?? focusables()[0])?.focus({preventScroll: true}))
}
function openMenu() {
  view.value = 'root'
  open.value = true
  focusFirst()
}
function go(next: 'root' | 'language') {
  view.value = next // 焦点在层级切换动画结束后再移（@after-enter），否则新的一层还没挂载
}
function close(returnFocus = false) {
  if (!open.value) return
  open.value = false
  if (returnFocus) nextTick(() => trigger.value?.focus({preventScroll: true}))
}
function toggleMenu(e?: MouseEvent) {
  viaKeyboard = !!e && e.detail === 0 // 键盘触发的 click 没有点击次数
  if (open.value) close(true); else openMenu()
}
function chooseLanguage(lang: string) {
  switchLanguage(lang)
  close(true)
}
function onKeyDown(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') {
    e.preventDefault()
    viaKeyboard = true
    if (view.value !== 'root') go('root'); else close(true)
    return
  }
  if (e.key !== 'Tab') return
  // 焦点留在面板里（按钮 + 面板内的控件循环）
  const items = [trigger.value!, ...focusables()]
  const i = items.indexOf(document.activeElement as HTMLElement)
  e.preventDefault()
  items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus()
}
watch(() => route.fullPath, () => close())
// 菜单锚在按钮上，页面一滚动就收起（菜单里的语言列表自己的滚动不算）
function onScroll(e: Event) {
  if (open.value && !(menu.value && menu.value.contains(e.target as Node))) close()
}

onMounted(() => {
  compactQuery.addEventListener('change', onQueryChange)
  document.addEventListener('keydown', onKeyDown)
  document.addEventListener('scroll', onScroll, true)
})
onBeforeUnmount(() => {
  compactQuery.removeEventListener('change', onQueryChange)
  document.removeEventListener('keydown', onKeyDown)
  document.removeEventListener('scroll', onScroll, true)
})
</script>

<template>
  <!-- 窄屏：图标按钮 + 展开面板 -->
  <div v-if="compact" class="jus-apollo-settings-compact" :class="{ open, 'in-head': props.inHead }">
    <!-- 透明遮罩：点面板外收起，且这一下不会点到下面的东西 -->
    <Transition name="settings-scrim">
      <div v-if="open" class="settings-scrim" aria-hidden="true" @click="close(true)"/>
    </Transition>
    <button ref="trigger"
            type="button"
            class="settings-trigger"
            :aria-expanded="open"
            aria-haspopup="dialog"
            aria-controls="jus-apollo-settings-menu"
            :aria-label="t('appearance.settings_label')"
            @click="toggleMenu">
      <GlassSurface class="settings-trigger-glass"/>
      <!-- 外观：半明半暗的圆（同 SF Symbols circle.lefthalf.filled） -->
      <svg class="settings-trigger-icon" viewBox="0 0 22 22" aria-hidden="true">
        <circle cx="11" cy="11" r="8.25" fill="none" stroke="currentColor" stroke-width="1.5"/>
        <path d="M11 2.75a8.25 8.25 0 0 0 0 16.5z" fill="currentColor"/>
      </svg>
    </button>

    <Transition name="settings-menu">
      <div v-if="open" id="jus-apollo-settings-menu" ref="menu" class="settings-menu" role="dialog"
           :aria-label="t('appearance.settings_label')">
        <GlassSurface/>
        <Transition :name="view === 'root' ? 'menu-pop' : 'menu-push'" mode="out-in" @after-enter="focusFirst">
          <!-- 根层：两行，右侧是当前值 -->
          <div v-if="view === 'root'" key="root" class="settings-menu-page">
            <!-- 亮暗：设计稿原有的昼夜开关；左边的文字随当前模式变化（浅色模式 / 深色模式） -->
            <div class="settings-menu-row settings-menu-switch-row">
              <svg class="settings-menu-icon" viewBox="0 0 22 22" aria-hidden="true">
                <circle cx="11" cy="11" r="7.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
                <path d="M11 3.5a7.5 7.5 0 0 0 0 15z" fill="currentColor"/>
              </svg>
              <Transition name="label-fade" mode="out-in">
                <span :key="themeLabel" class="settings-menu-label" aria-hidden="true">{{ themeLabel }}</span>
              </Transition>
              <DayNightToggleButton class="settings-menu-switch" style="font-size: 0.0214rem;"/>
            </div>
            <button type="button" class="settings-menu-row" @click="viaKeyboard = $event.detail === 0; go('language')">
              <Translate class="settings-menu-icon" aria-hidden="true"/>
              <span class="settings-menu-label">{{ t('info_page.actions.language.title') }}</span>
              <span class="settings-menu-value">{{ t('languages.' + nowLanguage + '.original') }}</span>
              <svg class="settings-menu-chevron" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M8 5l5 5-5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </button>
          </div>

          <!-- 子菜单：顶部返回行 + 选项（勾在前面，iOS 菜单的写法）；语言列表限高，只有列表滚动 -->
          <div v-else :key="view" class="settings-menu-page">
            <button type="button" class="settings-menu-row settings-menu-back" @click="viaKeyboard = $event.detail === 0; go('root')">
              <svg class="settings-menu-chevron back" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                <path d="M12 5l-5 5 5 5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <span class="settings-menu-label">{{ t('info_page.actions.language.title') }}</span>
            </button>
            <div class="settings-menu-options" role="radiogroup"
                 :aria-label="t('info_page.actions.language.title')">
              <template v-if="view === 'language'">
                <button v-for="lang in globalStore.languages" :key="lang" type="button" role="radio"
                        class="settings-menu-row settings-menu-option" :aria-checked="nowLanguage === lang" :lang="lang"
                        @click="chooseLanguage(lang)">
                  <svg class="settings-menu-check" viewBox="0 0 20 20" fill="none" aria-hidden="true">
                    <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                  </svg>
                  <!-- 与原设计一致：语言自己的写法 + 当前界面语言的译名（原下拉是「原文 - 译名」一行，窄菜单里按 iOS 语言列表分两行） -->
                  <span class="settings-menu-lang">
                    <span class="settings-menu-label">{{ t('languages.' + lang + '.original') }}</span>
                    <span class="settings-menu-sub">{{ t('languages.' + lang + '.text') }}</span>
                  </span>
                </button>
              </template>
            </div>
          </div>
        </Transition>
      </div>
    </Transition>
  </div>

  <!-- 宽屏：常驻胶囊 -->
  <div v-else-if="!props.inHead" class="jus-apollo-login-settings">
    <GlassSurface/>
    <DayNightToggleButton style="font-size: 0.025rem;"/>
    <div class="jus-apollo-login-setting-language-switch">
      <el-dropdown  trigger="click" @command="switchLanguage">
          <button type="button" class="el-dropdown-link" :aria-label="t('info_page.actions.language.title')">
            <Translate class="jus-apollo-login-setting-language-switch-icon" aria-hidden="true"/>
            <ArrowDown class="jus-apollo-login-setting-language-switch-icon arrow-down" aria-hidden="true"/>
          </button>
        <template #dropdown>
          <el-dropdown-menu>
            <el-dropdown-item
                v-for="(value, index) in globalStore.languages"
                :key="index"
                :disabled="nowLanguage == value"
                :command="value">
              {{ queryLanguageText(value) }}
            </el-dropdown-item>
          </el-dropdown-menu>
        </template>
      </el-dropdown>
    </div>
  </div>
</template>

<style scoped>

/* 右上角固定的液体玻璃胶囊（GlassSurface），≥980 的所有页面都有。
   竖直方向与账户页页头第一行（导航那排字，高 2.875rem）同一条中线：(2.875 - 2.25) / 2 = 0.3125rem。
   水平方向：1000px 网格两侧的边距放得下它。 */
.jus-apollo-login-settings {
  color: var(--jus-color-global-neutrals-text-primary);
  display: flex;
  gap: 0.75rem;
  align-items: center;
  justify-content: center;
  height: 2.25rem;
  margin: 0.3125rem 1rem 0 0;
  padding: 0 0.5rem 0 0.75rem;
  border-radius: 999px;
  box-shadow: 0 4px 14px rgb(33 33 33 / 8%);
}
[data-theme="dark"] .jus-apollo-login-settings { box-shadow: 0 4px 14px rgb(0 0 0 / 35%); }
/* 内容压在玻璃层之上 */
.jus-apollo-login-settings > :not(.glass-surface) { position: relative; z-index: 1; }

.jus-apollo-login-setting-language-switch {
  cursor: pointer;
  display: flex;
  flex-direction: row;
  align-items: center;
  justify-content: center;
  will-change: filter;
}

.jus-apollo-login-setting-language-switch:hover {
  transition: all 0.3s ease-out;
  filter: drop-shadow(0px 2px 6px var(--jus-color-global-neutrals-text-secondary));
}
/*
el-dropdown-link el-tooltip__trigger el-tooltip__trigger
 */
:deep(.el-dropdown) {
  border: none;
}

.el-dropdown-link {
  display: flex;
  align-items: center;
  padding: 0;
  border: none;
  border-radius: 0.375rem;
  background: none;
  color: inherit;
  cursor: pointer;
}

/* 键盘焦点必须可见（Apple HIG / WCAG 2.4.7），鼠标点击不显示 */
.el-dropdown-link:focus { outline: none; }
.el-dropdown-link:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }

.jus-apollo-login-setting-language-switch-icon {
  width: 1.25rem;
  height: 1.25rem;
  color: inherit;
}

.jus-apollo-login-setting-language-switch-icon.arrow-down {
  position: relative;
  left: -0.375rem;
  width: 1rem;
  height: 1rem;
}

/* ---------- 窄屏：图标按钮 + 玻璃面板 ----------
   按钮是 44×44 的点击区域，里面一个 22px 的图标，没有底板，和页头导航那排字同一条中线（导航行高 2.875rem）。
   图标的右缘落在页面右文字线上（留白 1.25rem = 分界线两端 = 退出登录按钮右缘）；点击区域向外多出的部分不算。
   账户页在 768–979 时内容是居中的 42rem 一栏，按钮跟着这栏的右缘走。 */
.jus-apollo-settings-compact {
  --settings-edge: max(1.25rem, env(safe-area-inset-right));
  position: relative;
  margin: calc((2.875rem - 44px) / 2) calc(var(--settings-edge) - 11px) 0 0; /* 44 − 22 = 22，左右各 11px 是看不见的点击区 */
  color: var(--jus-color-global-neutrals-text-secondary);
}

.settings-trigger {
  position: relative;
  z-index: 2;
  display: grid;
  place-items: center;
  width: 44px;
  height: 44px;
  padding: 0;
  border: none;
  border-radius: 999px;
  background: none;
  color: inherit;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
}
/* 打开时按钮下垫一层淡淡的玻璃，表示它是当前展开的那个 */
.settings-trigger-glass { opacity: 0; transition: opacity .2s ease; }
.open .settings-trigger-glass { opacity: 1; }
.open .settings-trigger { color: var(--jus-color-global-neutrals-text-primary); }
.settings-trigger:focus { outline: none; }
.settings-trigger:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: -4px; }
.settings-trigger-icon {
  position: relative;
  z-index: 1;
  width: 22px;
  height: 22px;
  transition: transform .2s cubic-bezier(.2, .8, .2, 1);
}
.settings-trigger:active .settings-trigger-icon { transform: scale(.88); }

.settings-scrim {
  position: fixed;
  inset: 0;
  z-index: 1;
  background: rgb(0 0 0 / 8%);
  -webkit-tap-highlight-color: transparent;
}
.settings-scrim-enter-active, .settings-scrim-leave-active { transition: opacity .2s ease; }
.settings-scrim-enter-from, .settings-scrim-leave-to { opacity: 0; }

/* 面板：右缘与图标右缘同在右文字线上，从按钮所在的右上角缩放展开 */
.settings-menu {
  position: absolute;
  z-index: 3;
  top: calc(100% + 4px);
  right: 11px;
  width: min(15.5rem, calc(100vw - 2 * var(--settings-edge)));
  box-sizing: border-box;
  padding: 0.375rem 0;
  overflow: hidden;
  border-radius: 0.875rem;
  color: var(--jus-color-global-neutrals-text-primary);
  box-shadow: 0 10px 40px rgb(0 0 0 / 18%);
  transform-origin: calc(100% - 11px) -22px;
}
/* keeper 液体玻璃原样（GlassSurface：2px 模糊、SVG 边缘折射、薄色、高光、渐变描边），不加厚底色（Jian）。
   Safari 不支持 SVG 折射，那里只剩磨砂，这是已知的降级。 */
[data-theme="dark"] .settings-menu { box-shadow: 0 10px 40px rgb(0 0 0 / 45%); }
.settings-menu > :not(.glass-surface) { position: relative; z-index: 1; }

/* 每页：行高 44，左右各 1rem 的文字线；行间细线从文字线开始（iOS 列表的内缩分隔线） */
.settings-menu-page { display: flex; flex-direction: column; }
.settings-menu-row {
  display: flex;
  align-items: center;
  gap: 0.625rem;
  /* iOS 菜单：按下/悬停/键盘焦点的高亮是一块内缩 4px 的圆角底，文字仍在 1rem 的文字线上 */
  width: calc(100% - 0.5rem);
  margin: 0 0.25rem;
  min-height: 2.75rem;
  box-sizing: border-box;
  padding: 0 0.75rem;
  border: none;
  border-radius: 0.625rem;
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.9375rem;
  line-height: 1.25rem;
  text-align: left;
  cursor: pointer;
  position: relative;
  -webkit-tap-highlight-color: transparent;
  transition: background-color .15s ease;
}
.settings-menu-row + .settings-menu-row::before,
.settings-menu-options > .settings-menu-row + .settings-menu-row::before {
  content: "";
  position: absolute;
  top: 0; left: 0.75rem; right: 0.75rem; /* 两端都收在文字线上 */
  height: 1px;
  background: var(--jus-color-global-neutrals-text-dividers);
  transition: opacity .15s ease;
}
button.settings-menu-row:hover, button.settings-menu-row:active { background: color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 8%, transparent); }
/* 键盘焦点：画在这块圆角底的内侧（inset），不会被面板的圆角或溢出裁掉 */
.settings-menu-row:focus { outline: none; }
.settings-menu-row:focus-visible {
  background: color-mix(in srgb, var(--jus-color-global-icon-blue) 12%, transparent);
  box-shadow: inset 0 0 0 2px var(--jus-color-global-icon-blue);
}
/* 高亮时它上下的分隔线让开，高亮块是完整的圆角 */
.settings-menu-row:hover::before, .settings-menu-row:focus-visible::before,
.settings-menu-row:hover + .settings-menu-row::before, .settings-menu-row:focus-visible + .settings-menu-row::before { opacity: 0; }
/* 昼夜开关的键盘焦点：开关外 2px 的圆环（行内上下各有 10px 余量，不会被裁） */
.settings-menu :deep(.day-night-toggle-components:focus) { outline: none; }
.settings-menu :deep(.day-night-toggle-components:focus-visible) { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 2px; }
.settings-menu-icon { flex: none; width: 1.25rem; height: 1.25rem; color: var(--jus-color-global-neutrals-text-secondary); }
.settings-menu-label { flex: 1; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.settings-menu-value {
  flex: none;
  max-width: 45%;
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  font-size: 0.875rem;
  color: var(--jus-color-global-neutrals-text-secondary);
}
.settings-menu-chevron { flex: none; width: 0.875rem; height: 0.875rem; margin-right: -0.125rem; color: var(--jus-color-global-neutrals-text-secondary); opacity: .7; }
.settings-menu-switch-row { cursor: default; }
.label-fade-enter-active, .label-fade-leave-active { transition: opacity .1s ease; }
.label-fade-enter-from, .label-fade-leave-to { opacity: 0; }
.settings-menu-lang { flex: 1; min-width: 0; display: flex; flex-direction: column; padding: 0.4375rem 0; }
.settings-menu-sub {
  font-size: 0.8125rem; line-height: 1.125rem;
  color: var(--jus-color-global-neutrals-text-secondary);
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.settings-menu-switch-row:hover { background: none; }
.settings-menu-switch { flex: none; }
/* 开关的太阳、云朵图案不溢出开关本身 */
.settings-menu :deep(.day-night-toggle-container) { overflow: hidden; border-radius: 999px; }
.settings-menu-chevron.back { margin: 0 -0.125rem 0 -0.125rem; opacity: 1; }
/* 返回行：和 iOS 子菜单的标题一样，字重稍重、颜色次级，下面一条通栏细线 */
.settings-menu-back { font-weight: 600; color: var(--jus-color-global-neutrals-text-secondary); }
.settings-menu-back::after {
  content: ""; position: absolute; left: 0.75rem; right: 0.75rem; bottom: -1px; height: 1px;
  background: var(--jus-color-global-neutrals-text-dividers);
}
/* 选项：勾在前面占固定一列，未选中的行留空位，文字始终对齐 */
.settings-menu-options {
  display: flex;
  flex-direction: column;
  max-height: calc(3.25rem * 5.5); /* 最多露 5 行半，剩下的滚动；半行露出来提示还能往下滑 */
  overflow-y: auto;
  overscroll-behavior: contain;
  scrollbar-width: thin;
}
.settings-menu-check { flex: none; width: 1.125rem; height: 1.125rem; color: var(--jus-color-global-icon-blue); visibility: hidden; }
.settings-menu-option[aria-checked="true"] .settings-menu-check { visibility: visible; }

/* 层级切换：进入子菜单从右推入，返回从左推入，和 iOS 导航一致 */
.menu-push-enter-active, .menu-push-leave-active, .menu-pop-enter-active, .menu-pop-leave-active { transition: opacity .14s ease, transform .18s cubic-bezier(.2, .8, .2, 1); }
.menu-push-enter-from, .menu-pop-leave-to { opacity: 0; transform: translateX(1rem); }
.menu-push-leave-to, .menu-pop-enter-from { opacity: 0; transform: translateX(-1rem); }

/* 展开/收起只动 transform：祖先上的 opacity 会让玻璃的 backdrop-filter 在动画期间失效（Chromium/WebKit 都会），
   所以玻璃层每一帧都是完整的；淡入淡出只作用在玻璃之上的内容页上。 */
.settings-menu-enter-active { transition: transform .26s cubic-bezier(.2, .9, .25, 1.04); }
/* 收起：缩回按钮的同时，玻璃层自身（不是祖先）和阴影一起淡出，不再剩一个缩小的小矩形 */
.settings-menu-leave-active { transition: transform .2s cubic-bezier(.4, 0, .6, 1), box-shadow .2s ease; }
.settings-menu-leave-active > :deep(.glass-surface) { transition: opacity .18s ease; }
.settings-menu-enter-from { transform: scale(.55); }
.settings-menu-leave-to { transform: scale(.7); box-shadow: none; }
.settings-menu-leave-to > :deep(.glass-surface) { opacity: 0; }
.settings-menu-enter-active .settings-menu-page { transition: opacity .2s ease .04s; }
.settings-menu-leave-active .settings-menu-page { transition: opacity .18s ease; } /* 与玻璃同步淡出 */
.settings-menu-enter-from .settings-menu-page, .settings-menu-leave-to .settings-menu-page { opacity: 0; }

@media (prefers-reduced-motion: reduce) {
  .settings-trigger-icon, .label-fade-enter-active, .label-fade-leave-active { transition: none; }
  .settings-menu-enter-from, .settings-menu-leave-to { transform: none; }
  .menu-push-enter-from, .menu-push-leave-to, .menu-pop-enter-from, .menu-pop-leave-to { transform: none; }
}
</style>

<style>
/* 账户页（768–979 时内容是居中的 42rem 一栏）：按钮跟着这栏的右文字线走。
   不放进 scoped：scoped 里的 :global(html:has(...)) .x 会被静默丢掉。 */
html:has(.jus-apollo-user-head-bar) .jus-apollo-settings-compact {
  margin-right: calc(var(--settings-edge) + (100vw - min(100vw, 42rem)) / 2 - 11px);
}
/* 放在页头里的那一份由页头定位（UserHead.vue），自己不带外边距 */
html .jus-apollo-settings-compact.in-head { margin: 0; }
</style>
