import type { Context, PlayerId } from '@fortuna/core'
import type { Board, Paytable, Position, Strips, Win } from '../kits/types.ts'

export interface ReelSets {
  base: Strips
  free: Strips
}

export interface SlotMath {
  rows: number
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
}

export interface MultiplyEvent {
  /** Value of the orbs that came with this spin. */
  orbs: number
  /** What the tumbles' total was multiplied by. */
  multiplier: number
  /** The total of the tumbles, in hundredths of the bet. */
  base: number
}

export interface SlotEvents {
  reveal: RevealEvent
  cascade: CascadeEvent
  multiply: MultiplyEvent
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
  /** Orb value collected earlier in a bonus. Zero outside one. */
  carried: number
}

export interface TumbleResult {
  board: Board
  carried: number
}

export interface ShownBoard {
  spin: number
  /** 1 is the board the spin landed on. Later ones follow a win. */
  cascade: number
  board: Board
  /** The cells filled in after the win before it. */
  fresh: Position[]
  win?: Win
  multiply?: MultiplyEvent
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
  /** Orb value collected so far in the bonus. */
  carried: number
  /** What the tumbles of the spin on screen have paid before the orbs. */
  tumbled: number
}
