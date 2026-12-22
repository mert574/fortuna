import { TOTAL_WEIGHT } from './groups.ts'
import { returnOf, tableStats } from './stats.ts'
import type { SettingOptions, SolveOptions, SolveResult, WeightedRow } from './types.ts'

const SEARCH_LIMIT = 400
const STEPS = 200

export function solveWeights(rows: readonly WeightedRow[], options: SolveOptions): SolveResult {
  const { targetRtp, costMultiplier = 1 } = options
  const locked = new Set(options.locked ?? [])
  const before = tableStats(rows, costMultiplier)
  if (before.totalWeight === 0) {
    throw new RangeError('The table has no weight')
  }

  const free = rows.flatMap((row, index) => {
    return row.weight > 0 && !locked.has(index)
      ? [{ index, returned: returnOf(row.payout, costMultiplier) }]
      : []
  })
  const fixedChance = rows.reduce((sum, row, index) => {
    return locked.has(index) ? sum + (before.chances[index] ?? 0) : sum
  }, 0)
  const fixedRtp = rows.reduce((sum, row, index) => {
    return locked.has(index)
      ? sum + (before.chances[index] ?? 0) * returnOf(row.payout, costMultiplier)
      : sum
  }, 0)
  const freeChance = 1 - fixedChance
  if (free.length === 0 || freeChance <= 0) {
    throw new RangeError('Every row with weight is locked')
  }

  const lowest = Math.min(...free.map((row) => row.returned))
  const highest = Math.max(...free.map((row) => row.returned))
  const reachable = { min: fixedRtp + freeChance * lowest, max: fixedRtp + freeChance * highest }
  if (targetRtp < reachable.min || targetRtp > reachable.max) {
    const range = `${(reachable.min * 100).toFixed(2)}% to ${(reachable.max * 100).toFixed(2)}%`
    throw new RangeError(`The target can't be reached. These rows allow ${range}`)
  }

  function chancesFor(tilt: number): number[] {
    const logs = free.map((row) => {
      return Math.log(rows[row.index]?.weight ?? 1) + tilt * row.returned
    })
    const top = Math.max(...logs)
    const parts = logs.map((log) => Math.exp(log - top))
    const sum = parts.reduce((total, part) => total + part, 0)
    return parts.map((part) => (freeChance * part) / sum)
  }

  const freeAt = new Map(free.map((row, at) => [row.index, at]))

  function weightsFor(tilt: number): number[] {
    const chances = chancesFor(tilt)
    return rows.map((row, index) => {
      if (row.weight === 0) {
        return 0
      }
      const at = freeAt.get(index)
      const chance = at === undefined ? (before.chances[index] ?? 0) : (chances[at] ?? 0)
      return Math.max(1, Math.round(chance * TOTAL_WEIGHT))
    })
  }

  function rtpOf(weights: readonly number[]): number {
    const total = weights.reduce((sum, weight) => sum + weight, 0)
    const returned = weights.reduce((sum, weight, index) => {
      return sum + weight * returnOf(rows[index]?.payout ?? 0, costMultiplier)
    }, 0)
    return returned / total
  }

  let low = -SEARCH_LIMIT
  let high = SEARCH_LIMIT
  for (let step = 0; step < STEPS; step++) {
    const middle = (low + high) / 2
    if (rtpOf(weightsFor(middle)) < targetRtp) {
      low = middle
    } else {
      high = middle
    }
  }

  const weights = weightsFor((low + high) / 2)
  return { weights, rtp: rtpOf(weights) }
}

export async function solveSetting(
  options: SettingOptions,
): Promise<{ value: number; rtp: number }> {
  const { targetRtp, measure, tolerance = 0.0005, maxSteps = 60 } = options
  let { low, high } = options
  const atLow = await measure(low)
  const atHigh = await measure(high)
  if (targetRtp < atLow || targetRtp > atHigh) {
    const range = `${(atLow * 100).toFixed(2)}% to ${(atHigh * 100).toFixed(2)}%`
    throw new RangeError(`The target can't be reached. ${low} to ${high} gives ${range}`)
  }
  let best = { value: low, rtp: atLow }
  for (let step = 0; step < maxSteps; step++) {
    const value = (low + high) / 2
    const rtp = await measure(value)
    best = { value, rtp }
    if (Math.abs(rtp - targetRtp) <= tolerance) {
      break
    }
    if (rtp < targetRtp) {
      low = value
    } else {
      high = value
    }
  }
  return best
}
