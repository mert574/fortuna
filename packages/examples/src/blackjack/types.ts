import type { Context } from '@fortuna/core'
import type { Card } from '../kits/types.ts'

export interface Hand {
  cards: Card[]
  isDoubled: boolean
}

export interface BlackjackMath {
  deckCount: number
  dealerStandsOn: number
}

export interface BlackjackPublic {
  hands: Hand[]
  activeHandIndex: number
  dealerCards: Card[]
}

export interface BlackjackSecret {
  shoe: Card[]
  holeCards: Card[]
}

export interface DealEvent {
  hands: Hand[]
  dealerCards: Card[]
}

export interface RevealEvent {
  dealerCards: Card[]
}

export interface BlackjackEvents {
  deal: DealEvent
  reveal: RevealEvent
}

export interface BlackjackTypes {
  math: BlackjackMath
  public: BlackjackPublic
  secret: BlackjackSecret
  private: never
  input: null
  events: BlackjackEvents
}

export type BlackjackContext = Context<BlackjackTypes>

export interface DealerResult {
  total: number
  hasBlackjack: boolean
}
