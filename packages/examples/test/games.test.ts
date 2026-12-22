import {
  type Commit,
  createEngine,
  localSource,
  memoryStorage,
  memoryOperator,
  provablyFairSource,
  replay,
  type RoundView,
  type Storage,
  verifyFairRound,
} from '@fortuna/core'
import { describe, expect, test } from 'vitest'
import { blackjack } from '../src/blackjack/game.ts'
import type { BlackjackPublic } from '../src/blackjack/types.ts'
import { dice } from '../src/dice/game.ts'
import { cascade, evaluateWays } from '../src/kits/reels.ts'
import { mines } from '../src/mines/game.ts'
import { slot } from '../src/slot/game.ts'
import { slotMath } from '../src/slot/math.ts'
import type { SlotPublic } from '../src/slot/types.ts'
import type { MinesSecret } from '../src/mines/types.ts'

const START_BALANCE = 1_000_000n
const BET = 100n

function setUp() {
  const storage = memoryStorage()
  const options = {
    games: [dice, mines, blackjack],
    storage,
    random: provablyFairSource(storage),
  }
  const engine = memoryOperator(createEngine(options), { ann: START_BALANCE })
  return { storage, wallet: engine, options, engine }
}

function request(gameId: string, input?: unknown) {
  return { gameId, input, requestId: crypto.randomUUID(), bets: { ann: BET }, currency: 'EUR' }
}

describe('dice', () => {
  test('pays according to the roll', async () => {
    const { engine, wallet } = setUp()

    const round = await engine.start(request('dice', { rollUnder: 50 }))
    const { roll } = round.public as { roll: number }
    const expected = roll < 50 ? START_BALANCE - BET + 180n : START_BALANCE - BET

    expect(round.status).toBe('ended')
    expect(wallet.balance('ann')).toBe(expected)
  })

  test('rejects bad input without taking money', async () => {
    const { engine, wallet } = setUp()

    await expect(engine.start(request('dice', { rollUnder: 200 }))).rejects.toThrow('Invalid input')
    expect(wallet.balance('ann')).toBe(START_BALANCE)
  })
})

describe('mines', () => {
  test('can be played across instances, replayed and verified', async () => {
    const { engine, options, storage } = setUp()
    const { roundId } = await engine.start(request('mines', { mineCount: 1 }))
    const other = memoryOperator(createEngine(options), { ann: START_BALANCE })

    await engine.act({ roundId, player: 'ann', action: 'open', input: { tile: 0 }, requestId: 'a' })
    const view = await other.view(roundId, 'ann')
    if (view.status === 'open') {
      await other.act({ roundId, player: 'ann', action: 'cashOut', requestId: 'b' })
    }

    const record = (await storage.load(roundId))!
    const steps = await storage.steps(roundId)
    const rotation = await storage.rotate('ann', 'next')
    const serverSeed = rotation === 'round-open' ? '' : rotation.revealedServerSeed

    expect(record.status).toBe('ended')
    expect(verifyFairRound(mines, record, steps, serverSeed)).toEqual({ valid: true })
    expect(verifyFairRound(mines, record, steps, 'wrong').valid).toBe(false)
  })

  test('does not reveal mines while the round is open', async () => {
    const { engine } = setUp()

    const round = await engine.start(request('mines', { mineCount: 3 }))

    expect(JSON.stringify(round.public)).not.toContain('mine')
    expect(round.events).toEqual([])
  })
})

test('a request that lost every race can be sent again', async () => {
  const storage = memoryStorage()
  let isBusy = false
  const busyStorage = {
    ...storage,
    commit: async (change: Commit) => (isBusy ? 'conflict' : storage.commit(change)),
  } satisfies Storage
  const engine = memoryOperator(
    createEngine({ games: [blackjack], storage: busyStorage, random: localSource }),
    { ann: START_BALANCE },
  )
  const wallet = engine
  let view = await engine.start(request('blackjack'))
  while (view.status !== 'open') {
    view = await engine.start(request('blackjack'))
  }
  const balanceBefore = wallet.balance('ann')
  const double = { roundId: view.roundId, player: 'ann', action: 'double', requestId: 'double' }

  isBusy = true
  await expect(engine.act(double)).rejects.toThrow('Try again')
  isBusy = false
  const retried = await engine.act(double)

  expect(retried.status).toBe('ended')
  const paid = retried.payouts['ann'] ?? 0n
  expect(wallet.balance('ann')).toBe(balanceBefore - BET + paid)
})

