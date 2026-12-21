import type { FairStorage } from '@fortuna/core'
import type { Kysely } from 'kysely'

export interface RoundsTable {
  round_id: string
  revision: number
  status: 'open' | 'ended'
  seed_hash: string | null
  record: string
}

export interface StepsTable {
  round_id: string
  revision: number
  request_id: string
  step: string
}

export interface IntentsTable {
  tx_id: string
  status: 'pending' | 'abandoned'
  created_at: number
  intent: string
}

export interface OutboxTable {
  tx_id: string
  claimed_until: number
  call: string
}

export interface FairSeedsTable {
  player: string
  server_seed: string
  next_server_seed: string
  client_seed: string
  nonce: number
}

export interface Tables {
  fortuna_rounds: RoundsTable
  fortuna_steps: StepsTable
  fortuna_intents: IntentsTable
  fortuna_outbox: OutboxTable
  fortuna_fair_seeds: FairSeedsTable
}

export type Database = Kysely<Tables>

export interface SqlStorage extends FairStorage {
  close(): Promise<void>
}

export interface PostgresOptions {
  schema?: string
}
