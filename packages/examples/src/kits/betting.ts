import type { MinorUnits, PlayerId } from '@fortuna/core'
import type { Blinds, Card, Pot, Table } from './types.ts'

export declare function openTable(seats: readonly PlayerId[], button: number): Table
export declare function postBlinds(table: Table, blinds: Blinds): Record<PlayerId, MinorUnits>
export declare function amountToCall(table: Table, player: PlayerId): MinorUnits
export declare function fold(table: Table, player: PlayerId): void
export declare function addBet(table: Table, player: PlayerId, amount: MinorUnits): void
export declare function check(table: Table, player: PlayerId): void
export declare function isStreetDone(table: Table): boolean
export declare function isHandOver(table: Table): boolean
export declare function startStreet(table: Table): void
export declare function passTurn(table: Table): void
export declare function splitPots(table: Table): Pot[]
export declare function bestHands(
  players: readonly PlayerId[],
  holeCards: Record<PlayerId, Card[]>,
  board: readonly Card[],
): PlayerId[]
