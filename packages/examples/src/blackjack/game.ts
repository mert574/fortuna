import { gameBuilder, type PlayerId, solePlayer } from '@fortuna/core'
import { blackjackTotal, isBlackjack, shoe } from '../kits/cards.ts'
import { activeHand, drawCard, emitDeal } from './hands.ts'
import { settle } from './settle.ts'
import type { BlackjackContext, BlackjackTypes } from './types.ts'

const builder = gameBuilder<BlackjackTypes>()

function finishHand(context: BlackjackContext, player: PlayerId): void {
  context.state.public.activeHandIndex++
  if (context.state.public.activeHandIndex === context.state.public.hands.length) {
    settle(context, player)
    return
  }
  finishIfAlready21(context, player)
}

// A split hand can be dealt 21, which leaves nothing to decide.
function finishIfAlready21(context: BlackjackContext, player: PlayerId): void {
  if (blackjackTotal(activeHand(context).cards) === 21) {
    finishHand(context, player)
  }
}

export const blackjack = builder.define({
  id: 'blackjack',
  version: 1,
  players: { min: 1, max: 1 },
  math: { deckCount: 6, dealerStandsOn: 17 },
  modes: { main: { costMultiplier: 1, maxWinMultiplier: 8 } },
  initialState: () => ({
    public: { hands: [], activeHandIndex: 0, dealerCards: [] },
    secret: { shoe: [], holeCards: [] },
    private: {},
  }),

  start(context) {
    const player = solePlayer(context)
    context.state.secret.shoe = context.rng.shuffle(shoe(context.math.deckCount))

    const playerCards = [drawCard(context), drawCard(context)]
    const dealerUpCard = drawCard(context)
    const dealerHoleCard = drawCard(context)
    context.state.public.hands = [{ cards: playerCards, isDoubled: false }]
    context.state.public.dealerCards = [dealerUpCard]
    context.state.secret.holeCards = [dealerHoleCard]
    emitDeal(context)

    if (isBlackjack(playerCards) || isBlackjack([dealerUpCard, dealerHoleCard])) {
      settle(context, player)
    }
  },

  actions: {
    hit: builder.action({
      run(context, { player }) {
        const hand = activeHand(context)
        hand.cards.push(drawCard(context))
        emitDeal(context)
        if (blackjackTotal(hand.cards) >= 21) {
          finishHand(context, player)
        }
      },
    }),
    stand: builder.action({
      run: (context, { player }) => finishHand(context, player),
    }),
    double: builder.action({
      isAllowed: (context) => activeHand(context).cards.length === 2,
      extraStake: (context, { player }) => context.baseBet(player),
      run(context, { player }) {
        const hand = activeHand(context)
        hand.isDoubled = true
        hand.cards.push(drawCard(context))
        emitDeal(context)
        finishHand(context, player)
      },
    }),
    split: builder.action({
      isAllowed(context) {
        const { cards } = activeHand(context)
        const [first, second] = cards
        const hasNotSplit = context.state.public.hands.length === 1
        return hasNotSplit && cards.length === 2 && first?.rank === second?.rank
      },
      extraStake: (context, { player }) => context.baseBet(player),
      run(context, { player }) {
        context.state.public.hands = activeHand(context).cards.map((card) => ({
          cards: [card, drawCard(context)],
          isDoubled: false,
        }))
        emitDeal(context)
        finishIfAlready21(context, player)
      },
    }),
  },

  strategies: {
    standOn17({ public: { hands, activeHandIndex } }) {
      const cards = hands[activeHandIndex]?.cards ?? []
      if (blackjackTotal(cards) < 17) {
        return { action: 'hit' }
      }
      return { action: 'stand' }
    },
    standOn12({ public: { hands, activeHandIndex } }) {
      const cards = hands[activeHandIndex]?.cards ?? []
      if (blackjackTotal(cards) < 12) {
        return { action: 'hit' }
      }
      return { action: 'stand' }
    },
  },
})
