// 入口：Apollo 的全局样式（主题 token、玻璃）+ Hephaestus 的页面骨架（列表、按钮、对话框）+ 本应用的样式，i18n 与路由。

import '@apollo/assets/main.css'
import '@apollo/assets/css/hit-area.css'
import 'element-plus/theme-chalk/el-message.css'
import '@heph/styles.css'
import './styles.css'

import { createApp } from 'vue'
import { vReveal, vSpotlight } from '@heph/motion'
import { createI18n } from 'vue-i18n'
import { createRouter, createWebHistory } from 'vue-router'
import App from './App.vue'

// 自己的文案一种语言一个文件；Apollo 设置胶囊要用的几条（外观、语言名、“语言”）直接取 Apollo 的文案，两边永远一致
const own = import.meta.glob<{ default: Record<string, any> }>('./locales/*.json', { eager: true })
const apollo = import.meta.glob<{ default: Record<string, any> }>(
  ['../../apollo/src/locales/*/login/login.json', '../../apollo/src/locales/*/languages/languages.json', '../../apollo/src/locales/*/user/info.json'],
  { eager: true },
)
const messages: Record<string, any> = {}
for (const [path, mod] of Object.entries(own)) {
  const lang = path.match(/locales\/(\w+)\.json$/)![1]
  messages[lang] = { ...messages[lang], ...mod.default }
}
for (const [path, mod] of Object.entries(apollo)) {
  const lang = path.match(/locales\/(\w+)\//)![1]
  const m = mod.default
  const picked: Record<string, unknown> = {}
  if (m.appearance) picked.appearance = m.appearance
  if (m.languages) picked.languages = m.languages
  if (m.info_page) picked.info_page = { actions: { language: { title: m.info_page.actions.language.title } } }
  messages[lang] = { ...messages[lang], ...picked }
}

const i18n = createI18n({ legacy: false, locale: 'zh', fallbackLocale: 'en', messages })

const router = createRouter({
  history: createWebHistory(),
  routes: [
    { path: '/', name: 'servers', component: () => import('./pages/ServersPage.vue') },
    { path: '/services', name: 'services', component: () => import('./pages/ServicesPage.vue') },
    { path: '/servers/:id(\\d+)', name: 'server', component: () => import('./pages/ServerPage.vue') },
    { path: '/services/:id(\\d+)', name: 'service', component: () => import('./pages/ServicePage.vue') },
    { path: '/network', name: 'network', component: () => import('./pages/NetworkPage.vue') },
    { path: '/traffic', name: 'traffic', component: () => import('./pages/TrafficPage.vue') },
    { path: '/traffic/:what(node|edge)', name: 'flow', component: () => import('./pages/FlowPage.vue') },
    { path: '/incidents/:id(\\d+)', name: 'incident', component: () => import('./pages/IncidentPage.vue') },
    { path: '/incidents', name: 'incidents', component: () => import('./pages/IncidentsPage.vue') },
    { path: '/settings', name: 'settings', component: () => import('./pages/SettingsPage.vue') },
    { path: '/auth/error', name: 'auth-error', component: () => import('./pages/AuthErrorPage.vue'), meta: { public: true } },
    { path: '/:rest(.*)*', redirect: '/' },
  ],
})

createApp(App).use(i18n).use(router).directive('reveal', vReveal).directive('spotlight', vSpotlight).mount('#app')
