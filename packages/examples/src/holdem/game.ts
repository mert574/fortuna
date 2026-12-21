import { gameBuilder } from '@fortuna/core'
import { z } from 'zod'
import { addBet, amountToCall, check, fold, openTable, postBlinds } from '../kits/betting.ts'
import { shoe } from '../kits/cards.ts'
import { afterMove, isOnTurn } from './turns.ts'
import type { HoldemTypes, RaiseInput } from './types.ts'

const builder = gameBuilder<HoldemTypes>()

export const holdem = builder.define({
  id: 'holdem',
  version: 1,
  players: { min: 2, max: 9 },
  math: { blinds: [50n, 100n], rakePercent: 5n, rakeCap: 300n, turnMs: 20_000 },
  input: z.object({ button: z.int().min(0) }),
  modes: { main: { costMultiplier: 1 } },
  initialState: (context) => ({
    public: openTable(context.players, context.input.button),
    secret: { deck: [], holeCards: {} },
    private: {},
  }),
  openingStakes: (context) => postBlinds(context.state.public, context.math.blinds),

  start(context) {
    const deck = context.rng.shuffle(shoe(1))
    for (const player of context.players) {
      const holeCards = deck.splice(0, 2)
      context.state.secret.holeCards[player] = holeCards
      context.state.private[player] = { holeCards }
      context.emit('hole', { cards: holeCards }, { to: player })
    }
    context.state.secret.deck = deck
    context.schedule(context.math.turnMs, 'timeout')
  },

  actions: {
    fold: builder.action({
      isAllowed: isOnTurn,
      run(context, { player }) {
        fold(context.state.public, player)
        afterMove(context, player, 'fold')
      },
    }),
    check: builder.action({
      isAllowed(context, call) {
        const owesNothing = amountToCall(context.state.public, call.player) === 0n
        return isOnTurn(context, call) && owesNothing
      },
      run(context, { player }) {
        check(context.state.public, player)
        afterMove(context, player, 'check')
      },
    }),
    call: builder.action({
      isAllowed(context, call) {
        const owesChips = amountToCall(context.state.public, call.player) > 0n
        return isOnTurn(context, call) && owesChips
      },
      extraStake: (context, { player }) => amountToCall(context.state.public, player),
      run(context, { player }) {
        addBet(context.state.public, player, amountToCall(context.state.public, player))
        afterMove(context, player, 'call')
      },
    }),
    raise: builder.action<RaiseInput>({
      input: z.object({ amount: z.bigint().positive() }),
      isAllowed: isOnTurn,
      extraStake: (_context, { input }) => input.amount,
      run(context, { player, input }) {
        addBet(context.state.public, player, input.amount)
        afterMove(context, player, 'raise')
      },
    }),
    timeout: builder.action({
      timerOnly: true,
      run(context) {
        const player = context.state.public.turn
        fold(context.state.public, player)
        afterMove(context, player, 'timeout')
      },
    }),
  },
})
