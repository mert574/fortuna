import { fileURLToPath } from 'node:url'
import { createEngine, memoryOperator, memoryStorage, sha256 } from '@fortuna/core'
import { playRound, WordRng } from '@fortuna/core/simulation'
import { afterAll, describe, expect, test } from 'vitest'
import { blackjack } from '../../examples/src/blackjack/game.ts'
import { dice } from '../../examples/src/dice/game.ts'
import { mines } from '../../examples/src/mines/game.ts'
import { roulette } from '../../examples/src/roulette/game.ts'
import { slot } from '../../examples/src/slot/game.ts'
import { createSimulator } from '../src/index.ts'
import { calculateExact, playScenario, simulateChunk } from '../src/play.ts'
import { FastRng } from '../src/rng.ts'
import { summarize } from '../src/tally.ts'
import type { RunRequest } from '../src/types.ts'
import { SeededRng } from '../../core/src/random.ts'

const games = [dice, mines, blackjack, roulette, slot]
const modulePath = fileURLToPath(new URL('../../examples/src/dashboard.ts', import.meta.url))

const diceRun: RunRequest = {
  method: 'simulate',
  gameId: 'dice',
  mode: 'main',
  input: { rollUnder: 50 },
}

function minesRun(mineCount: number): RunRequest {
  return {
    method: 'exact',
    gameId: 'mines',
    mode: 'main',
    input: { mineCount },
    strategy: 'openThreeTiles',
  }
}

describe('playRound', () => {
  test('gives the same result as the engine for the same seed', async () => {
    const seed = sha256('same')
    const engine = memoryOperator(
      createEngine({
        games: [blackjack],
        storage: memoryStorage(),
        random: async () => ({ seed: Buffer.from(seed, 'hex') }),
      }),
      { player: 1000n },
    )
    let view = await engine.start({
      gameId: 'blackjack',
      requestId: 'start',
      bets: { player: 100n },
      currency: 'EUR',
    })
    let step = 0
    let paid = view.payouts.player ?? 0n
    while (view.status === 'open') {
      const move = blackjack.strategies!.standOn17!({
        public: view.public as never,
        private: undefined,
      })
      view = await engine.act({
        roundId: view.roundId,
        requestId: `step-${step++}`,
        player: 'player',
        action: move.action,
      })
      paid += view.payouts.player ?? 0n
    }

    const played = playRound(blackjack, {
      mode: 'main',
      input: undefined,
      bet: 100n,
      strategy: 'standOn17',
      rng: new SeededRng(seed),
    })

    expect(played.paid).toBe(paid)
    expect(played.snapshot.state.public).toEqual(view.public)
  })

  test('needs a strategy for games with actions', () => {
    const request = { mode: 'main', input: undefined, bet: 100n, rng: new FastRng('x') }
    expect(() => playRound(blackjack, request)).toThrow('needs a strategy')
  })
})

describe('exact', () => {
  test('finds the RTP of dice', () => {
    const stats = summarize(calculateExact(games, { ...diceRun, method: 'exact' }).tally, true)

    expect(stats.rtp).toBeCloseTo(0.9, 6)
    expect(stats.hitRate).toBeCloseTo(0.5, 6)
    expect(stats.rtpMargin).toBeUndefined()
  })

  test('finds the RTP of mines', () => {
    const { tally } = calculateExact(games, minesRun(3))

    expect(tally.rounds).toBe(2300)
    expect(summarize(tally, true).rtp).toBeCloseTo(0.9, 5)
  })

  test.each(['red', 'black', 'green'])('finds the RTP of roulette on %s', (color) => {
    const request = { method: 'exact', gameId: 'roulette', mode: 'main', input: { color } } as const

    const { tally } = calculateExact(games, request)

    expect(tally.rounds).toBe(1500)
    expect(summarize(tally, true).rtp).toBeCloseTo(0.9, 5)
  })

  test('refuses games with too many outcomes', () => {
    const request = { ...diceRun, gameId: 'blackjack', input: undefined, strategy: 'standOn17' }
    expect(() => calculateExact(games, request)).toThrow('more than')
  })

  test('uses changed math', () => {
    const request = { ...diceRun, method: 'exact' as const, mathJson: '{"rtpPercent":80}' }

    expect(summarize(calculateExact(games, request).tally, true).rtp).toBeCloseTo(0.8, 6)
  })
})

test('simulated results are within the error margin of the exact ones', () => {
  const stats = summarize(simulateChunk(games, diceRun, 'fixed', 200_000).tally, false)

  expect(Math.abs(stats.rtp - 0.9)).toBeLessThan(stats.rtpMargin! * 2)
  expect(stats.rtpMargin).toBeLessThan(0.01)
})

test('choose picks distinct items and keeps their order', () => {
  class Counting extends WordRng {
    protected nextWord() {
      return 0
    }
  }
  expect(new Counting().choose(['a', 'b', 'c', 'd'], 2)).toEqual(['a', 'b'])
  const chosen = new FastRng('y').choose([1, 2, 3, 4, 5], 5)
  expect(chosen).toEqual([1, 2, 3, 4, 5])
})

test('every example game can draw its round', async () => {
  const { visuals } = await import('../../examples/src/dashboard.ts')
  const requests = [
    { gameId: 'dice', input: { rollUnder: 50 } },
    { gameId: 'mines', input: { mineCount: 3 }, strategy: 'openThreeTiles' },
    { gameId: 'blackjack', strategy: 'standOn17' },
    { gameId: 'roulette', input: { color: 'green' } },
    { gameId: 'slots', mode: 'bonusBuy' },
  ]

  for (const request of requests) {
    const played = playScenario(games, { mode: 'main', ...request }, visuals)
    expect(played.blocks.length).toBeGreaterThan(0)
  }
})

test('a forced draw decides the roll', () => {
  const request = { gameId: 'dice', mode: 'main', input: { rollUnder: 50 }, forcedDraws: [0] }

  const played = playScenario(games, request)

  expect(played.movesJson).toContain('"roll":0')
  expect(played.paid).toBe('1800000')
})

describe('background runs', () => {
  const simulator = createSimulator({ modulePath, threads: 2 })
  afterAll(() => simulator.close())

  test('lists the games of the module', async () => {
    const listed = await simulator.games()

    expect(listed.map((game) => game.id)).toEqual([
      'dice',
      'mines',
      'blackjack',
      'roulette',
      'slots',
    ])
    expect(listed[1]?.strategies).toContain('openThreeTiles')
  })

  test('reports progress and repeats with the same seed', async () => {
    const request = { ...diceRun, rounds: 50_000, seed: 'repeat' }

    const first = await simulator.wait(simulator.start(request).id)
    const second = await simulator.wait(simulator.start(request).id)

    expect(first.status).toBe('done')
    expect(first.completedRounds).toBe(50_000)
    expect(second.stats).toEqual(first.stats)
  })

  test('can be cancelled', async () => {
    const run = simulator.start({ ...diceRun, rounds: 100_000_000 })

    simulator.cancel(run.id)

    expect((await simulator.wait(run.id)).status).toBe('cancelled')
  })

  test('reports why a run failed', async () => {
    const run = simulator.start({ ...diceRun, input: { rollUnder: 500 }, rounds: 10 })

    const finished = await simulator.wait(run.id)

    expect(finished.status).toBe('failed')
    expect(finished.error).toContain('Invalid input')
  })
})
