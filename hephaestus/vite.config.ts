import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
// @ts-ignore
import vue from '@vitejs/plugin-vue'
// @ts-ignore
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'

// Cloudflare Rocket Loader is on for the zone; it rewrites module scripts and preloads them late,
// which delays start-up and makes Safari warn about an unused preload. data-cfasync="false" opts out.
const skipRocketLoader: Plugin = {
  name: 'skip-rocket-loader',
  enforce: 'post',
  transformIndexHtml: (html: string) => html.replace(/<script type="module"/g, '<script type="module" data-cfasync="false"'),
}

// Hephaestus dev server:
//   port 15173 (matches backend CORS allow-list)
//
// /api → Hephaestus Income API at 127.0.0.1:18101 (mounted at /api/v1).
// /api/v1/auth/start and /api/v1/auth/callback belong to the Income BFF.
// Apollo URLs and client credentials are configured only in backend YAML.
export default defineConfig({
  plugins: [
    skipRocketLoader,
    vue(),
    AutoImport({
      resolvers: [ElementPlusResolver()],
    }),
    Components({
      resolvers: [ElementPlusResolver()],
    }),
  ],
  // Pre-bundle lazy dashboard imports before the browser requests the route.
  // Otherwise discovering ECharts/auto-imported styles can invalidate an open page's dependency URLs.
  optimizeDeps: {
    include: [
      'echarts/core',
      'echarts/charts',
      'echarts/components',
      'echarts/renderers',
      'element-plus/es',
      'element-plus/es/components/**/style/css',
    ],
  },
  resolve: {
    alias: {
      // @ts-ignore
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
  server: {
    port: 15173,
    strictPort: true,
    host: true,
    allowedHosts: ['dev.jian.nz'],
    proxy: {
      '/api': {
        target: process.env.HEPHAESTUS_API_TARGET || 'http://localhost:21500',
        changeOrigin: true,
      },
    },
  },
})
