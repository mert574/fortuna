import { gameBuilder, solePlayer } from '@fortuna/core'
import { slotMath } from './math.ts'
import { countScatters, playFreeSpins, tumble } from './spins.ts'
import type { SlotTypes } from './types.ts'

const builder = gameBuilder<SlotTypes>()
export const MOST_SCATTERS_AWARDED = 5

export const slot = builder.define({
  id: 'slots',
  version: 1,
  players: { min: 1, max: 1 },
  math: slotMath,
  modes: {
    base: { costMultiplier: 1, targetRtp: 0.9, maxWinMultiplier: 5000 },
    bonusBuy: { costMultiplier: 105, targetRtp: 0.9, maxWinMultiplier: 5000 },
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
