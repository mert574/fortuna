import { gameBuilder, hundredths, type PlayerId } from '@fortuna/core'
import { z } from 'zod'
import { multiplierAt, timeToReach } from './curve.ts'
import type { BetInput, CrashContext, CrashTypes } from './types.ts'

const builder = gameBuilder<CrashTypes>()
const RANDOM_RANGE = 2 ** 32
const MIN_MULTIPLIER = 100
const MIN_CASH_OUT = 101

function crashPoint(context: CrashContext): number {
  const { rtpPercent, maxMultiplierHundredths } = context.math
  const draw = context.rng.intBelow(RANDOM_RANGE)
  const point = Math.floor((rtpPercent * RANDOM_RANGE) / (RANDOM_RANGE - draw))
  const atLeastMinimum = Math.max(point, MIN_MULTIPLIER)
  return Math.min(atLeastMinimum, maxMultiplierHundredths)
}

function cashOut(context: CrashContext, player: PlayerId, atHundredths: number): void {
  const bet = context.state.public.bets[player]
  if (!bet || bet.isPaid) {
    return
  }
  const tooEarly = atHundredths < MIN_CASH_OUT
  const tooLate = atHundredths > context.state.secret.crashPointHundredths
  if (tooEarly || tooLate) {
    return
  }
  bet.isPaid = true
  context.pay(player, bet.amount, hundredths(atHundredths))
  context.emit('cashOut', { player, atHundredths })
}

export const crash = builder.define({
  id: 'crash',
  version: 1,
  players: { min: 0, max: 10_000 },
  math: { rtpPercent: 96, maxMultiplierHundredths: 1_000_000, bettingMs: 7_000 },
  modes: { main: { costMultiplier: 1, targetRtp: 0.96, maxWinMultiplier: 10_000 } },
  initialState: () => ({
    public: { phase: 'betting', launchedAt: 0, bets: {} },
    secret: { crashPointHundredths: MIN_MULTIPLIER },
    private: {},
  }),
  openingStakes: () => ({}),

  start(context) {
    context.state.secret.crashPointHundredths = crashPoint(context)
    context.schedule(context.math.bettingMs, 'launch')
  },

  actions: {
    bet: builder.action<BetInput>({
      input: z.object({
        amount: z.bigint().positive(),
        autoCashOutHundredths: z.int().min(MIN_CASH_OUT).optional(),
      }),
      isAllowed(context, { player }) {
        const isBettingOpen = context.state.public.phase === 'betting'
        return isBettingOpen && !context.state.public.bets[player]
      },
      extraStake: (_context, { input }) => input.amount,
      run(context, { player, input }) {
        context.state.public.bets[player] = {
          amount: input.amount,
          autoCashOutHundredths: input.autoCashOutHundredths,
          isPaid: false,
        }
      },
    }),
    launch: builder.action({
      timerOnly: true,
      run(context) {
        const { crashPointHundredths } = context.state.secret
        context.state.public.phase = 'flying'
        context.state.public.launchedAt = context.now
        context.emit('launch', null)

        for (const [player, bet] of Object.entries(context.state.public.bets)) {
          const target = bet.autoCashOutHundredths
          if (target && target <= crashPointHundredths) {
            context.schedule(timeToReach(target), 'autoCashOut', { player })
          }
        }
        context.schedule(timeToReach(crashPointHundredths), 'bust')
      },
    }),
    cashOut: builder.action({
      isAllowed: (context) => context.state.public.phase === 'flying',
      run(context, { player }) {
        const elapsedMs = context.now - context.state.public.launchedAt
        cashOut(context, player, multiplierAt(elapsedMs))
      },
    }),
    autoCashOut: builder.action({
      timerOnly: true,
      run(context, { player }) {
        const target = context.state.public.bets[player]?.autoCashOutHundredths
        if (target) {
          cashOut(context, player, target)
        }
      },
    }),
    bust: builder.action({
      timerOnly: true,
      run(context) {
        const { crashPointHundredths } = context.state.secret
        context.emit('bust', { crashPointHundredths })
        context.end()
      },
    }),
  },
})
