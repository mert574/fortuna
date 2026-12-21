import type { Context, MinorUnits, PlayerId } from '@fortuna/core'
import type { Blinds, Card, Table } from '../kits/types.ts'

export interface HoldemMath {
  blinds: Blinds
  rakePercent: bigint
  rakeCap: MinorUnits
  turnMs: number
}

export interface HoldemSecret {
  deck: Card[]
  holeCards: Record<PlayerId, Card[]>
}

export interface HoldemPrivate {
  holeCards: Card[]
}

export interface HoldemInput {
  button: number
}

export interface RaiseInput {
  amount: MinorUnits
}

export interface HoleEvent {
  cards: Card[]
}

export interface MoveEvent {
  player: PlayerId
  move: string
}

export interface HoldemEvents {
  hole: HoleEvent
  move: MoveEvent
  board: Card[]
}

export interface HoldemTypes {
  math: HoldemMath
  public: Table
  secret: HoldemSecret
  private: HoldemPrivate
  input: HoldemInput
  events: HoldemEvents
}

export type HoldemContext = Context<HoldemTypes>
