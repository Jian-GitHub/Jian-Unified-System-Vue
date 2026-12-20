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
   点开是一张锚在按钮下方的液体玻璃面板（外观三选一 + 语言）。点面板外（这一下不会穿透到下面）、按 Esc、
   再点按钮、换页面都会收起；选了语言立即生效并收起，切外观则保持打开方便看效果。≥980 仍是常驻胶囊。 */
const compactQuery = window.matchMedia('(max-width: 979px)')
const compact = ref(compactQuery.matches)
const open = ref(false)
const trigger = ref<HTMLButtonElement | null>(null)
const menu = ref<HTMLElement | null>(null)
const route = useRoute()

type ThemeChoice = 'light' | 'dark' | 'auto'
const themeChoices: ThemeChoice[] = ['light', 'dark', 'auto']
const themeChoice = computed<ThemeChoice>(() => (globalStore.preferredTheme || 'auto') as ThemeChoice)
function chooseTheme(choice: ThemeChoice) {
  const mode = choice === 'auto'
      ? (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light')
      : choice
  globalStore.preferredTheme = choice === 'auto' ? '' : choice // 空 = 跟随系统（App.vue 监听系统切换）
  globalStore.theme = mode
  document.documentElement.setAttribute('data-theme', mode)
}

function onQueryChange(e: MediaQueryListEvent) {
  compact.value = e.matches
  if (!e.matches) open.value = false
}
function focusables(): HTMLElement[] {
  return menu.value ? [...menu.value.querySelectorAll<HTMLElement>('button')] : []
}
function openMenu() {
  open.value = true
  nextTick(() => menu.value?.querySelector<HTMLElement>('[aria-pressed="true"]')?.focus({preventScroll: true}))
}
function close(returnFocus = false) {
  if (!open.value) return
  open.value = false
  if (returnFocus) nextTick(() => trigger.value?.focus({preventScroll: true}))
}
function toggleMenu() {
  if (open.value) close(true); else openMenu()
}
function chooseLanguage(lang: string) {
  switchLanguage(lang)
  close(true)
}
function onKeyDown(e: KeyboardEvent) {
  if (!open.value) return
  if (e.key === 'Escape') { e.preventDefault(); close(true); return }
  if (e.key !== 'Tab') return
  // 焦点留在面板里（按钮 + 面板内的控件循环）
  const items = [trigger.value!, ...focusables()]
  const i = items.indexOf(document.activeElement as HTMLElement)
  e.preventDefault()
  items[(i + (e.shiftKey ? -1 : 1) + items.length) % items.length].focus()
}
watch(() => route.fullPath, () => close())

onMounted(() => {
  compactQuery.addEventListener('change', onQueryChange)
  document.addEventListener('keydown', onKeyDown)
})
onBeforeUnmount(() => {
  compactQuery.removeEventListener('change', onQueryChange)
  document.removeEventListener('keydown', onKeyDown)
})
</script>

<template>
  <!-- 窄屏：图标按钮 + 展开面板 -->
  <div v-if="compact" class="jus-apollo-settings-compact" :class="{ open }">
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
        <p class="settings-menu-caption">{{ t('appearance.title') }}</p>
        <div class="settings-segmented" role="group" :aria-label="t('appearance.title')">
          <span class="settings-segmented-thumb" aria-hidden="true"
                :style="{ transform: `translateX(${themeChoices.indexOf(themeChoice) * 100}%)` }"/>
          <button v-for="choice in themeChoices" :key="choice" type="button"
                  class="settings-segment" :class="{ active: themeChoice === choice }"
                  :aria-pressed="themeChoice === choice"
                  @click="chooseTheme(choice)">{{ t('appearance.' + choice) }}</button>
        </div>
        <p class="settings-menu-caption">{{ t('info_page.actions.language.title') }}</p>
        <div class="settings-menu-list">
          <button v-for="lang in globalStore.languages"
                  :key="lang"
                  type="button"
                  class="settings-menu-option"
                  :aria-pressed="nowLanguage === lang"
                  :lang="lang"
                  @click="chooseLanguage(lang)">
            <span class="settings-menu-label">{{ t('languages.' + lang + '.original') }}</span>
            <svg v-if="nowLanguage === lang" class="settings-menu-check" viewBox="0 0 20 20" fill="none" aria-hidden="true">
              <path d="M4.5 10.5l3.5 3.5 7.5-8" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </svg>
          </button>
        </div>
      </div>
    </Transition>
  </div>

  <!-- 宽屏：常驻胶囊 -->
  <div v-else class="jus-apollo-login-settings">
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
  padding: 0.25rem 0.75rem 0.75rem;
  border-radius: 1.25rem;
  color: var(--jus-color-global-neutrals-text-primary);
  box-shadow: 0 10px 40px rgb(0 0 0 / 18%);
  transform-origin: calc(100% - 11px) -22px;
}
/* 玻璃加一层更实的底色，保证面板上的字在任何背景上都清楚 */
.settings-menu > :deep(.glass-surface) { background-color: color-mix(in srgb, var(--jus-color-icarus-surface) 88%, transparent); }
[data-theme="dark"] .settings-menu > :deep(.glass-surface) { background-color: color-mix(in srgb, var(--jus-color-icarus-surface) 85%, transparent); }
[data-theme="dark"] .settings-menu { box-shadow: 0 10px 40px rgb(0 0 0 / 45%); }
.settings-menu > :not(.glass-surface) { position: relative; z-index: 1; }

