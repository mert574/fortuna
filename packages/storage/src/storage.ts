import { decode, type Intent, type RoundRecord, type Step } from '@fortuna/core'
import { commit } from './commit.ts'
import { abandonIntent, saveIntent } from './intents.ts'
import { migrate } from './migrate.ts'
import { claimCalls } from './outbox.ts'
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
    saveIntent: (intent) => saveIntent(db, intent),
    abandonIntent: (txId, claimedUntil) => abandonIntent(db, txId, claimedUntil),
    async intentsOlderThan(time, limit) {
      const rows = await db
        .selectFrom('fortuna_intents')
        .select('intent')
        .where('status', '=', 'pending')
        .where('created_at', '<', time)
        .orderBy('created_at')
        .limit(limit)
        .execute()
      return rows.map((row) => decode<Intent>(row.intent))
    },
    async purgeAbandoned(createdBefore) {
      await db
        .deleteFrom('fortuna_intents')
        .where('status', '=', 'abandoned')
        .where('created_at', '<', createdBefore)
        .where('tx_id', 'not in', db.selectFrom('fortuna_outbox').select('tx_id'))
        .execute()
    },
    claimCalls: (claim) => claimCalls(db, claim),
    async markSent(call) {
      await db.deleteFrom('fortuna_outbox').where('tx_id', '=', call.transaction.txId).execute()
    },
    takeNonce: (player) => takeNonce(db, player),
    commitment: (player) => commitment(db, player),
    rotate: (player, clientSeed) => rotate(db, player, clientSeed),
    close: () => db.destroy(),
  }
}
