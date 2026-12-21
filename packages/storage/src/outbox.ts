import { type CallClaim, decode, type PendingCall } from '@fortuna/core'
import type { Database } from './types.ts'

export async function claimCalls(db: Database, claim: CallClaim): Promise<PendingCall[]> {
  const { now, until, limit } = claim
  const free = db
    .selectFrom('fortuna_outbox')
    .select('tx_id')
    .where('claimed_until', '<=', now)
    .orderBy('claimed_until')
    .limit(limit)

  // The outer condition is checked again after waiting on a row, so a claim is never shared.
  const rows = await db
    .updateTable('fortuna_outbox')
    .set({ claimed_until: until })
    .where('tx_id', 'in', free)
    .where('claimed_until', '<=', now)
    .returning('call')
    .execute()

  return rows.map((row) => decode<PendingCall>(row.call))
}
