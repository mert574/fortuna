import { gameBuilder, type Ratio } from '@fortuna/core'
import { z } from 'zod'
import type { MinesTypes, OpenInput, SurvivedPicks } from './types.ts'

const builder = gameBuilder<MinesTypes>()
const TILE_COUNT = 25

function fairMultiplier({ tileCount, mineCount, pickCount, rtpPercent }: SurvivedPicks): Ratio {
  let numerator = BigInt(rtpPercent)
  let denominator = 100n
  for (let pick = 0; pick < pickCount; pick++) {
    numerator *= BigInt(tileCount - pick)
    denominator *= BigInt(tileCount - mineCount - pick)
  }
  return [numerator, denominator]
}

export const mines = builder.define({
  id: 'mines',
  version: 1,
  players: { min: 1, max: 1 },
  math: { tileCount: TILE_COUNT, rtpPercent: 99 },
  input: z.object({
    mineCount: z
      .int()
      .min(1)
      .max(TILE_COUNT - 1),
  }),
  modes: { main: { costMultiplier: 1, targetRtp: 0.99, maxWinMultiplier: 10_000 } },
  initialState: () => ({ public: { openedTiles: [] }, secret: { mineTiles: [] }, private: {} }),

  start(context) {
    const tiles = Array.from({ length: context.math.tileCount }, (_, index) => index)
    context.state.secret.mineTiles = context.rng.shuffle(tiles).slice(0, context.input.mineCount)
  },

  actions: {
    open: builder.action<OpenInput>({
      input: z.object({
        tile: z
          .int()
          .min(0)
          .max(TILE_COUNT - 1),
      }),
      run(context, { input }) {
        const { openedTiles } = context.state.public
        const { mineTiles } = context.state.secret
        if (openedTiles.includes(input.tile)) {
          return
        }
        if (mineTiles.includes(input.tile)) {
          context.emit('bust', { mineTiles })
          context.end()
          return
        }
        openedTiles.push(input.tile)
        context.emit('safe', { tile: input.tile })
      },
    }),
    cashOut: builder.action({
      isAllowed: (context) => context.state.public.openedTiles.length > 0,
      run(context, { player }) {
        const openedCount = context.state.public.openedTiles.length
        const multiplier = fairMultiplier({
          tileCount: context.math.tileCount,
          mineCount: context.input.mineCount,
          pickCount: openedCount,
          rtpPercent: context.math.rtpPercent,
        })
        context.pay(player, context.baseBet(player), multiplier)
        context.emit('cashOut', { openedCount })
        context.end()
      },
    }),
  },

  strategies: {
    openThreeTiles({ public: { openedTiles } }) {
      if (openedTiles.length < 3) {
        return { action: 'open', input: { tile: openedTiles.length } }
      }
      return { action: 'cashOut' }
    },
  },
})
