import type { LiveSource } from '@fortuna/server'
import type { Simulator } from '@fortuna/simulator'
import type { TableStore } from '@fortuna/tables'

export interface ServerOptions {
  simulator: Simulator
  /** Where weight tables are published. Without it the table editor can't save. */
  tables?: TableStore
  /** The built client. Without it only the API is served. */
  clientDir?: string
  /** A running Fortuna server. Without it the live panel stays hidden. */
  live?: LiveSource
}

/** What the editor sees of a table. The stories stay here, because they are large. */
export interface TableDraft {
  id: string
  gameId: string
  mode: string
  mathHash: string
  rows: TableSummaryRow[]
}

export interface TableSummaryRow {
  payout: number
  tags: string[]
  weight: number
  observed: number
  stories: number
}
