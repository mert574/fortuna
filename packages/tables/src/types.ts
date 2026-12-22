import type { OutcomeTable } from '@fortuna/core'

/** The part of a table row that the numbers need. */
export interface WeightedRow {
  payout: number
  weight: number
}

export interface TableStats {
  totalWeight: number
  /** Paid back on average, out of everything staked. */
  rtp: number
  hitRate: number
  /** Standard deviation of what a round returns. */
  volatility: number
  /** The biggest payout in the table, as a multiple of the base bet. */
  maxPayout: number
  /** Chance of each row, in the order of the rows. */
  chances: number[]
}

export interface GroupableRow extends WeightedRow {
  tags: readonly string[]
  observed: number
}

/** The rows of one component that land in one band. This is what the editor works with. */
export interface Group {
  key: string
  component: string
  band: number
  bandLabel: string
  /** The rows in this group, by index. */
  indices: number[]
  chance: number
  /** What the group adds to the RTP. */
  rtp: number
}

export interface Component {
  name: string
  chance: number
  rtp: number
  groups: Group[]
}

export interface SampleError {
  /** Rounds the table was built from. */
  rounds: number
  /** The RTP of the build, before any weight was changed. */
  rtp: number
  /** Half width of the 95% interval around that RTP. */
  margin: number
  /** Rows seen once, which stand for a rare win that the build only just caught. */
  thinRows: number
  /** The share of the built RTP that those rows carry. */
  thinShare: number
}

export interface GroupChange {
  chance: number
  rtp: number
}

export interface SolveOptions {
  targetRtp: number
  /** What a round costs, in bets. Modes such as a bonus buy cost more than one. */
  costMultiplier?: number
  /** Rows whose chance stays the same, by index. */
  locked?: readonly number[]
}

export interface SolveResult {
  /** The new weights, in the order of the rows. */
  weights: number[]
  rtp: number
}

export interface SettingOptions {
  targetRtp: number
  /** The smallest and biggest value to try. */
  low: number
  high: number
  /** Gives the RTP for a value. It must grow as the value grows. */
  measure(value: number): Promise<number> | number
  /** Stops once the RTP is this close. */
  tolerance?: number
  maxSteps?: number
}

export interface TableVersion {
  version: number
  /** The hash of the table, which rounds drawn from it record. */
  hash: string
  note: string
  publishedAt: number
}

export interface StoredVersion extends TableVersion {
  table: OutcomeTable
}

export interface TableStore {
  /** Saves a new version. Earlier versions never change. */
  publish(table: OutcomeTable, note: string): Promise<TableVersion>
  versions(gameId: string, mode: string): Promise<TableVersion[]>
  get(gameId: string, mode: string, version: number): Promise<OutcomeTable | undefined>
  /** The latest version of every table, ready for the engine. */
  live(): Promise<OutcomeTable[]>
}
