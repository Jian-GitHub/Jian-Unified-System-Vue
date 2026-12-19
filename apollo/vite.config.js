import { fileURLToPath, URL } from 'node:url'

import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'
import vueDevTools from 'vite-plugin-vue-devtools'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import svgLoader from 'vite-svg-loader'

// Cloudflare Rocket Loader is on for the zone; it rewrites module scripts and preloads them late,
// which delays start-up and makes Safari warn about an unused preload. data-cfasync="false" opts out.
const skipRocketLoader = {
  name: 'skip-rocket-loader',
  enforce: 'post',
  transformIndexHtml: (html) => html.replace(/<script type="module"/g, '<script type="module" data-cfasync="false"'),
}

// https://vite.dev/config/
export default defineConfig(({ mode }) => ({
  // 生产包里去掉我们自己的 console 输出与 debugger，控制台只留浏览器与第三方 iframe 的信息
  esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
  plugins: [
    skipRocketLoader,
    vue(),
    vueDevTools(),
    svgLoader({
      svgo: false, // 可选，防止优化破坏图标
      defaultImport: 'component' // 确保导出的是 Vue 组件
    }),
    AutoImport({
      resolvers: [ElementPlusResolver()],
    }),
    Components({
      resolvers: [ElementPlusResolver()],
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url))
    },
  },
  server: {
    allowedHosts: [
        'dev.jian.nz'
    ],
    proxy: {
      '/api': {
        // target: 'http://dev.jian.nz:30500',
        target: process.env.APOLLO_API_TARGET || 'http://localhost:21100',
        // target: 'http://apollo.api.JianUnifiedSystem.com:30500',
        // target: 'http://apollo.osaka1.jianqi.jp:30500',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  }
}))
