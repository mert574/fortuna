import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { connectLive } from '@fortuna/server'
import { createSimulator } from '@fortuna/simulator'
import { fileTableStore } from '@fortuna/tables/store'
import { createServer as createViteServer } from 'vite'
import { createServer } from './server.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4701' },
    tables: { type: 'string', default: '.fortuna/tables' },
    live: { type: 'string' },
    'live-token': { type: 'string' },
  },
})
const [modulePath] = positionals
if (!modulePath) {
  console.error('Usage: dev.ts <games module> [--port 4701] [--tables .fortuna/tables]')
  process.exit(1)
}

// Any free port, so it can run next to a built dashboard.
const api = createServer({
  simulator: createSimulator({ modulePath }),
  tables: fileTableStore(values.tables),
  ...(values.live ? { live: connectLive(values.live, values['live-token']) } : {}),
})
const apiAddress = await api.listen({ host: '127.0.0.1', port: 0 })

const vite = await createViteServer({
  configFile: fileURLToPath(new URL('../../vite.config.ts', import.meta.url)),
  root: fileURLToPath(new URL('../client', import.meta.url)),
  server: {
    port: Number(values.port),
    proxy: { '/api/': { target: apiAddress, changeOrigin: true } },
  },
})
await vite.listen()
vite.printUrls()
