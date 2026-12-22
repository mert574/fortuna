import type { Block, Tile } from '@fortuna/simulator'

export type { Tile }
export type GridBlock = Extract<Block, { kind: 'grid' }>
export type StatsBlock = Extract<Block, { kind: 'stats' }>
export type StepsBlock = Extract<Block, { kind: 'steps' }>

export interface Piece {
  id: number
  text: string
  reel: number
  row: number
}

export type Transition = 'pop' | 'cascade' | 'highlight' | 'respin'

export interface Survivor {
  fromRow: number
  toRow: number
}

export interface FreshPiece {
  row: number
  text: string
}

export interface ReelPlan {
  survivors: Survivor[]
  fresh: FreshPiece[]
}
