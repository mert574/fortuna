import type { Block } from '@fortuna/simulator'
import type { Component } from 'vue'
import type { Run, Stats } from '@fortuna/simulator'
import type { TableSummaryRow } from '../server/types.ts'

export interface Series {
  name: string
  color: string
  values: number[]
}

/** A run with the number the user knows it by. */
export interface NumberedRun {
  run: Run
  number: number
  color: string
}

/** Settings of a run, keyed by readable names. */
export type Settings = Record<string, string>

export interface Measure {
  label: string
  help: string
  value: (stats: Stats) => number
  text: (value: number) => string
  /** How to write a difference, when it reads differently from a value. */
  change?: (value: number) => string
  margin?: (stats: Stats) => number | undefined
}

export interface SolveRequest {
  weights: number[]
  targetRtp: number
  costMultiplier: number
  locked: number[]
}

export interface TableSummary {
  gameId: string
  mode: string
  mathHash: string
  rows: TableSummaryRow[]
}

export interface Headline {
  rtp: number
  hitRate: number
  volatility: number
  maxPayout: number
  maxChance: number
}

export interface ExportRow {
  payout: number
  tags: string[]
  weight: number
}

export interface GameUi {
  blocks?: Partial<Record<Block['kind'], Component>>
}
