import { defineConfig } from 'vite'
import vue from '@vitejs/plugin-vue'

export default defineConfig({
  plugins: [
    vue(),
    {
      // Cloudflare Rocket Loader 会改写模块脚本；data-cfasync="false" 让它跳过
      name: 'skip-rocket-loader',
      enforce: 'post',
      transformIndexHtml: (html) => html.replace(/<script type="module"/g, '<script type="module" data-cfasync="false"'),
    },
  ],
  server: { allowedHosts: ['dev.jian.nz'] },
})
