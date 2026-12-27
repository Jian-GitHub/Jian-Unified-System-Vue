<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useI18n } from 'vue-i18n'
import axios from '@/api/axiosInstance'
import { useLocalStore } from '@/store'
import { clearAuthorization } from '@/utils/sso'
const route = useRoute()
const router = useRouter()
const waiting = ref(false)
const error = ref('')
// 能来借用登录的子系统。真正的登记在 Apollo 后端（sso_clients，连同准确的回调地址）；这里决定页面上怎么称呼它。
// 后端新登记一个，这里也要加，否则它的登录停在“授权请求无效”。
const apps: Record<string, { name: string; use: Record<string, string> }> = {
  hephaestus: { name: 'Hephaestus', use: { zh: '你的工作收入和相关功能', en: 'your work income and related features', ja: '仕事の収入と関連機能', ko: '업무 수입 및 관련 기능' } },
  argus: { name: 'Argus', use: { zh: '你的服务器与服务状态', en: 'the status of your servers and services', ja: 'サーバーとサービスの状態', ko: '서버와 서비스 상태' } },
}
const texts: Record<string, (app: string, use: string) => Record<'title' | 'body' | 'invalid' | 'failed' | 'cancel' | 'allow', string>> = {
  zh: (app, use) => ({ title: `访问 ${app}`, body: `允许 ${app} 使用当前 Apollo 账户访问${use}。你可以在 Apollo 的账户安全设置中撤销此次授权。`,
    invalid: `授权请求无效，请从 ${app} 重新进入。`, failed: '无法授权访问，请确认权限或稍后重试。', cancel: '取消', allow: '允许并继续' }),
  en: (app, use) => ({ title: `Access ${app}`, body: `Allow ${app} to use your Apollo account for ${use}. You can revoke this access in Apollo account security.`,
    invalid: `Invalid authorization request. Start again from ${app}.`, failed: 'Access could not be authorized. Check permissions or try again later.', cancel: 'Cancel', allow: 'Allow and continue' }),
  ja: (app, use) => ({ title: `${app} にアクセス`, body: `${app} が現在の Apollo アカウントで${use}を利用することを許可します。Apollo のアカウントセキュリティからいつでも取り消せます。`,
    invalid: `認可リクエストが無効です。${app} からやり直してください。`, failed: 'アクセスを許可できませんでした。権限を確認するか、あとでもう一度お試しください。', cancel: 'キャンセル', allow: '許可して続ける' }),
  ko: (app, use) => ({ title: `${app} 접근`, body: `${app}에서 현재 Apollo 계정으로 ${use}를 이용하도록 허용합니다. Apollo 계정 보안에서 언제든 취소할 수 있습니다.`,
    invalid: `인증 요청이 올바르지 않습니다. ${app}에서 다시 시작하세요.`, failed: '접근을 허용할 수 없습니다. 권한을 확인하거나 나중에 다시 시도하세요.', cancel: '취소', allow: '허용하고 계속' }),
}
const value = (name: string) => typeof route.query[name] === 'string' ? route.query[name] as string : ''
const app = computed(() => (Object.hasOwn(apps, value('client_id')) ? apps[value('client_id')] : null))
const { locale } = useI18n()
const text = computed(() => {
  const lang = locale.value in texts ? locale.value : 'en'
  return texts[lang](app.value?.name ?? 'Apollo', app.value?.use[lang] ?? '')
})
const valid = computed(() => app.value !== null && value('code_challenge_method') === 'S256' && /^[A-Za-z0-9_-]{43}$/.test(value('code_challenge')) && /^[a-f0-9]{64}$/.test(value('state')))
async function authorize() {
  if (waiting.value || !valid.value) return
  waiting.value = true
  error.value = ''
  try {
    // Apollo validates the exact registered callback before issuing any code.
    const { data } = await axios.post('/api/v1/sso/authorize', {
      client_id: value('client_id'), redirect_uri: value('redirect_uri'), code_challenge: value('code_challenge'),
    })
    if (typeof data.code !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(data.code)) throw new Error('Invalid authorization response')
    const callback = new URL(value('redirect_uri'))
    callback.searchParams.set('code', data.code)
    callback.searchParams.set('state', value('state'))
    clearAuthorization()
    window.location.replace(callback.href)
  } catch (e: any) {
    if (e.response?.status === 401) {
      useLocalStore().clear()
      await router.replace({ name: 'Login' })
    } else {
      error.value = text.value.failed
    }
  } finally { waiting.value = false }
}
function cancel() { clearAuthorization(); router.replace({ name: 'User' }) }
</script>
<template>
  <main class="authorization-page">
    <section class="authorization-card">
      <p>Apollo · Jian Unified System</p>
      <h1>{{ text.title }}</h1>
      <p v-if="valid">{{ text.body }}</p>
      <p v-else role="alert">{{ text.invalid }}</p>
      <p v-if="error" role="alert">{{ error }}</p>
      <div class="authorization-actions">
        <el-button @click="cancel" :disabled="waiting">{{ text.cancel }}</el-button>
        <el-button type="primary" :disabled="!valid" :loading="waiting" @click="authorize">{{ text.allow }}</el-button>
      </div>
    </section>
  </main>
</template>
<style scoped>
.authorization-page { min-height: 100vh; display: grid; grid-template-columns: minmax(0, max-content); place-content: center; padding: 24px; box-sizing: border-box; }
.authorization-card { box-sizing: border-box; max-width: 480px; padding: 32px; border: 1px solid var(--el-border-color); border-radius: 16px; background: var(--el-bg-color); color: var(--el-text-color-primary); line-height: 1.6; }
.authorization-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 12px; margin-top: 24px; }
[role=alert] { color: var(--el-color-danger); }
</style>
