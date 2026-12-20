import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import svgLoader from 'vite-svg-loader'

const here = fileURLToPath(new URL('./src', import.meta.url))
const apollo = fileURLToPath(new URL('../apollo/src', import.meta.url))

// Cloudflare Rocket Loader 会改写模块脚本、延迟预加载；data-cfasync="false" 让它跳过。
const skipRocketLoader: Plugin = {
  name: 'skip-rocket-loader',
  enforce: 'post',
  transformIndexHtml: (html: string) => html.replace(/<script type="module"/g, '<script type="module" data-cfasync="false"'),
}

export default defineConfig(({ mode }) => ({
  esbuild: mode === 'production' ? { drop: ['console', 'debugger'] } : {},
  plugins: [
    skipRocketLoader,
    vue(),
    svgLoader({ svgo: false, defaultImport: 'component' }),
    AutoImport({ resolvers: [ElementPlusResolver()], dts: false }),
    Components({ resolvers: [ElementPlusResolver()], dts: false }),
  ],
  resolve: {
    alias: [
      { find: '@apollo', replacement: apollo },
      // Hephaestus 直接引用 Apollo 的组件源码（玻璃、光带、外观与语言、昼夜开关），不复制：两边永远同一个样子。
      // `@/` 按引用它的文件所在的应用解析（脚本与 CSS 的 @import 都走这里）；Apollo 读写外观偏好的
      // `@/store` 换成 Hephaestus 的 appearance.ts。
      {
        find: /^@\//,
        replacement: '@/',
        customResolver(source, importer) {
          const fromApollo = !!importer?.startsWith(apollo)
          if (fromApollo && source === '@/store') return `${here}/appearance.ts`
          return this.resolve((fromApollo ? apollo : here) + source.slice(1), importer, { skipSelf: true })
        },
      },
    ],
    // Apollo 的源码在本应用之外：它引用的库一律用本应用的那一份
    dedupe: ['vue', 'vue-router', 'vue-i18n', 'element-plus'],
  },
  server: {
    port: 15173,
    host: true,
    allowedHosts: ['dev.jian.nz'],
    fs: { allow: ['..'] },
    proxy: {
      '/api': { target: process.env.HEPHAESTUS_API_TARGET || 'http://localhost:21500', changeOrigin: true },
    },
  },
}))
