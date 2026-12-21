import type { Context } from '@fortuna/core'

export interface MinesMath {
  tileCount: number
  rtpPercent: number
}

export interface MinesPublic {
  openedTiles: number[]
}

export interface MinesSecret {
  mineTiles: number[]
}

export interface MinesInput {
  mineCount: number
}

export interface OpenInput {
  tile: number
}

export interface SafeEvent {
  tile: number
}

export interface BustEvent {
  mineTiles: number[]
}

export interface CashOutEvent {
  openedCount: number
}

export interface MinesEvents {
  safe: SafeEvent
  bust: BustEvent
  cashOut: CashOutEvent
}

export interface MinesTypes {
  math: MinesMath
  public: MinesPublic
  secret: MinesSecret
  private: never
  input: MinesInput
  events: MinesEvents
}

export interface SurvivedPicks {
  tileCount: number
  mineCount: number
  pickCount: number
  rtpPercent: number
}

export type MinesContext = Context<MinesTypes>
