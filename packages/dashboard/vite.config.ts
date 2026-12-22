import tailwindcss from '@tailwindcss/vite'
import vue from '@vitejs/plugin-vue'
import { dirname } from 'node:path'
import { fileURLToPath } from 'node:url'
import { defineConfig, type Plugin } from 'vite'

const exampleUi = fileURLToPath(new URL('../examples/src/ui/index.ts', import.meta.url))
const gameUi = process.env['FORTUNA_GAME_UI'] ?? exampleUi

const scanGameUi: Plugin = {
  name: 'scan-game-ui',
  enforce: 'pre',
  transform(code, id) {
    if (!id.endsWith('styles.css')) {
      return undefined
    }
    return `${code}\n@source "${dirname(gameUi)}";\n`
  },
}

export default defineConfig({
  root: 'src/client',
  resolve: { alias: { 'game-ui': gameUi } },
  plugins: [scanGameUi, vue(), tailwindcss()],
  build: { outDir: '../../dist', emptyOutDir: true },
  server: { proxy: { '/api/': 'http://127.0.0.1:4700' } },
})
