import { gameBuilder, percent, ratio, solePlayer } from '@fortuna/core'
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
  modes: { main: { costMultiplier: 1, targetRtp: 0.99, maxWinMultiplier: 99 } },
  initialState: () => ({ public: {}, secret: null, private: {} }),

  start(context) {
    const player = solePlayer(context)
    const roll = context.rng.intBelow(SIDES)
    const won = roll < context.input.rollUnder
    context.state.public.roll = roll
    context.emit('roll', { roll, won })

    if (won) {
      const multiplier = percent(context.math.rtpPercent).times(
        ratio(SIDES, context.input.rollUnder),
      )
      context.pay(player, context.baseBet(player), multiplier)
    }
    context.end()
  },
})
