import type { Tile, Visual } from '@fortuna/simulator'
import { blackjackTotal } from '../kits/cards.ts'
import type { Card, Suit } from '../kits/types.ts'
import type { BlackjackTypes } from './types.ts'

const SYMBOLS: Record<Suit, string> = { clubs: '♣', diamonds: '♦', hearts: '♥', spades: '♠' }
const FACES: Record<number, string> = { 1: 'A', 11: 'J', 12: 'Q', 13: 'K' }

function face({ rank, suit }: Card): Tile {
  const text = `${FACES[rank] ?? rank}${SYMBOLS[suit]}`
  if (suit === 'hearts' || suit === 'diamonds') {
    return { text, tone: 'bad' }
  }
  return { text }
}

export const blackjackVisual: Visual<BlackjackTypes> = ({ state }) => {
  const { dealerCards, hands } = state.public
  return [
    {
      kind: 'cards',
      label: `Dealer: ${blackjackTotal(dealerCards)}`,
      cards: dealerCards.map(face),
    },
    ...hands.map((hand) => ({
      kind: 'cards' as const,
      label: `Player: ${blackjackTotal(hand.cards)}`,
      cards: hand.cards.map(face),
    })),
  ]
}
