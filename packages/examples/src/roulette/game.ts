import { gameBuilder, instantRound, payoutForChance, percent, ratio } from '@fortuna/core'
import { z } from 'zod'
import { colorOf } from './colors.ts'
import type { RouletteTypes } from './types.ts'

const builder = gameBuilder<RouletteTypes>()
export const STOPS_PER_SLOT = 100

export const roulette = builder.define({
  id: 'roulette',
  version: 1,
  players: { min: 1, max: 1 },
  math: { rtpPercent: 90, strip: [1, 14, 2, 13, 3, 12, 4, 0, 11, 5, 10, 6, 9, 7, 8] },
  input: z.object({ color: z.enum(['red', 'black', 'green']) }),
  exampleInput: { color: 'red' },
  modes: { main: { costMultiplier: 1, targetRtp: 0.9, maxWinMultiplier: 14 } },
  initialState: () => ({ public: {}, secret: null, private: {} }),

  start: instantRound((context, player) => {
    const { strip, rtpPercent } = context.math
    const number = strip[context.rng.intBelow(strip.length)] as number
    const color = colorOf(number)
    // Where inside the slot the line stops. Drawn here so every client and replay shows the same.
    const stop = context.rng.intBelow(STOPS_PER_SLOT)
    context.state.public.number = number
    context.state.public.stop = stop
    context.emit('spin', { number, color, stop })

    if (color === context.input.color) {
      const slots = strip.filter((slot) => colorOf(slot) === color).length
      const multiplier = payoutForChance(percent(rtpPercent), ratio(slots, strip.length))
      context.pay(player, context.baseBet(player), multiplier)
    }
  }),
})
