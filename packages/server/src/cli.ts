#!/usr/bin/env node
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { parseArgs } from 'node:util'
import { provablyFairSource } from '@fortuna/core'
import { postgresStorage, sqliteStorage } from '@fortuna/storage'
import { fileTableStore } from '@fortuna/tables/store'
import { clickHouseSink } from './clickhouse.ts'
import { fileControlStore } from './controls.ts'
import { listen } from './grpcServer.ts'
import type { GamesModule } from './types.ts'

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    listen: { type: 'string', default: '127.0.0.1:50051' },
    database: { type: 'string', default: '.fortuna/fortuna.sqlite' },
    postgres: { type: 'string' },
    tables: { type: 'string', default: '.fortuna/tables' },
    controls: { type: 'string', default: '.fortuna/controls.json' },
    token: { type: 'string' },
    webhook: { type: 'string', multiple: true },
    'webhook-secret': { type: 'string' },
    clickhouse: { type: 'string' },
  },
})
const [modulePath] = positionals
if (!modulePath) {
  console.error(
    'Usage: fortuna-server <games module> [--listen 127.0.0.1:50051]\n' +
      '  [--database .fortuna/fortuna.sqlite | --postgres url] [--tables dir] [--controls file]\n' +
      '  [--token secret] [--webhook url]... [--webhook-secret secret] [--clickhouse url]',
  )
  process.exit(1)
}

process.chdir(process.env['INIT_CWD'] ?? process.cwd())

const loaded = (await import(pathToFileURL(resolve(modulePath)).href)) as GamesModule
const storage = values.postgres
  ? await postgresStorage(values.postgres)
  : await sqliteStorage(resolve(values.database))
const tables = await fileTableStore(resolve(values.tables)).live()
const webhooks = (values.webhook ?? []).map((url) => ({
  url,
  ...(values['webhook-secret'] ? { secret: values['webhook-secret'] } : {}),
}))
const sinks = values.clickhouse ? [clickHouseSink({ url: values.clickhouse })] : []

const running = await listen(
  {
    games: loaded.games,
    tables,
    storage,
    fair: storage,
    random: provablyFairSource(storage),
    controlStore: fileControlStore(resolve(values.controls)),
    webhooks,
    sinks,
    ...(values.token ? { token: values.token } : {}),
    ...loaded.server,
  },
  values.listen,
)
console.log(`Fortuna gRPC server on port ${running.port}`)
