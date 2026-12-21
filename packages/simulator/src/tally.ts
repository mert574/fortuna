import type { Bucket, PlayedRound, Stats, Tally } from './types.ts'

const Z_95 = 1.96

const BUCKETS = [
  { label: 'no win', holds: (multiple: number) => multiple === 0 },
  { label: 'under 1x', holds: (multiple: number) => multiple < 1 },
  { label: 'money back', holds: (multiple: number) => multiple === 1 },
  { label: '1x to 2x', holds: (multiple: number) => multiple < 2 },
  { label: '2x to 5x', holds: (multiple: number) => multiple < 5 },
  { label: '5x to 10x', holds: (multiple: number) => multiple < 10 },
  { label: '10x to 50x', holds: (multiple: number) => multiple < 50 },
  { label: '50x to 100x', holds: (multiple: number) => multiple < 100 },
  { label: '100x to 1000x', holds: (multiple: number) => multiple < 1000 },
  { label: '1000x and up', holds: () => true },
]

export function emptyTally(): Tally {
  return {
    rounds: 0,
    weight: 0,
    hits: 0,
    maxWinHits: 0,
    maxMultiple: 0,
    paid: 0,
    staked: 0,
    paidSquared: 0,
    stakedSquared: 0,
    paidTimesStaked: 0,
    returns: 0,
    returnsSquared: 0,
    buckets: BUCKETS.map(() => 0),
  }
}

/** The weight is 1 for a simulated round and its probability for an exact one. */
export function addRound(
  tally: Tally,
  round: PlayedRound,
  bet: bigint,
  cost: number,
  weight = 1,
): void {
  const paid = Number(round.paid) / Number(bet)
  const staked = Number(round.staked) / Number(bet)
  const returned = paid / cost
  tally.rounds++
  tally.weight += weight
  if (paid > 0) {
    tally.hits += weight
  }
  if (round.reachedMaxWin) {
    tally.maxWinHits += weight
  }
  tally.maxMultiple = Math.max(tally.maxMultiple, paid)
  tally.paid += weight * paid
  tally.staked += weight * staked
  tally.paidSquared += weight * paid * paid
  tally.stakedSquared += weight * staked * staked
  tally.paidTimesStaked += weight * paid * staked
  tally.returns += weight * returned
  tally.returnsSquared += weight * returned * returned
  const bucket = BUCKETS.findIndex((candidate) => candidate.holds(paid))
  tally.buckets[bucket] = (tally.buckets[bucket] ?? 0) + weight
}

export function mergeTallies(tallies: readonly Tally[]): Tally {
  const total = emptyTally()
  for (const tally of tallies) {
    total.rounds += tally.rounds
    total.weight += tally.weight
    total.hits += tally.hits
    total.maxWinHits += tally.maxWinHits
    total.maxMultiple = Math.max(total.maxMultiple, tally.maxMultiple)
    total.paid += tally.paid
    total.staked += tally.staked
    total.paidSquared += tally.paidSquared
    total.stakedSquared += tally.stakedSquared
    total.paidTimesStaked += tally.paidTimesStaked
    total.returns += tally.returns
    total.returnsSquared += tally.returnsSquared
    total.buckets = total.buckets.map((value, index) => value + (tally.buckets[index] ?? 0))
  }
  return total
}

export function summarize(tally: Tally, isExact: boolean): Stats {
  const { weight, rounds } = tally
  const rtp = tally.paid / tally.staked
  const meanReturn = tally.returns / weight
  const variance = Math.max(tally.returnsSquared / weight - meanReturn ** 2, 0)
  const hitRate = tally.hits / weight
  const buckets: Bucket[] = BUCKETS.map(({ label }, index) => {
    return { label, share: (tally.buckets[index] ?? 0) / weight }
  })
  const stats: Stats = {
    rounds,
    rtp,
    volatility: Math.sqrt(variance),
    hitRate,
    maxWinMultiple: tally.maxMultiple,
    maxWinRate: tally.maxWinHits / weight,
    buckets,
  }
  if (!isExact) {
    stats.rtpMargin = rtpMargin(tally, rtp)
    stats.hitRateMargin = Z_95 * Math.sqrt((hitRate * (1 - hitRate)) / rounds)
  }
  return stats
}

// Stakes differ between rounds (doubles, splits), so this is the error of a ratio of two means.
function rtpMargin(tally: Tally, rtp: number): number {
  const { weight, rounds } = tally
  const spread =
    tally.paidSquared - 2 * rtp * tally.paidTimesStaked + rtp ** 2 * tally.stakedSquared
  const meanStaked = tally.staked / weight
  return (Z_95 * Math.sqrt(Math.max(spread / weight, 0) / rounds)) / meanStaked
}
