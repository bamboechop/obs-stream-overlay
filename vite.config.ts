import { fileURLToPath, URL } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import vue from '@vitejs/plugin-vue';
import { defineConfig } from 'vite';
import VueDevTools from 'vite-plugin-vue-devtools';
import svgLoader from 'vite-svg-loader';
import { chatRenderPlugin } from './scripts/chat-render/plugin.mjs';

// https://vitejs.dev/config/
export default defineConfig({
  assetsInclude: ['**/*.pdf'],
  server: {
    watch: {
      ignored: ['**/artifacts/chat-render/**'],
    },
  },
  plugins: [
    chatRenderPlugin(),
    vue(),
    tailwindcss(),
    svgLoader(),
    VueDevTools(),
  ],
  resolve: {
    alias: {
      '@data': fileURLToPath(new URL('./data', import.meta.url)),
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
  },
});