.settings-menu-caption {
  margin: 0;
  padding: 0.625rem 0 0.375rem;
  font-size: 0.8125rem;
  font-weight: 600;
  line-height: 1rem;
  color: var(--jus-color-global-neutrals-text-secondary);
}

/* 外观：三段分段控件，滑块滑动（与账户页的分段控件一致） */
.settings-segmented {
  display: flex;
  position: relative;
  height: 2.25rem;
  padding: 0.125rem;
  box-sizing: border-box;
  border-radius: 0.5625rem;
  background: color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 8%, transparent);
}
.settings-segmented-thumb {
  position: absolute;
  top: 0.125rem; bottom: 0.125rem; left: 0.125rem;
  width: calc((100% - 0.25rem) / 3);
  border-radius: 0.4375rem;
  background: var(--jus-color-icarus-surface);
  box-shadow: 0 1px 3px rgb(0 0 0 / 12%), 0 1px 1px rgb(0 0 0 / 4%);
  transition: transform .3s cubic-bezier(.3, .8, .25, 1);
}
[data-theme="dark"] .settings-segmented-thumb { background: color-mix(in srgb, var(--jus-color-global-neutrals-text-primary) 22%, transparent); }
.settings-segment {
  flex: 1;
  position: relative;
  z-index: 1;
  min-width: 0;
  padding: 0;
  border: none;
  background: none;
  color: var(--jus-color-global-neutrals-text-secondary);
  font: inherit;
  font-size: 0.8125rem;
  font-weight: 500;
  cursor: pointer;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  -webkit-tap-highlight-color: transparent;
  transition: color .25s ease;
}
.settings-segment.active { color: var(--jus-color-global-neutrals-text-primary); font-weight: 600; }

/* 语言：44 高的行，行间细线，当前语言后一个强调色的勾；文字和勾就在面板的左右文字线上 */
.settings-menu-list { display: flex; flex-direction: column; }
.settings-menu-option {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  min-height: 2.75rem;
  padding: 0;
  border: none;
  border-top: 1px solid var(--jus-color-global-neutrals-text-dividers);
  background: none;
  color: inherit;
  font: inherit;
  font-size: 0.9375rem;
  line-height: 1.25rem;
  text-align: left;
  cursor: pointer;
  -webkit-tap-highlight-color: transparent;
  transition: opacity .15s ease;
}
.settings-menu-option:first-child { border-top: none; }
.settings-menu-option:active { opacity: .55; }
.settings-menu-label { min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.settings-menu-check { flex: none; width: 1.25rem; height: 1.25rem; margin-right: -0.1875rem; color: var(--jus-color-global-icon-blue); }
.settings-segment:focus, .settings-menu-option:focus { outline: none; }
.settings-segment:focus-visible, .settings-menu-option:focus-visible { outline: 2px solid var(--jus-color-global-icon-blue); outline-offset: 0; border-radius: 0.4375rem; }

.settings-menu-enter-active { transition: opacity .22s cubic-bezier(.2, .8, .2, 1), transform .22s cubic-bezier(.2, .8, .2, 1); }
.settings-menu-leave-active { transition: opacity .15s ease, transform .15s ease; }
.settings-menu-enter-from, .settings-menu-leave-to { opacity: 0; transform: scale(.92); }

@media (prefers-reduced-motion: reduce) {
  .settings-trigger-icon, .settings-segmented-thumb { transition: none; }
  .settings-menu-enter-from, .settings-menu-leave-to { transform: none; }
}
</style>

<style>
/* 账户页（768–979 时内容是居中的 42rem 一栏）：按钮跟着这栏的右文字线走。
   不放进 scoped：scoped 里的 :global(html:has(...)) .x 会被静默丢掉。 */
html:has(.jus-apollo-user-head-bar) .jus-apollo-settings-compact {
  margin-right: calc(var(--settings-edge) + (100vw - min(100vw, 42rem)) / 2 - 11px);
}
</style>