describe('blackjack', () => {
  test('plays many rounds that all replay', async () => {
    const storage = memoryStorage()
    const engine = memoryOperator(
      createEngine({ games: [blackjack], storage, random: localSource }),
      { ann: START_BALANCE },
    )
    let paid = 0n
    let staked = 0n

    for (let index = 0; index < 100; index++) {
      let view = await engine.start(request('blackjack'))
      const { roundId } = view
      if (view.status === 'open') {
        const action = { roundId, player: 'ann', action: 'double', requestId: 'double' }
        view = await engine.act(action)
      }
      const record = (await storage.load(roundId))!
      const steps = await storage.steps(roundId)
      paid += record.snapshot.paid['ann'] ?? 0n
      staked += record.snapshot.staked['ann'] ?? 0n

      expect(view.status).toBe('ended')
      expect(replay({ game: blackjack, record, steps, seed: record.snapshot.seed })).toEqual({
        valid: true,
      })
    }

    expect(engine.balance('ann')).toBe(START_BALANCE - staked + paid)
  })

  test('notices a changed record', async () => {
    const { engine, storage } = setUp()
    const { roundId } = await engine.start(request('blackjack'))
    const record = (await storage.load(roundId))!
    const [first, ...rest] = await storage.steps(roundId)
    const changed = [{ ...first!, payouts: { ann: 999_999n } }, ...rest]

    const result = replay({ game: blackjack, record, steps: changed, seed: record.snapshot.seed })

    expect(result.valid).toBe(false)
  })
})

function firstHand(view: RoundView) {
  return (view.public as BlackjackPublic).hands[0]!.cards
}

test('blackjack only splits a pair that has not been hit', async () => {
  const { engine } = setUp()
  let checked = false

  for (let index = 0; index < 500 && !checked; index++) {
    let view = await engine.start(request('blackjack'))
    const [first, second] = firstHand(view)
    if (view.status !== 'open' || first!.rank !== second!.rank) {
      continue
    }
    const action = { roundId: view.roundId, player: 'ann' }
    view = await engine.act({ ...action, action: 'hit', requestId: 'hit' })
    if (view.status !== 'open') {
      continue
    }
    const split = engine.act({ ...action, action: 'split', requestId: 'split' })
    await expect(split).rejects.toThrow('not allowed')
    checked = true
  }

  expect(checked).toBe(true)
})

test('mines cashes out when nothing is left to win', async () => {
  const { engine, storage } = setUp()
  const { roundId } = await engine.start(request('mines', { mineCount: 24 }))
  const { mineTiles } = (await storage.load(roundId))!.snapshot.state.secret as MinesSecret
  const tile = [...Array(25).keys()].find((index) => !mineTiles.includes(index))!

  const view = await engine.act({
    roundId,
    player: 'ann',
    action: 'open',
    input: { tile },
    requestId: 'a',
  })

  expect(view.status).toBe('ended')
  expect(view.payouts['ann']).toBe(2250n)
})

describe('reels', () => {
  const board = [
    ['A', 'B', 'A'],
    ['WILD', 'C', 'C'],
    ['A', 'D', 'D'],
    ['B', 'B', 'B'],
  ]

  test('pays each way from the left, with wilds', () => {
    const win = evaluateWays(board, { A: { 3: 10 } })

    expect(win.totalHundredths).toBe(20n)
    expect(win.positions).toHaveLength(4)
  })

  test('drops the winners and fills the top', () => {
    const rng = {
      intBelow: () => 0,
      pickWeighted: () => 0,
      shuffle: <Item>(items: readonly Item[]) => [...items],
      choose: <Item>(items: readonly Item[]) => [...items],
    }
    const strips = board.map(() => ['F'])

    const next = cascade(rng, board, evaluateWays(board, { A: { 3: 10 } }), strips)

    expect(next[0]).toEqual(['F', 'F', 'B'])
    expect(next[1]).toEqual(['F', 'C', 'C'])
    expect(next[3]).toEqual(['B', 'B', 'B'])
  })
})

describe('slot board size', () => {
  test('takes the number of rows from the math', async () => {
    const { options } = setUp()
    const shorter = { ...slot, math: { ...slotMath, rows: 3 } }
    const engine = memoryOperator(createEngine({ ...options, games: [shorter] }), {
      ann: START_BALANCE,
    })

    const round = await engine.start({ ...request('slots'), mode: 'base' })

    expect((round.public as SlotPublic).board[0]).toHaveLength(3)
  })
})
