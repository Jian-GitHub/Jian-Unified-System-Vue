<script setup lang="ts">
// 从 Apollo 登录回来时出了问题（拒绝授权、回调过期、Apollo 暂时不可用、不在管理员名单里），或刚刚退出：说清楚，给一个重新登录的按钮。

import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute } from 'vue-router'
import Mark from '@/components/Mark.vue'
import { signIn } from '@/api'

const { t } = useI18n()
const route = useRoute()
const reason = computed(() => {
  const r = String(route.query.reason ?? '')
  return ['denied', 'invalid_callback', 'unavailable', 'signed_out', 'not_admin'].includes(r) ? r : 'invalid_callback'
})
</script>

<template>
  <div class="auth-error">
    <Mark class="mark" />
    <h1>{{ t(`auth.${reason}_title`) }}</h1>
    <p>{{ t(`auth.${reason}_body`) }}</p>
    <button type="button" class="btn primary" @click="signIn('/')">{{ t('auth.again') }}</button>
  </div>
</template>

<style scoped>
.auth-error {
  min-height: 100%;
  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  text-align: center;
  padding: 2rem 1.25rem;
  max-width: 26rem;
  margin: 0 auto;
}
.mark { color: var(--jus-color-global-icon-blue); height: 3.5rem; margin-bottom: 1.5rem; }
h1 { font-size: 1.5rem; font-weight: 600; margin-bottom: .625rem; }
p { color: var(--jus-text-on-backdrop-secondary); line-height: 1.55; margin-bottom: 1.75rem;
  text-shadow: 0 0 .25rem var(--jus-text-halo), 0 0 .75rem var(--jus-text-halo); }
</style>
