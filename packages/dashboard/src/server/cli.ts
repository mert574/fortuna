#!/usr/bin/env node
import { fileURLToPath } from 'node:url'
import { parseArgs } from 'node:util'
import { createSimulator } from '@fortuna/simulator'
import { createServer } from './server.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: { port: { type: 'string', default: '4700' } },
})
const [modulePath] = positionals
if (!modulePath) {
  console.error('Usage: fortuna-dashboard <games module> [--port 4700]')
  process.exit(1)
}

// pnpm runs scripts from the package folder, so paths are relative to where the user typed them.
process.chdir(process.env.INIT_CWD ?? process.cwd())

const simulator = createSimulator({ modulePath })
const clientDir = fileURLToPath(new URL('../../dist', import.meta.url))
const server = createServer({ simulator, clientDir })
const address = await server.listen({ host: '127.0.0.1', port: Number(values.port) })
console.log(`Fortuna dashboard on ${address}`)
