import type { TableStats, WeightedRow } from './types.ts'

export const PAYOUT_UNIT = 1_000_000

export function returnOf(payout: number, costMultiplier: number): number {
  return payout / PAYOUT_UNIT / costMultiplier
}

export function tableStats(rows: readonly WeightedRow[], costMultiplier = 1): TableStats {
  const totalWeight = rows.reduce((sum, row) => sum + row.weight, 0)
  const chances = rows.map((row) => (totalWeight === 0 ? 0 : row.weight / totalWeight))
  let rtp = 0
  let squares = 0
  let hitRate = 0
  let maxPayout = 0
  for (const [index, row] of rows.entries()) {
    const chance = chances[index] ?? 0
    const returned = returnOf(row.payout, costMultiplier)
    rtp += chance * returned
    squares += chance * returned * returned
    if (row.payout > 0) {
      hitRate += chance
    }
    if (row.weight > 0) {
      maxPayout = Math.max(maxPayout, row.payout / PAYOUT_UNIT)
    }
  }
  const volatility = Math.sqrt(Math.max(squares - rtp * rtp, 0))
  return { totalWeight, rtp, hitRate, volatility, maxPayout, chances }
}
