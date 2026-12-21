import { describe, expect, test } from 'vitest'
import {
  createEngine,
  decode,
  encode,
  gameBuilder,
  localSource,
  mathHash,
  memoryStorage,
  memoryWallet,
  ratio,
  replay,
  verifyFairRound,
  provablyFairSource,
} from '../src/index.ts'
import type { Debit, GameOverrides, TestTypes } from './types.ts'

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

const START = 1_000_000n
const base = { gameId: 'test', requestId: 'r', bets: { ann: 10n }, currency: 'EUR' }

function setUp() {
  const game = testGame()
  const storage = memoryStorage()
  const wallet = memoryWallet({ ann: START, bob: START })
  const options = { games: [game], storage, wallet, random: localSource }
  return { game, storage, wallet, options, engine: createEngine(options) }
}

// A wallet whose debit waits until the test releases it.
function held(debit: Debit) {
  const waiting: (() => void)[] = []
  return {
    release: () => waiting.splice(0).forEach((go) => go()),
    debit: async (...args: Parameters<Debit>) => {
      await new Promise<void>((resolve) => waiting.push(resolve))
      return debit(...args)
    },
  }
}

const tick = () => new Promise((resolve) => setTimeout(resolve, 10))

describe('money', () => {
  test('a retry with a bigger bet is refused', async () => {
    const { options, wallet } = setUp()
    let timesOut = true
    const debit: Debit = async (transaction) => {
      const result = await wallet.debit(transaction)
      if (timesOut) {
        timesOut = false
        throw new Error('timeout')
      }
      return result
    }
    const engine = createEngine({ ...options, wallet: { ...wallet, debit } })

    await expect(engine.start(base)).rejects.toThrow('timeout')

    await expect(engine.start({ ...base, bets: { ann: 100_000n } })).rejects.toThrow('different')
    await engine.recover(-1000)
    expect(wallet.balance('ann')).toBe(START)
  })

  test('a debit that lands after recover is not kept', async () => {
    const { options, wallet } = setUp()
    const slow = held(wallet.debit)
    const engine = createEngine({ ...options, wallet: { ...wallet, debit: slow.debit } })
    const starting = engine.start(base).catch((error: Error) => error.message)
    await tick()

    await engine.recover(-1000)
    slow.release()

    expect(await starting).toContain('rejected')
    await engine.recover(-1000)
    expect(wallet.balance('ann')).toBe(START)
  })

  test('one twin being rejected does not cost the player', async () => {
    const { options, wallet, engine } = setUp()
    const { roundId } = await engine.start(base)
    const rejecting = held(async () => 'rejected')
    const working = held(wallet.debit)
    const request = { roundId, player: 'ann', action: 'raise', requestId: 'a' }
    const first = createEngine({ ...options, wallet: { ...wallet, debit: rejecting.debit } })
    const second = createEngine({ ...options, wallet: { ...wallet, debit: working.debit } })
    const results = [first.act(request), second.act(request)].map((result) => result.catch(String))
    await tick()

    rejecting.release()
    await results[0]
    working.release()
    await results[1]
    await engine.recover(-1000)

    expect(wallet.balance('ann')).toBe(START - 10n)
  })

  test('a payout that keeps failing does not block others', async () => {
    const { options, wallet } = setUp()
    const credit: typeof wallet.credit = async (transaction) => {
      if (transaction.player === 'bob') {
        throw new Error('down')
      }
      return wallet.credit(transaction)
    }
    const engine = createEngine({ ...options, wallet: { ...wallet, credit } })

    for (const player of ['bob', 'ann']) {
      const { roundId } = await engine.start({ ...base, bets: { [player]: 10n } })
      await engine.act({ roundId, player, action: 'win', requestId: 'a' })
    }

    await expect(engine.recover(1000)).resolves.toBeUndefined()
    expect(wallet.balance('ann')).toBe(START + 10n)
  })
})

describe('hostile requests', () => {
  test.each(['constructor', 'toString', '__proto__'])(
    '%s is not a mode or action',
    async (name) => {
      const { engine } = setUp()

      await expect(engine.start({ ...base, mode: name })).rejects.toThrow('Unknown mode')
      const { roundId } = await engine.start(base)
      const action = { roundId, player: 'ann', action: name, requestId: 'a' }
      await expect(engine.act(action)).rejects.toThrow('Unknown action')
    },
  )

  test('a player id that is a built in property is refused', async () => {
    const { engine } = setUp()

    const request = { ...base, bets: { constructor: 10n } as Record<string, bigint> }

    await expect(engine.start(request)).rejects.toThrow('Invalid player id')
  })

  test('input is refused where none is expected', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)
    const request = { roundId, player: 'ann', action: 'wait', requestId: 'a' }

    await expect(engine.act({ ...request, input: { $bigint: 'x' } })).rejects.toThrow('no input')
    await expect(engine.act(request)).resolves.toBeDefined()
  })

  test('the player order of a retry does not matter', async () => {
    const { engine, wallet } = setUp()

    const first = await engine.start({ ...base, bets: { ann: 10n, bob: 10n } })
    const second = await engine.start({ ...base, bets: { bob: 10n, ann: 10n } })

    expect(second.roundId).toBe(first.roundId)
    expect(wallet.balance('bob')).toBe(START - 10n)
  })

  test('a requestId can not be reused for something else', async () => {
    const { engine } = setUp()
    const { roundId } = await engine.start(base)
    await engine.act({ roundId, player: 'ann', action: 'wait', requestId: 'a' })

    const other = engine.act({ roundId, player: 'ann', action: 'win', requestId: 'a' })

    await expect(other).rejects.toThrow('different request')
  })
})

describe('recovery', () => {
  test('two instances do not send the same payout', async () => {
    const { options, wallet, storage } = setUp()
    let now = 0
    let isDown = true
    let sent = 0
    const credit: typeof wallet.credit = async (transaction) => {
      if (isDown) {
        throw new Error('down')
      }
      sent++
      return wallet.credit(transaction)
    }
    const shared = { ...options, storage, clock: () => now, wallet: { ...wallet, credit } }
    const engine = createEngine(shared)
    const { roundId } = await engine.start(base)
    await engine.act({ roundId, player: 'ann', action: 'win', requestId: 'a' })

    isDown = false
    now = 60_000
    await Promise.all([engine.recover(1000), createEngine(shared).recover(1000)])

    expect(sent).toBe(1)
    expect(wallet.balance('ann')).toBe(START + 10n)
  })

  test('old abandoned intents are forgotten and still can not be charged', async () => {
    const { options, wallet } = setUp()
    let now = 0
    const slow = held(wallet.debit)
    const clock = () => now
    const engine = createEngine({ ...options, clock, wallet: { ...wallet, debit: slow.debit } })
    const starting = engine.start(base).catch(String)
    await tick()
    now = 60_000
    await engine.recover(1000)
    slow.release()
    await starting

    now = 100_000_000
    await engine.recover(1000)

    await expect(createEngine({ ...options, clock }).start(base)).rejects.toThrow('rejected')
    expect(wallet.balance('ann')).toBe(START)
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
    await engine.act({ roundId, player: 'ann', action: 'wait', requestId: 'a' })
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
    await engine.act({ roundId, player: 'ann', action: 'win', requestId: 'a' })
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
