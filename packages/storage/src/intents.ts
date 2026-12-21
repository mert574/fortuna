import { decode, encode, type Intent, type IntentResult, type PendingCall } from '@fortuna/core'
import type { Database } from './types.ts'

export async function saveIntent(db: Database, intent: Intent): Promise<IntentResult> {
  const { txId, roundId } = intent.transaction
  return db.transaction().execute(async (transaction) => {
    const inserted = await transaction
      .insertInto('fortuna_intents')
      .values({
        tx_id: txId,
        status: 'pending',
        created_at: intent.createdAt,
        intent: encode(intent),
      })
      .onConflict((conflict) => conflict.doNothing())
      .executeTakeFirst()
    const isNew = inserted.numInsertedOrUpdatedRows === 1n

    // The no-op update holds the row, so a commit or abandon can't remove it halfway.
    const row = await transaction
      .updateTable('fortuna_intents')
      .set((expression) => ({ status: expression.ref('status') }))
      .where('tx_id', '=', txId)
      .returning(['status', 'intent'])
      .executeTakeFirst()

    const committed = await transaction
      .selectFrom('fortuna_steps')
      .select('revision')
      .where('round_id', '=', roundId)
      .where('request_id', '=', intent.requestId)
      .executeTakeFirst()
    if (committed) {
      if (isNew) {
        await transaction.deleteFrom('fortuna_intents').where('tx_id', '=', txId).execute()
      }
      return 'duplicate'
    }
    if (!row || row.status === 'abandoned') {
      return 'abandoned'
    }
    if (decode<Intent>(row.intent).fingerprint !== intent.fingerprint) {
      return 'mismatch'
    }
    await transaction
      .updateTable('fortuna_intents')
      .set({ created_at: intent.createdAt })
      .where('tx_id', '=', txId)
      .execute()
    return 'ok'
  })
}

export async function abandonIntent(
  db: Database,
  txId: string,
  claimedUntil: number,
): Promise<PendingCall | undefined> {
  return db.transaction().execute(async (transaction) => {
    const abandoned = await transaction
      .updateTable('fortuna_intents')
      .set({ status: 'abandoned' })
      .where('tx_id', '=', txId)
      .where('status', '=', 'pending')
      .returning('intent')
      .executeTakeFirst()
    if (!abandoned) {
      return undefined
    }
    const { transaction: stake } = decode<Intent>(abandoned.intent)
    const refund: PendingCall = { kind: 'refund', transaction: stake }
    await transaction
      .insertInto('fortuna_outbox')
      .values({ tx_id: txId, claimed_until: claimedUntil, call: encode(refund) })
      .execute()
    return refund
  })
}
