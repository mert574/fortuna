import { PGlite } from '@electric-sql/pglite'
import {
  createEngine,
  gameBuilder,
  localSource,
  memoryStorage,
  memoryWallet,
  provablyFairSource,
  ratio,
  verifyFairRound,
} from '@fortuna/core'
import { Kysely, PGliteDialect } from 'kysely'
import { Client } from 'pg'
import { afterEach, describe, expect, test } from 'vitest'
import { postgresStorage, sqliteStorage, sqlStorage } from '../src/index.ts'
import type { SqlStorage, Tables } from '../src/types.ts'
import type { Backend, CounterTypes, OpenedStorage } from './types.ts'

const builder = gameBuilder<CounterTypes>()

const counter = builder.define({
  id: 'counter',
  version: 1,
  players: { min: 1, max: 1 },
  math: null,
  modes: { main: { costMultiplier: 1 } },
  initialState: () => ({ public: { count: 0 }, secret: null, private: {} }),
  start() {},
  actions: {
    stop: builder.action({ run: (context) => context.end() }),
    add: builder.action({
      extraStake: (context, { player }) => context.baseBet(player),
      run(context, { player }) {
        context.state.public.count++
        context.pay(player, context.baseBet(player), ratio(2))
      },
    }),
  },
})

const backends: Backend[] = [
  { name: 'memory', open: async () => memoryStorage() },
  { name: 'sqlite', open: () => sqliteStorage(':memory:') },
  {
    name: 'pglite',
    open: async () => {
      const dialect = new PGliteDialect({ pglite: new PGlite() })
      return sqlStorage(new Kysely<Tables>({ dialect }))
    },
  },
]

const postgresUrl = process.env['FORTUNA_TEST_POSTGRES_URL']
if (postgresUrl) {
  // A schema per test keeps runs apart.
  backends.push({
    name: 'postgres',
    open: () => postgresStorage(postgresUrl, { schema: newSchemaName() }),
  })
}

function newSchemaName(): string {
  return `test_${crypto.randomUUID().replaceAll('-', '')}`
}

describe.each(backends)('$name storage', ({ open }) => {
  const opened: OpenedStorage[] = []
  afterEach(async () => {
    await Promise.all(opened.splice(0).map((storage) => storage.close?.()))
  })

  async function setUp() {
    const storage = await open()
    opened.push(storage)
    const wallet = memoryWallet({ ann: 1000n })
    const options = { games: [counter], storage, wallet, random: localSource }
    const engine = createEngine(options)
    const player = 'ann'
    const requestId = crypto.randomUUID()
    const round = await engine.start({
      gameId: 'counter',
      requestId,
      bets: { [player]: 10n },
      currency: 'EUR',
    })
    return { storage, wallet, engine, options, player, roundId: round.roundId, requestId }
  }

  test('a repeated request is applied once', async () => {
    const { engine, wallet, roundId, player } = await setUp()
    const request = { roundId, player, action: 'add', requestId: 'a' }

    const first = await engine.act(request)
    const second = await engine.act(request)

    expect(second.revision).toBe(first.revision)
    expect(second.payouts).toEqual(first.payouts)
    expect(wallet.balance(player)).toBe(1000n - 10n - 10n + 20n)
  })

  test('the same request sent twice at once is charged once', async () => {
    const { options, wallet, roundId, player } = await setUp()
    const request = { roundId, player, action: 'add', requestId: 'a' }

    await Promise.all([createEngine(options).act(request), createEngine(options).act(request)])

    expect(wallet.balance(player)).toBe(1000n)
  })

  test('two instances acting on one round both apply', async () => {
    const { engine, options, wallet, roundId, player } = await setUp()
    const other = createEngine(options)

    await Promise.all([
      engine.act({ roundId, player, action: 'add', requestId: 'a' }),
      other.act({ roundId, player, action: 'add', requestId: 'b' }),
    ])

    expect((await engine.view(roundId, player)).public).toEqual({ count: 2 })
    expect(wallet.balance(player)).toBe(1000n - 30n + 40n)
  })

  test('an abandoned stake is refunded and its request can not run', async () => {
    const { storage, engine, wallet, roundId, player } = await setUp()
    const txId = `${roundId}:${player}:a:debit`
    const transaction = { txId, roundId, player, amount: 10n, currency: 'EUR' }
    await storage.saveIntent({
      transaction,
      requestId: 'a',
      fingerprint: 'f',
      createdAt: Date.now() - 10_000,
    })
    await wallet.debit(transaction)

    await engine.recover(1000)

    expect(wallet.balance(player)).toBe(990n)
    await expect(engine.act({ roundId, player, action: 'add', requestId: 'a' })).rejects.toThrow(
      'refunded',
    )
    expect(wallet.balance(player)).toBe(990n)
  })
})

