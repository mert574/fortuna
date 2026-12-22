#!/usr/bin/env node
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { connectLive } from '@fortuna/server'
import { createSimulator } from '@fortuna/simulator'
import { fileTableStore } from '@fortuna/tables/store'
import { createServer } from './server.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    port: { type: 'string', default: '4700' },
    tables: { type: 'string', default: '.fortuna/tables' },
    live: { type: 'string' },
    'live-token': { type: 'string' },
  },
})
const [modulePath] = positionals
if (!modulePath) {
  console.error(
    'Usage: fortuna-dashboard <games module> [--port 4700] [--tables .fortuna/tables] [--live host:port]',
  )
  process.exit(1)
}

// pnpm runs scripts from the package folder, so paths are relative to where the user typed them.
process.chdir(process.env.INIT_CWD ?? process.cwd())

const simulator = createSimulator({ modulePath })
const clientDir = fileURLToPath(new URL('../../dist', import.meta.url))
const tables = fileTableStore(resolve(values.tables))
const live = values.live ? connectLive(values.live, values['live-token']) : undefined
const server = createServer({ simulator, tables, clientDir, ...(live ? { live } : {}) })
const address = await server.listen({ host: '127.0.0.1', port: Number(values.port) })
console.log(`Fortuna dashboard on ${address}`)
