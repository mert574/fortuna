import { fileURLToPath } from 'node:url'
import {
  createEngine,
  localSource,
  memoryStorage,
  memoryOperator,
  type OutcomeTable,
  replay,
} from '@fortuna/core'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'
import { slot } from '../../examples/src/slot/game.ts'
import { createSimulator } from '../src/index.ts'

const modulePath = fileURLToPath(new URL('../../examples/src/dashboard.ts', import.meta.url))
const simulator = createSimulator({ modulePath })
const BET = 100n

let table: OutcomeTable
beforeAll(async () => {
  table = await simulator.buildTable({
    gameId: 'slots',
    mode: 'base',
    rounds: 40_000,
    stories: 2,
    seed: 'table-test',
  })
}, 60_000)
afterAll(() => simulator.close())

function setUp(tables: readonly OutcomeTable[]) {
  const storage = memoryStorage()
  const raw = createEngine({ games: [slot], storage, random: localSource, tables })
  const engine = memoryOperator(raw, { ann: 1_000_000n })
  return { storage, wallet: engine, engine }
}

describe('a table built from the slot', () => {
  test('keeps every round as a row with the weight it was seen', () => {
    const rounds = table.rows.reduce((sum, row) => sum + row.weight, 0)
    expect(rounds).toBe(40_000)
    const payouts = table.rows.map((row) => row.payout)
    expect(payouts).toEqual([...payouts].sort((a, b) => a - b))
    expect(table.rows.every((row) => row.stories.length >= 1 && row.stories.length <= 2)).toBe(true)
  })

  test('separates rounds by the tags the game set', () => {
    const components = new Set(table.rows.map((row) => row.tags.join()))
    expect(components).toEqual(new Set(['', 'freeSpins']))
    const plain = table.rows.filter((row) => row.tags.length === 0)
    // A round that never reached the free spins can't pay a big win.
    expect(Math.max(...plain.map((row) => row.payout))).toBeLessThan(
      Math.max(...table.rows.map((row) => row.payout)),
    )
    expect(table.rows.every((row) => row.observed === row.weight)).toBe(true)
  })

  test('is built the same way for the same seed', async () => {
    const again = await simulator.buildTable({
      gameId: 'slots',
      mode: 'base',
      rounds: 40_000,
      stories: 2,
      seed: 'table-test',
    })
    expect(again).toEqual(table)
  })

  test('replays every story to the payout of its row', async () => {
    expect(await simulator.verifyTable(table)).toEqual([])
    const broken = structuredClone(table)
    broken.rows[1]!.payout += 1
    expect((await simulator.verifyTable(broken)).length).toBeGreaterThan(0)

    const retagged = structuredClone(table)
    retagged.rows[0]!.tags = ['freeSpins']
    expect((await simulator.verifyTable(retagged)).join()).toContain('is tagged')
  })
})

describe('playing from the table', () => {
  test('pays like the game and replays only with the table', async () => {
    const { engine, storage, wallet } = setUp([table])
    let paid = 0n
    for (let index = 0; index < 30; index++) {
      const view = await engine.start({
        gameId: 'slots',
        requestId: `round-${index}`,
        bets: { ann: BET },
        currency: 'EUR',
      })
      const record = (await storage.load(view.roundId))!
      const steps = await storage.steps(view.roundId)
      const { seed, table: pick } = record.snapshot
      expect(view.status).toBe('ended')
      expect(pick).toBeDefined()
      paid += record.snapshot.paid['ann'] ?? 0n

      const row = table.rows[pick!.row]!
      const expected = (BigInt(row.payout) * BET) / 1_000_000n
      expect(record.snapshot.paid['ann'] ?? 0n).toBe(expected)
      expect(replay({ game: slot, record, steps, seed, table })).toEqual({ valid: true })
      expect(replay({ game: slot, record, steps, seed }).valid).toBe(false)
    }
    expect(wallet.balance('ann')).toBe(1_000_000n - 30n * BET + paid)
  })

  test('refuses a table made for other math', () => {
    const stale = { ...table, mathHash: 'old' }
    expect(() => setUp([stale])).toThrow('different math')
  })

  test('does not touch modes without a table', async () => {
    const { engine, storage } = setUp([table])
    const view = await engine.start({
      gameId: 'slots',
      mode: 'bonusBuy',
      requestId: 'buy',
      bets: { ann: BET },
      currency: 'EUR',
    })
    const record = (await storage.load(view.roundId))!
    expect(record.snapshot.table).toBeUndefined()
  })
})