describe.each(backends.filter((backend) => backend.name !== 'memory'))(
  '$name seeds',
  ({ open }) => {
    test('provably fair seeds give a round that verifies', async () => {
      const storage = (await open()) as SqlStorage
      const engine = createEngine({
        games: [counter],
        storage,
        wallet: memoryWallet({ ann: 1000n }),
        random: provablyFairSource(storage),
      })
      const bets = { ann: 10n }
      const round = await engine.start({ gameId: 'counter', requestId: 'r', bets, currency: 'EUR' })
      const { roundId } = round
      await engine.act({ roundId, player: 'ann', action: 'stop', requestId: 's' })
      const rotation = await storage.rotate('ann', 'mine')
      const serverSeed = rotation === 'round-open' ? '' : rotation.revealedServerSeed
      const record = await storage.load(round.roundId)
      const steps = await storage.steps(round.roundId)

      expect(verifyFairRound(counter, record!, steps, serverSeed)).toEqual({ valid: true })
      await storage.close()
    })

    test('the server seed stays hidden while a round using it is open', async () => {
      const storage = (await open()) as SqlStorage
      const engine = createEngine({
        games: [counter],
        storage,
        wallet: memoryWallet({ ann: 1000n }),
        random: provablyFairSource(storage),
      })
      const before = await storage.commitment('ann')
      const bets = { ann: 10n }
      const round = await engine.start({ gameId: 'counter', requestId: 'r', bets, currency: 'EUR' })

      expect(round.proof?.['serverSeedHash']).toBe(before.serverSeedHash)
      expect(await storage.rotate('ann', 'mine')).toBe('round-open')
      await storage.close()
    })
  },
)

test.runIf(postgresUrl)('several instances can start on an empty database', async () => {
  const options = { schema: newSchemaName() }

  const instances = await Promise.all(
    Array.from({ length: 6 }, () => postgresStorage(postgresUrl!, options)),
  )

  await Promise.all(instances.map((storage) => storage.close()))
})

test.runIf(postgresUrl)('leaves the developer tables and migrations alone', async () => {
  const client = new Client({ connectionString: postgresUrl })
  await client.connect()
  const mine = 'create table if not exists public'
  await client.query(`${mine}.rounds (developer text)`)
  await client.query(`${mine}.kysely_migration (name text primary key, timestamp text)`)
  await client.query(
    `insert into public.kysely_migration values ('theirs', 'now') on conflict do nothing`,
  )

  const storage = await postgresStorage(postgresUrl!)
  await storage.close()

  const migrations = await client.query('select name from public.kysely_migration')
  const tables = await client.query(
    `select table_name from information_schema.tables where table_schema = 'fortuna'`,
  )
  await client.end()
  expect(migrations.rows).toEqual([{ name: 'theirs' }])
  expect(tables.rows.every((row) => row.table_name.startsWith('fortuna_'))).toBe(true)
  expect(tables.rows.length).toBeGreaterThan(0)
})
