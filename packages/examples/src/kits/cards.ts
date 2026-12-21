import type { Card, Suit } from './types.ts'

const SUITS: readonly Suit[] = ['clubs', 'diamonds', 'hearts', 'spades']
const RANKS_PER_SUIT = 13
const ACE = 1
const FACE_VALUE = 10
const SOFT_ACE_BONUS = 10
const BLACKJACK = 21

function deck(): Card[] {
  return SUITS.flatMap((suit) =>
    Array.from({ length: RANKS_PER_SUIT }, (_, index) => ({ rank: index + 1, suit })),
  )
}

export function shoe(deckCount: number): Card[] {
  return Array.from({ length: deckCount }, deck).flat()
}

export function blackjackTotal(hand: readonly Card[]): number {
  const hardTotal = hand.reduce((sum, card) => sum + Math.min(card.rank, FACE_VALUE), 0)
  const hasAce = hand.some((card) => card.rank === ACE)
  const canCountAceHigh = hardTotal + SOFT_ACE_BONUS <= BLACKJACK
  if (hasAce && canCountAceHigh) {
    return hardTotal + SOFT_ACE_BONUS
  }
  return hardTotal
}

export function isBlackjack(hand: readonly Card[]): boolean {
  return hand.length === 2 && blackjackTotal(hand) === BLACKJACK
}
