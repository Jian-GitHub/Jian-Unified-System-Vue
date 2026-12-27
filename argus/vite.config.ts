import { fileURLToPath, URL } from 'node:url'

import { defineConfig, type Plugin } from 'vite'
import vue from '@vitejs/plugin-vue'
import AutoImport from 'unplugin-auto-import/vite'
import Components from 'unplugin-vue-components/vite'
import { ElementPlusResolver } from 'unplugin-vue-components/resolvers'
import svgLoader from 'vite-svg-loader'

const here = fileURLToPath(new URL('./src', import.meta.url))
const apollo = fileURLToPath(new URL('../apollo/src', import.meta.url))
const heph = fileURLToPath(new URL('../hephaestus/src', import.meta.url))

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
      { find: '@heph', replacement: heph },
      // 与 Hephaestus 同一个办法：直接引用 Apollo（玻璃、光带、外观与语言）和 Hephaestus（对话框、字段、列表、按钮）的源码，
      // 不复制，几个应用永远同一个样子。`@/` 按引用它的文件所在的应用解析；它们读写外观偏好的 store 换成本应用的 appearance.ts。
      {
        find: /^@\//,
        replacement: '@/',
        customResolver(source, importer) {
          if (importer?.startsWith(here)) return this.resolve(here + source.slice(1), importer, { skipSelf: true })
          if (source === '@/store' || source === '@/appearance') return `${here}/appearance.ts`
          return this.resolve((importer?.startsWith(heph) ? heph : apollo) + source.slice(1), importer, { skipSelf: true })
        },
      },
    ],
    // 它们的源码在本应用之外：引用的库一律用本应用的那一份
    dedupe: ['vue', 'vue-router', 'vue-i18n', 'element-plus'],
  },
  server: {
    port: 16173,
    host: true,
    allowedHosts: ['dev.jian.nz'],
    fs: { allow: ['..'] },
    proxy: {
      '/api': { target: process.env.ARGUS_API_TARGET || 'http://localhost:21700', changeOrigin: true },
    },
  },
}))
