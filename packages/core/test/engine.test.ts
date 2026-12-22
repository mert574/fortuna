import { describe, expect, test } from 'vitest'
import {
  createEngine,
  decode,
  encode,
  gameBuilder,
  localSource,
  mathHash,
  memoryStorage,
  ratio,
  replay,
  verifyFairRound,
  provablyFairSource,
} from '../src/index.ts'
import type { GameOverrides, TestTypes } from './types.ts'

const builder = gameBuilder<TestTypes>()

function testGame(overrides: GameOverrides = {}) {
  return builder.define({
    id: 'test',
    version: 1,
    players: { min: 1, max: 2 },
    math: null,
    modes: { main: { costMultiplier: 1, maxWinMultiplier: 2 } },
    initialState: () => ({ public: {}, secret: null, private: {} }),
    start() {},
    actions: {
      win: builder.action({
        run(context, { player }) {
          context.pay(player, context.baseBet(player), ratio(100))
          context.end()
        },
      }),
      wait: builder.action({ run() {} }),
      raise: builder.action({ extraStake: () => 10n, run() {} }),
    },
    ...overrides,
  })
}

const base = {
  gameId: 'test',
  requestId: 'r',
  bets: { ann: 10n },
  staked: { ann: 10n },
  currency: 'EUR',
}

function setUp() {
  const game = testGame()
  const storage = memoryStorage()
  const options = { games: [game], storage, random: localSource }
  return { game, storage, options, engine: createEngine(options) }
}

describe('stakes and credits', () => {
  test('quotes what to take before a call', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)

    expect(
      await engine.quoteStart({ gameId: 'test', bets: { ann: 10n }, currency: 'EUR' }),
    ).toEqual({
      ann: 10n,
    })
    expect(await engine.quoteAct({ roundId, player: 'ann', action: 'raise' })).toBe(10n)
    expect(await engine.quoteAct({ roundId, player: 'ann', action: 'wait' })).toBe(0n)
  })

  test('refuses a start or an action whose stake does not match', async () => {
    const { engine } = setUp()

    await expect(engine.start({ ...base, staked: { ann: 9n } })).rejects.toThrow(
      'must be charged 10',
    )
    const { roundId } = await engine.start(base)
    const raise = { roundId, player: 'ann', action: 'raise', requestId: 'a', staked: 0n }
    await expect(engine.act({ ...raise, staked: 0n })).rejects.toThrow('must be charged 10')
    await expect(engine.act({ ...raise, staked: 10n })).resolves.toBeDefined()
  })

  test('a paid player gets credits with a txId that never changes', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)
    const win = { roundId, player: 'ann', action: 'win', requestId: 'a', staked: 0n }

    const first = await engine.act(win)
    const again = await engine.act(win)

    expect(first.credits).toHaveLength(1)
    expect(first.credits[0]).toMatchObject({ player: 'ann', amount: 20n, currency: 'EUR' })
    expect(again.credits).toEqual(first.credits)
  })

  test('a lost round has no credits', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)

    const view = await engine.act({
      roundId,
      player: 'ann',
      action: 'wait',
      requestId: 'a',
      staked: 0n,
    })

    expect(view.credits).toEqual([])
  })

  test('a repeated start returns the same round and credits', async () => {
    const { engine } = setUp()

    const first = await engine.start(base)
    const second = await engine.start(base)

    expect(second).toEqual(first)
  })

  test('a retry with a different stake is a different request', async () => {
    const { engine } = setUp()
    await engine.start(base)

    await expect(engine.start({ ...base, staked: { ann: 9n } })).rejects.toThrow()
  })
})

