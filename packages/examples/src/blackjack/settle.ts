import type { PlayerId, Ratio } from '@fortuna/core'
import { blackjackTotal, isBlackjack } from '../kits/cards.ts'
import { drawCard } from './hands.ts'
import type { BlackjackContext, DealerResult, Hand } from './types.ts'

const BLACKJACK_PAYS: Ratio = [5n, 2n]
const WIN_PAYS: Ratio = [2n, 1n]
const PUSH_PAYS: Ratio = [1n, 1n]
const LOSS_PAYS: Ratio = [0n, 1n]

export function settle(context: BlackjackContext, player: PlayerId): void {
  const { hands } = context.state.public
  const hasNatural = isNatural(hands)
  const dealer = playDealer(context, hasNatural)

  for (const hand of hands) {
    let stake = context.baseBet(player)
    if (hand.isDoubled) {
      stake *= 2n
    }
    context.pay(player, stake, handMultiplier(hand, dealer, hasNatural))
  }
  context.end()
}

function isNatural(hands: Hand[]): boolean {
  const [firstHand, ...splitHands] = hands
  return firstHand !== undefined && splitHands.length === 0 && isBlackjack(firstHand.cards)
}

function playDealer(context: BlackjackContext, playerHasNatural: boolean): DealerResult {
  const dealerCards = [...context.state.public.dealerCards, ...context.state.secret.holeCards]
  const hasLiveHand = context.state.public.hands.some((hand) => blackjackTotal(hand.cards) <= 21)

  if (hasLiveHand && !playerHasNatural) {
    while (blackjackTotal(dealerCards) < context.math.dealerStandsOn) {
      dealerCards.push(drawCard(context))
    }
  }
  context.state.public.dealerCards = dealerCards
  context.emit('reveal', { dealerCards })

  return { total: blackjackTotal(dealerCards), hasBlackjack: isBlackjack(dealerCards) }
}

function handMultiplier(hand: Hand, dealer: DealerResult, hasNatural: boolean): Ratio {
  const total = blackjackTotal(hand.cards)

  if (hasNatural) {
    if (dealer.hasBlackjack) {
      return PUSH_PAYS
    }
    return BLACKJACK_PAYS
  }
  if (total > 21 || dealer.hasBlackjack) {
    return LOSS_PAYS
  }
  if (dealer.total > 21 || total > dealer.total) {
    return WIN_PAYS
  }
  if (total === dealer.total) {
    return PUSH_PAYS
  }
  return LOSS_PAYS
}
