import { buildStrip } from '../kits/reels.ts'
import type { SlotMath } from './types.ts'

const COMMON = { A: 6, B: 7, C: 8, D: 9, E: 10, F: 11 }

// Wilds only show on the three middle reels.
const BASE_EDGE = buildStrip({ ...COMMON, SCATTER: 1 })
const BASE_MIDDLE = buildStrip({ ...COMMON, SCATTER: 1, WILD: 2 })
const FREE_EDGE = buildStrip({ ...COMMON, SCATTER: 1 })
// Far more wilds than the base reels, which is where the value of free spins comes from.
const FREE_MIDDLE = buildStrip({ ...COMMON, SCATTER: 1, WILD: 7 })

export const slotMath: SlotMath = {
  reels: {
    base: [BASE_EDGE, BASE_MIDDLE, BASE_MIDDLE, BASE_MIDDLE, BASE_EDGE],
    free: [FREE_EDGE, FREE_MIDDLE, FREE_MIDDLE, FREE_MIDDLE, FREE_EDGE],
  },
  // Hundredths of the bet for each way, by how many reels the symbol covers.
  paytable: {
    A: { 3: 14, 4: 40, 5: 132 },
    B: { 3: 8, 4: 27, 5: 80 },
    C: { 3: 5, 4: 16, 5: 52 },
    D: { 3: 4, 4: 10, 5: 33 },
    E: { 3: 3, 4: 8, 5: 21 },
    F: { 3: 3, 4: 5, 5: 16 },
  },
  freeSpinAwards: { 3: 10, 4: 15, 5: 20 },
  retriggerSpins: 5,
  bonusBuySpins: 10,
}
