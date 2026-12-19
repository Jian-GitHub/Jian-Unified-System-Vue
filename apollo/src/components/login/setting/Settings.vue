<script setup lang="ts">
import {computed} from 'vue'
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

</script>

<template>
  <div class="jus-apollo-login-settings">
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

.jus-apollo-login-settings {
  top: 0;
  right: 0;
  position: sticky;
  z-index: 1;
  color: var(--jus-color-global-neutrals-text-primary);
  display: flex;
  gap: 1rem;
  align-items: center;
  justify-content: center;
  height: 3.25rem;
  margin: 0.625rem 0.75rem 0 0;
  padding: 0 0.75rem 0 1rem;

  /* 液体玻璃胶囊（GlassSurface），浮在页面右上角 */
  border-radius: 999px;
  box-shadow: 0 8px 24px rgb(33 33 33 / 10%);
}

/* 内容压在玻璃层之上 */
.jus-apollo-login-settings > :not(.glass-surface) {
  position: relative;
  z-index: 1;
}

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
  width: 1.6rem;
  height: 1.6rem;
  color: var(--jus-color-global-neutrals-text-primary);
}

.jus-apollo-login-setting-language-switch-icon.arrow-down {
  position: relative;
  left: -0.5rem;
}

/* 手机：胶囊收小，正好落在页头第一行（2.875rem）里，不压住“退出登录” */
@media (max-width: 767px) {
  .jus-apollo-login-settings {
    height: 2.5rem;
    margin: 0.1875rem 0.5rem 0 0;
    padding: 0 0.5rem 0 0.75rem;
    gap: 0.5rem;
  }
}
</style>