describe('hostile requests', () => {
  test.each(['constructor', 'toString', '__proto__'])(
    '%s is not a mode or action',
    async (name) => {
      const { engine } = setUp()

      await expect(engine.start({ ...base, mode: name })).rejects.toThrow('Unknown mode')
      const { roundId } = await engine.start(base)
      const action = { roundId, player: 'ann', action: name, requestId: 'a', staked: 0n }
      await expect(engine.act(action)).rejects.toThrow('Unknown action')
    },
  )

  test('a player id that is a built in property is refused', async () => {
    const { engine } = setUp()

    const request = {
      ...base,
      bets: { constructor: 10n } as Record<string, bigint>,
    }

    await expect(engine.start(request)).rejects.toThrow('Invalid player id')
  })

  test('input is refused where none is expected', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)
    const request = { roundId, player: 'ann', action: 'wait', requestId: 'a', staked: 0n }

    await expect(engine.act({ ...request, input: { $bigint: 'x' } })).rejects.toThrow('no input')
    await expect(engine.act(request)).resolves.toBeDefined()
  })

  test('the player order of a retry does not matter', async () => {
    const { engine } = setUp()

    const first = await engine.start({
      ...base,
      bets: { ann: 10n, bob: 10n },
      staked: { ann: 10n, bob: 10n },
    })
    const second = await engine.start({
      ...base,
      bets: { bob: 10n, ann: 10n },
      staked: { bob: 10n, ann: 10n },
    })

    expect(second.roundId).toBe(first.roundId)
  })

  test('a requestId can not be reused for something else', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)
    await engine.act({ roundId, player: 'ann', action: 'wait', requestId: 'a', staked: 0n })

    const other = engine.act({ roundId, player: 'ann', action: 'win', requestId: 'a', staked: 0n })

    await expect(other).rejects.toThrow('different request')
  })
})

describe('game definitions', () => {
  test('refuses multipliers that are not whole numbers', () => {
    const game = testGame({ modes: { main: { costMultiplier: 1, maxWinMultiplier: 2.5 } } })

    expect(() => createEngine({ ...setUp().options, games: [game] })).toThrow('whole numbers')
  })

  test('refuses math it can not hash', () => {
    expect(() => mathHash(testGame({ math: new Map([['a', 1]]) }))).toThrow(TypeError)
  })

  test('keeps data that looks like the bigint marker', () => {
    const value = { $bigint: 'x', $$bigint: 2, amount: 3n }

    expect(decode(encode(value))).toEqual(value)
  })
})

describe('verification', () => {
  test('notices changed totals and missing steps', async () => {
    const { engine, storage, game } = setUp()
    const { roundId } = await engine.start(base)
    await engine.act({ roundId, player: 'ann', action: 'wait', requestId: 'a', staked: 0n })
    const record = (await storage.load(roundId))!
    const steps = await storage.steps(roundId)
    const { seed } = record.snapshot
    const changed = { ...record, snapshot: { ...record.snapshot, paid: { ann: 999n } } }

    expect(replay({ game, record, steps, seed })).toEqual({ valid: true })
    expect(replay({ game, record: changed, steps, seed }).valid).toBe(false)
    expect(replay({ game, record, steps: steps.slice(0, 1), seed }).valid).toBe(false)
  })

  test('checks the seeds against what the player saw', async () => {
    const { options, storage, game } = setUp()
    const engine = createEngine({ ...options, random: provablyFairSource(storage) })
    const before = await storage.commitment('ann')
    const { roundId } = await engine.start(base)
    await engine.act({ roundId, player: 'ann', action: 'win', requestId: 'a', staked: 0n })
    const record = (await storage.load(roundId))!
    const steps = await storage.steps(roundId)
    const rotation = await storage.rotate('ann', 'mine')
    if (rotation === 'round-open') {
      throw new Error('The round should be over')
    }
    const { revealedServerSeed, next } = rotation
    const verify = (clientSeed: string) => {
      const seen = { serverSeedHash: before.serverSeedHash, clientSeed }
      return verifyFairRound(game, record, steps, revealedServerSeed, seen)
    }

    expect(verify('client')).toEqual({ valid: true })
    expect(verify('other').valid).toBe(false)
    expect(next.serverSeedHash).toBe(before.nextServerSeedHash)
  })
})
