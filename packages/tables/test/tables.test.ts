import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import type { OutcomeTable } from '@fortuna/core'
import { afterAll, describe, expect, test } from 'vitest'
import { solveSetting, solveWeights, tableStats } from '../src/index.ts'
import { fileTableStore } from '../src/store.ts'

// Payouts in millionths of a bet: no win, 2x, 10x and 100x.
const table: OutcomeTable = {
  gameId: 'game',
  mode: 'main',
  mathHash: 'hash',
  rows: [
    { payout: 0, tags: [], weight: 7000, observed: 7000, stories: [[0]] },
    { payout: 2_000_000, tags: [], weight: 2500, observed: 2500, stories: [[1]] },
    { payout: 10_000_000, tags: [], weight: 450, observed: 450, stories: [[2]] },
    { payout: 100_000_000, tags: [], weight: 50, observed: 50, stories: [[3]] },
  ],
}

describe('tableStats', () => {
  test('gives RTP, hit rate and volatility', () => {
    const stats = tableStats(table.rows)
    // 0.25 * 2 + 0.045 * 10 + 0.005 * 100
    expect(stats.rtp).toBeCloseTo(0.5 + 0.45 + 0.5)
    expect(stats.hitRate).toBeCloseTo(0.3)
    expect(stats.maxPayout).toBe(100)
    expect(stats.volatility).toBeCloseTo(
      Math.sqrt(0.25 * 4 + 0.045 * 100 + 0.005 * 10_000 - stats.rtp ** 2),
    )
  })

  test('divides by what the round costs', () => {
    expect(tableStats(table.rows, 10).rtp).toBeCloseTo(0.145)
  })
})

describe('solveWeights', () => {
  test.each([0.5, 0.9, 0.96, 1.2])('reaches a target of %s', (targetRtp) => {
    const { weights, rtp } = solveWeights(table.rows, { targetRtp })
    expect(rtp).toBeCloseTo(targetRtp, 4)
    expect(weights).toHaveLength(table.rows.length)
    expect(weights.every((weight) => weight >= 1)).toBe(true)
    expect(weights.reduce((sum, weight) => sum + weight, 0)).toBeLessThanOrEqual(2 ** 32)
  })

  test('is the same every time', () => {
    const first = solveWeights(table.rows, { targetRtp: 0.9 })
    expect(solveWeights(table.rows, { targetRtp: 0.9 })).toEqual(first)
  })

  test('keeps the chance of locked rows', () => {
    const before = tableStats(table.rows).chances
    const { weights } = solveWeights(table.rows, { targetRtp: 1, locked: [3] })
    const after = tableStats(table.rows.map((row, at) => ({ ...row, weight: weights[at] ?? 0 })))
    expect(after.chances[3]).toBeCloseTo(before[3] as number, 6)
    // The target is below what the table pays now, so no win becomes more likely.
    expect(after.chances[0]).toBeGreaterThan(before[0] as number)
  })

  test('keeps rows without weight at zero', () => {
    const rows = table.rows.map((row, at) => (at === 2 ? { ...row, weight: 0 } : row))
    expect(solveWeights(rows, { targetRtp: 0.9 }).weights[2]).toBe(0)
  })

  test('says what is reachable when the target is not', () => {
    expect(() => solveWeights(table.rows, { targetRtp: 500 })).toThrow(/can't be reached/)
    expect(() => solveWeights(table.rows, { targetRtp: 0.5, locked: [0, 1, 2, 3] })).toThrow(
      /locked/,
    )
  })

  test('does not change the rows it was given', () => {
    const copy = structuredClone(table)
    solveWeights(table.rows, { targetRtp: 0.9 })
    expect(table).toEqual(copy)
  })
})

describe('solveSetting', () => {
  test('finds the value that gives the target', async () => {
    const { value, rtp } = await solveSetting({
      targetRtp: 0.9,
      low: 0,
      high: 10,
      measure: (scale) => scale * 0.45,
      tolerance: 1e-9,
    })
    expect(value).toBeCloseTo(2, 6)
    expect(rtp).toBeCloseTo(0.9, 6)
  })

  test('refuses a target outside the range', async () => {
    const attempt = solveSetting({ targetRtp: 9, low: 0, high: 1, measure: (value) => value })
    await expect(attempt).rejects.toThrow(/can't be reached/)
  })
})

describe('fileTableStore', () => {
  let directory: string | undefined
  afterAll(async () => {
    if (directory) {
      await rm(directory, { recursive: true })
    }
  })

  test('numbers versions, keeps old ones and serves the latest as live', async () => {
    directory = await mkdtemp(join(tmpdir(), 'fortuna-tables-'))
    const store = fileTableStore(directory, () => 1000)
    expect(await store.live()).toEqual([])

    const first = await store.publish(table, 'first')
    const changed = {
      ...table,
      rows: table.rows.map((row) => ({ ...row, weight: row.weight + 1 })),
    }
    const second = await store.publish(changed, 'more weight')
    expect([first.version, second.version]).toEqual([1, 2])
    expect(first.hash).not.toBe(second.hash)

    expect((await store.versions('game', 'main')).map((item) => item.note)).toEqual([
      'more weight',
      'first',
    ])
    expect(await store.get('game', 'main', 1)).toEqual(table)
    expect(await store.get('game', 'main', 3)).toBeUndefined()
    expect(await store.live()).toEqual([changed])
  })

  test('numbers versions right when publishing at once', async () => {
    const store = fileTableStore(directory as string)
    const other = { ...table, mode: 'other' }
    const published = await Promise.all([1, 2, 3].map((id) => store.publish(other, `n${id}`)))
    expect(published.map((item) => item.version).toSorted()).toEqual([1, 2, 3])
  })

  test('refuses names that point outside the directory', async () => {
    const store = fileTableStore(directory as string)
    await expect(store.versions('..', 'main')).rejects.toThrow(RangeError)
  })
})
