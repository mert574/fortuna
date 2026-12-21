import { gameBuilder, solePlayer } from '@fortuna/core'
import { countScatters, playFreeSpins, tumble } from './spins.ts'
import type { SlotTypes } from './types.ts'

const builder = gameBuilder<SlotTypes>()
const MOST_SCATTERS_AWARDED = 5

export const slot = builder.define({
  id: 'gems',
  version: 1,
  players: { min: 1, max: 1 },
  // Placeholder math until the reels kit exists.
  math: {
    reels: { base: [], free: [] },
    paytable: {},
    freeSpinAwards: { 3: 10, 4: 15, 5: 20 },
    retriggerSpins: 5,
    bonusBuySpins: 10,
  },
  modes: {
    base: { costMultiplier: 1, targetRtp: 0.96, maxWinMultiplier: 5000 },
    bonusBuy: { costMultiplier: 100, targetRtp: 0.96, maxWinMultiplier: 5000 },
  },
  initialState: () => ({ public: { board: [] }, secret: null, private: {} }),

  start(context) {
    const player = solePlayer(context)

    if (context.mode === 'bonusBuy') {
      playFreeSpins(context, player, context.math.bonusBuySpins)
      context.end()
      return
    }

    const { board } = tumble(context, {
      player,
      strips: context.math.reels.base,
      startMultiplier: 1,
      multiplierGrows: false,
    })
    const awardedSpins =
      context.math.freeSpinAwards[Math.min(countScatters(board), MOST_SCATTERS_AWARDED)]
    if (awardedSpins) {
      playFreeSpins(context, player, awardedSpins)
    }
    context.end()
  },
})
