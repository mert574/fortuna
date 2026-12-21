import type { Context, PlayerId } from '@fortuna/core'
import type { Board, Paytable, Strips, Win } from '../kits/types.ts'

export interface ReelSets {
  base: Strips
  free: Strips
}

export interface SlotMath {
  reels: ReelSets
  paytable: Paytable
  freeSpinAwards: Record<number, number>
  retriggerSpins: number
  bonusBuySpins: number
}

export interface SlotPublic {
  board: Board
}

export interface RevealEvent {
  board: Board
}

export interface CascadeEvent {
  board: Board
  win: Win
  multiplier: number
}

export interface SlotEvents {
  reveal: RevealEvent
  cascade: CascadeEvent
}

export interface SlotTypes {
  math: SlotMath
  public: SlotPublic
  secret: null
  private: never
  input: null
  events: SlotEvents
}

export type SlotContext = Context<SlotTypes>

export interface TumbleOptions {
  player: PlayerId
  strips: Strips
  startMultiplier: number
  multiplierGrows: boolean
}

export interface TumbleResult {
  board: Board
  multiplier: number
}

export interface ShownBoard {
  spin: number
  /** 1 is the board the spin landed on. Later ones follow a win. */
  cascade: number
  board: Board
  win?: Win
  multiplier?: number
  /** True when no more cascades follow on this spin. */
  endsSpin?: boolean
}

export interface Playback {
  mode: string
  math: SlotMath
  maxWin: number
  /** Free spins won so far. */
  awarded: number
  total: number
  multiplier: number
}
