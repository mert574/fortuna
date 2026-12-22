import { describe, expect, test } from 'vitest'
import {
  compareGroups,
  componentsOf,
  groupRows,
  sampleError,
  setChance,
  tableStats,
} from '../src/index.ts'

// Payouts in millionths of a bet.
const row = (payout: number, weight: number, tags: string[] = [], observed = weight) => {
  return { payout, tags, weight, observed }
}
const rows = [
  row(0, 6000),
  row(500_000, 2000),
  row(3_000_000, 1000),
  row(4_000_000, 500),
  row(20_000_000, 400, ['freeSpins']),
  row(200_000_000, 100, ['freeSpins']),
]

describe('groupRows', () => {
  test('groups by component and band, base game first', () => {
    const groups = groupRows(rows)
    expect(groups.map((group) => [group.component, group.bandLabel, group.indices])).toEqual([
      ['Base game', 'No win', [0]],
      ['Base game', 'Under 1x', [1]],
      ['Base game', '2x to 5x', [2, 3]],
      ['freeSpins', '10x to 50x', [4]],
      ['freeSpins', '100x to 1000x', [5]],
    ])
  })

  test('splits the RTP between the groups', () => {
    const groups = groupRows(rows)
    const total = groups.reduce((sum, group) => sum + group.rtp, 0)
    expect(total).toBeCloseTo(tableStats(rows).rtp)
    expect(groups[2]?.chance).toBeCloseTo(0.15)
    expect(groups[2]?.rtp).toBeCloseTo(0.1 * 3 + 0.05 * 4)
  })

  test('bands by what the round returns for its cost', () => {
    const [group] = groupRows([row(50_000_000, 10)], 100)
    expect(group?.bandLabel).toBe('Under 1x')
  })

  test('adds up into components', () => {
    const [base, free] = componentsOf(groupRows(rows))
    expect(base?.chance).toBeCloseTo(0.95)
    expect(free?.chance).toBeCloseTo(0.05)
    expect(free?.rtp).toBeCloseTo(0.04 * 20 + 0.01 * 200)
  })
})

describe('setChance', () => {
  const chances = (weights: number[]) => {
    return tableStats(rows.map((entry, at) => ({ ...entry, weight: weights[at] ?? 0 }))).chances
  }

  test('gives the group the chance and keeps the others in proportion', () => {
    const before = chances(rows.map((entry) => entry.weight))
    const after = chances(setChance(rows, [2, 3], 0.3))
    expect((after[2] ?? 0) + (after[3] ?? 0)).toBeCloseTo(0.3, 6)
    expect((after[2] ?? 0) / (after[3] ?? 1)).toBeCloseTo((before[2] ?? 0) / (before[3] ?? 1), 4)
    expect((after[0] ?? 0) / (after[1] ?? 1)).toBeCloseTo((before[0] ?? 0) / (before[1] ?? 1), 4)
    expect(after.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1)
  })

  test('takes nothing from locked rows', () => {
    const before = chances(rows.map((entry) => entry.weight))
    const after = chances(setChance(rows, [2, 3], 0.3, new Set([0])))
    expect(after[0]).toBeCloseTo(before[0] as number, 6)
    expect(after.reduce((sum, chance) => sum + chance, 0)).toBeCloseTo(1)
  })

  test('stops at what the locked rows leave', () => {
    const after = chances(setChance(rows, [2, 3], 0.99, new Set([0])))
    expect((after[2] ?? 0) + (after[3] ?? 0)).toBeCloseTo(0.4, 5)
  })

  test('refuses when everything else is locked, or there is nothing to scale', () => {
    expect(() => setChance(rows, [2], 0.5, new Set([0, 1, 3, 4, 5]))).toThrow(/locked/)
    expect(() => setChance([row(0, 10), row(1, 0)], [1], 0.5)).toThrow(/no weight/)
  })

  test('turns a group off at zero and keeps other weights whole', () => {
    const weights = setChance(rows, [5], 0)
    expect(weights[5]).toBe(0)
    expect(weights.every((weight) => Number.isInteger(weight))).toBe(true)
  })
})

describe('sampleError', () => {
  test('gives the build RTP, its margin and the rows seen once', () => {
    const sample = [row(0, 900), row(2_000_000, 99), row(100_000_000, 1)]
    const error = sampleError(sample)
    expect(error.rounds).toBe(1000)
    expect(error.rtp).toBeCloseTo(0.198 + 0.1)
    expect(error.margin).toBeGreaterThan(0)
    expect(error.thinRows).toBe(1)
    expect(error.thinShare).toBeCloseTo(0.1 / 0.298, 4)
  })

  test('does not move when weights are edited', () => {
    const edited = rows.map((entry) => ({ ...entry, weight: entry.weight * 3 }))
    expect(sampleError(edited)).toEqual(sampleError(rows))
  })
})

describe('compareGroups', () => {
  test('gives what each group gained or lost', () => {
    const before = groupRows(rows)
    const edited = rows.map((entry, at) => (at === 5 ? { ...entry, weight: 0 } : entry))
    const changes = compareGroups(groupRows(edited), before)
    const gone = before.find((group) => group.bandLabel === '100x to 1000x')
    expect(changes.get(gone?.key ?? '')?.chance).toBeCloseTo(-0.01)
    expect(changes.get(gone?.key ?? '')?.rtp).toBeCloseTo(-2)
  })
})
