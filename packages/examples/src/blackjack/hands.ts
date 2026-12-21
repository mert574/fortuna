import type { Card } from '../kits/types.ts'
import type { BlackjackContext, Hand } from './types.ts'

export function drawCard(context: BlackjackContext): Card {
  const card = context.state.secret.shoe.pop()
  if (!card) {
    throw new Error('The shoe is empty')
  }
  return card
}

export function activeHand(context: BlackjackContext): Hand {
  const { hands, activeHandIndex } = context.state.public
  const hand = hands[activeHandIndex]
  if (!hand) {
    throw new Error('There is no active hand')
  }
  return hand
}

export function emitDeal(context: BlackjackContext): void {
  const { hands, dealerCards } = context.state.public
  context.emit('deal', { hands, dealerCards })
}
