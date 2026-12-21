import { gameBuilder, instantRound, payoutForChance, percent, ratio } from '@fortuna/core'
import { z } from 'zod'
import type { DiceTypes } from './types.ts'

const builder = gameBuilder<DiceTypes>()
const SIDES = 100

export const dice = builder.define({
  id: 'dice',
  version: 1,
  players: { min: 1, max: 1 },
  math: { rtpPercent: 99 },
  input: z.object({ rollUnder: z.int().min(1).max(98) }),
  exampleInput: { rollUnder: 50 },
  modes: { main: { costMultiplier: 1, targetRtp: 0.99, maxWinMultiplier: 99 } },
  initialState: () => ({ public: {}, secret: null, private: {} }),

  start: instantRound((context, player) => {
    const roll = context.rng.intBelow(SIDES)
    const won = roll < context.input.rollUnder
    context.state.public.roll = roll
    context.emit('roll', { roll, won })

    if (won) {
      const chance = ratio(context.input.rollUnder, SIDES)
      const multiplier = payoutForChance(percent(context.math.rtpPercent), chance)
      context.pay(player, context.baseBet(player), multiplier)
    }
  }),
})
