import type { MinorUnits, PlayerId } from '@fortuna/core'

export type Suit = 'clubs' | 'diamonds' | 'hearts' | 'spades'

export interface Card {
  rank: number
  suit: Suit
}

export type Board = string[][]
export type Strips = readonly (readonly string[])[]
/** How often each symbol is on a strip. */
export type SymbolCounts = Record<string, number>
export type Paytable = Record<string, Record<number, number>>
export type Position = [reel: number, row: number]

export interface BoardSize {
  rows: number
}

export interface Win {
  totalHundredths: bigint
  positions: Position[]
}

export interface Table {
  seats: PlayerId[]
  button: number
  turn: PlayerId
  board: Card[]
  folded: PlayerId[]
  streetBets: Record<PlayerId, MinorUnits>
  totalBets: Record<PlayerId, MinorUnits>
}

export interface Pot {
  amount: MinorUnits
  players: PlayerId[]
}

export type Blinds = readonly [small: MinorUnits, big: MinorUnits]
