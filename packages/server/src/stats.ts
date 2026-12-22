import type { FinishedRound, ModeStats, StatsReport, Tally } from './types.ts'

const DEFAULT_WINDOW = 1000

interface Counters {
  gameId: string
  mode: string
  currency: string
  rounds: number
  wins: number
  staked: bigint
  paid: bigint
  returns: number[]
  tags: Map<string, Tally>
}

export interface Drift {
  rounds: number
  rtp: number
  stdError: number
}

export interface Stats {
  record(round: FinishedRound): void
  drift(round: FinishedRound): Drift | undefined
  report(openRounds: number): StatsReport
}

function keyOf(round: Pick<FinishedRound, 'gameId' | 'mode' | 'currency'>): string {
  return JSON.stringify([round.gameId, round.mode, round.currency])
}

function mean(values: readonly number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / (values.length || 1)
}

function standardError(values: readonly number[]): number {
  const average = mean(values)
  const variance = mean(values.map((value) => (value - average) ** 2))
  return Math.sqrt(variance / (values.length || 1))
}

export function createStats(
  expectedRtp: (gameId: string, mode: string) => number | undefined,
  windowRounds = DEFAULT_WINDOW,
  clock: () => number = Date.now,
): Stats {
  const since = clock()
  const counters = new Map<string, Counters>()

  function countersOf(round: FinishedRound): Counters {
    const key = keyOf(round)
    const found = counters.get(key)
    if (found) {
      return found
    }
    const { gameId, mode, currency } = round
    const created = {
      gameId,
      mode,
      currency,
      rounds: 0,
      wins: 0,
      staked: 0n,
      paid: 0n,
      returns: [],
      tags: new Map(),
    }
    counters.set(key, created)
    return created
  }

  function modeStats(item: Counters): ModeStats {
    return {
      gameId: item.gameId,
      mode: item.mode,
      currency: item.currency,
      rounds: item.rounds,
      staked: item.staked,
      paid: item.paid,
      rtp: item.staked > 0n ? Number(item.paid) / Number(item.staked) : 0,
      hitRate: item.rounds > 0 ? item.wins / item.rounds : 0,
      windowRounds: item.returns.length,
      windowRtp: mean(item.returns),
      expectedRtp: expectedRtp(item.gameId, item.mode) ?? 0,
      tags: [...item.tags.values()],
    }
  }

  return {
    record(round) {
      const item = countersOf(round)
      item.rounds += 1
      item.wins += round.paid > 0n ? 1 : 0
      item.staked += round.staked
      item.paid += round.paid
      item.returns.push(round.staked > 0n ? Number(round.paid) / Number(round.staked) : 0)
      item.returns.splice(0, Math.max(0, item.returns.length - windowRounds))
      for (const name of round.tags) {
        const tally = item.tags.get(name) ?? { name, rounds: 0, paid: 0n }
        tally.rounds += 1
        tally.paid += round.paid
        item.tags.set(name, tally)
      }
    },
    drift(round) {
      const item = countersOf(round)
      if (item.returns.length < windowRounds) {
        return undefined
      }
      return {
        rounds: item.returns.length,
        rtp: mean(item.returns),
        stdError: standardError(item.returns),
      }
    },
    report: (openRounds) => ({
      since,
      openRounds,
      modes: [...counters.values()].map(modeStats),
    }),
  }
}
