import { buildShuffledStrip } from '../kits/reels.ts'
import type { SlotMath } from './types.ts'

const SYMBOLS = { A: 28, B: 31, C: 34, D: 37, E: 40, F: 44, G: 46, H: 48, I: 50 }
const SCATTERS = 9

const BASE_ORBS = [
  { x2: 2, x3: 1, x4: 1 },
  { x5: 1, x6: 1, x8: 1 },
  { x10: 1, x12: 1 },
  { x15: 1, x20: 1 },
  { x25: 1, x50: 1 },
  { x100: 1, x250: 1, x500: 1 },
]
const FREE_ORBS = BASE_ORBS.map((orbs) => {
  return Object.fromEntries(Object.entries(orbs).map(([orb, count]) => [orb, count * 4]))
})

const strips = (orbs: Record<string, number>[]) => {
  return orbs.map((reelOrbs, reel) => {
    return buildShuffledStrip({ ...SYMBOLS, SCATTER: SCATTERS, ...reelOrbs }, reel + 1)
  })
}

export const slotMath: SlotMath = {
  rows: 5,
  reels: { base: strips(BASE_ORBS), free: strips(FREE_ORBS) },
  // Hundredths of the bet for 8 or 9, 10 or 11, and 12 or more of a symbol anywhere.
  paytable: {
    A: { 8: 220, 10: 550, 12: 1100 },
    B: { 8: 55, 10: 220, 12: 550 },
    C: { 8: 44, 10: 110, 12: 330 },
    D: { 8: 33, 10: 44, 12: 264 },
    E: { 8: 22, 10: 33, 12: 220 },
    F: { 8: 18, 10: 26, 12: 176 },
    G: { 8: 11, 10: 22, 12: 110 },
    H: { 8: 9, 10: 20, 12: 88 },
    I: { 8: 6, 10: 16, 12: 44 },
  },
  freeSpinAwards: { 4: 15, 5: 15, 6: 15 },
  retriggerSpins: 5,
  bonusBuySpins: 15,
}
