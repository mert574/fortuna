import type { Run, Stats } from '@fortuna/simulator'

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
