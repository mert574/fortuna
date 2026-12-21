import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { defineConfig } from 'vite'

export default defineConfig({
  root: 'src/client',
  plugins: [vue(), tailwindcss()],
  build: { outDir: '../../dist', emptyOutDir: true },
  server: { proxy: { '/api/': 'http://127.0.0.1:4700' } },
})
