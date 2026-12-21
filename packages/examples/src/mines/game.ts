import {
  FortunaError,
  gameBuilder,
  payoutForChance,
  percent,
  type PlayerId,
  type Ratio,
  survivalChance,
} from '@fortuna/core'
import { z } from 'zod'
import type { MinesContext, MinesTypes, OpenInput, SurvivedPicks } from './types.ts'

const builder = gameBuilder<MinesTypes>()
const TILE_COUNT = 25
const MAX_WIN = 10_000

function fairMultiplier({ tileCount, mineCount, pickCount, rtpPercent }: SurvivedPicks): Ratio {
  const chance = survivalChance({ total: tileCount, bad: mineCount, picks: pickCount })
  return payoutForChance(percent(rtpPercent), chance)
}

function currentMultiplier(context: MinesContext): Ratio {
  return fairMultiplier({
    tileCount: context.math.tileCount,
    mineCount: context.input.mineCount,
    pickCount: context.state.public.openedTiles.length,
    rtpPercent: context.math.rtpPercent,
  })
}

// True when opening another tile could only lose.
function hasNothingLeftToWin(context: MinesContext): boolean {
  const safeTiles = context.math.tileCount - context.input.mineCount
  const openedAll = context.state.public.openedTiles.length === safeTiles
  const multiplier = currentMultiplier(context)
  const reachedCap = multiplier.numerator >= BigInt(MAX_WIN) * multiplier.denominator
  return openedAll || reachedCap
}

function cashOut(context: MinesContext, player: PlayerId): void {
  context.pay(player, context.baseBet(player), currentMultiplier(context))
  context.emit('cashOut', { openedCount: context.state.public.openedTiles.length })
  context.end()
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
  exampleInput: { mineCount: 3 },
  modes: { main: { costMultiplier: 1, targetRtp: 0.99, maxWinMultiplier: MAX_WIN } },
  initialState: () => ({ public: { openedTiles: [] }, secret: { mineTiles: [] }, private: {} }),

  start(context) {
    const tiles = Array.from({ length: context.math.tileCount }, (_, index) => index)
    context.state.secret.mineTiles = context.rng.choose(tiles, context.input.mineCount)
  },

  actions: {
    open: builder.action<OpenInput>({
      input: z.object({
        tile: z
          .int()
          .min(0)
          .max(TILE_COUNT - 1),
      }),
      run(context, { player, input }) {
        const { openedTiles } = context.state.public
        const { mineTiles } = context.state.secret
        if (openedTiles.includes(input.tile)) {
          throw new FortunaError('invalid-request', 'That tile is already open')
        }
        if (mineTiles.includes(input.tile)) {
          context.emit('bust', { mineTiles })
          context.end()
          return
        }
        openedTiles.push(input.tile)
        context.emit('safe', { tile: input.tile })
        if (hasNothingLeftToWin(context)) {
          cashOut(context, player)
        }
      },
    }),
    cashOut: builder.action({
      isAllowed: (context) => context.state.public.openedTiles.length > 0,
      run: (context, { player }) => cashOut(context, player),
    }),
  },

  strategies: {
    openOneTile({ public: { openedTiles } }) {
      if (openedTiles.length < 1) {
        return { action: 'open', input: { tile: 0 } }
      }
      return { action: 'cashOut' }
    },
    openThreeTiles({ public: { openedTiles } }) {
      if (openedTiles.length < 3) {
        return { action: 'open', input: { tile: openedTiles.length } }
      }
      return { action: 'cashOut' }
    },
  },
})
