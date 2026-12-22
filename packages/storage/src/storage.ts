import { decode, type RoundRecord, type Step } from '@fortuna/core'
import { commit } from './commit.ts'
import { migrate } from './migrate.ts'
import { commitment, rotate, takeNonce } from './seeds.ts'
import type { Database, SqlStorage } from './types.ts'

export async function sqlStorage(db: Database, schema?: string): Promise<SqlStorage> {
  await migrate(db, schema)

  return {
    async load(roundId) {
      const row = await db
        .selectFrom('fortuna_rounds')
        .select('record')
        .where('round_id', '=', roundId)
        .executeTakeFirst()
      return row ? decode<RoundRecord>(row.record) : undefined
    },
    async steps(roundId) {
      const rows = await db
        .selectFrom('fortuna_steps')
        .select('step')
        .where('round_id', '=', roundId)
        .orderBy('revision')
        .execute()
      return rows.map((row) => decode<Step>(row.step))
    },
    async findStep(roundId, requestId) {
      const row = await db
        .selectFrom('fortuna_steps')
        .select('step')
        .where('round_id', '=', roundId)
        .where('request_id', '=', requestId)
        .executeTakeFirst()
      return row ? decode<Step>(row.step) : undefined
    },
    commit: (change) => commit(db, change),
    takeNonce: (player) => takeNonce(db, player),
    commitment: (player) => commitment(db, player),
    rotate: (player, clientSeed) => rotate(db, player, clientSeed),
    close: () => db.destroy(),
  }
}
