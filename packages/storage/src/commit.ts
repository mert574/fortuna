import { type Commit, type CommitResult, encode, type RoundRecord, sha256 } from '@fortuna/core'
import { lockSeed } from './seeds.ts'
import type { Database } from './types.ts'

class Rejected extends Error {
  readonly result: CommitResult

  constructor(result: CommitResult) {
    super(result)
    this.result = result
  }
}

export async function commit(db: Database, change: Commit): Promise<CommitResult> {
  try {
    await db.transaction().execute((transaction) => write(transaction, change))
    return 'ok'
  } catch (error) {
    if (error instanceof Rejected) {
      return error.result
    }
    throw error
  }
}

async function write(db: Database, change: Commit): Promise<void> {
  const { record, step, credits, intentTxIds, claimCreditsUntil } = change
  if (await isSeedRotated(db, record)) {
    throw new Rejected('seed-rotated')
  }
  const wroteRound = await writeRound(db, record)

  const repeated = await db
    .selectFrom('fortuna_steps')
    .select('revision')
    .where('round_id', '=', record.roundId)
    .where('request_id', '=', step.requestId)
    .executeTakeFirst()
  if (repeated) {
    throw new Rejected('duplicate')
  }
  if (!wroteRound) {
    throw new Rejected('conflict')
  }

  await db
    .insertInto('fortuna_steps')
    .values({
      round_id: record.roundId,
      revision: record.revision,
      request_id: step.requestId,
      step: encode(step),
    })
    .execute()

  for (const txId of intentTxIds) {
    const consumed = await db
      .deleteFrom('fortuna_intents')
      .where('tx_id', '=', txId)
      .where('status', '=', 'pending')
      .executeTakeFirst()
    if (consumed.numDeletedRows === 0n) {
      throw new Rejected('abandoned')
    }
  }

  for (const transaction of credits) {
    await db
      .insertInto('fortuna_outbox')
      .values({
        tx_id: transaction.txId,
        claimed_until: claimCreditsUntil,
        call: encode({ kind: 'credit', transaction }),
      })
      .execute()
  }
}

async function isSeedRotated(db: Database, record: RoundRecord): Promise<boolean> {
  const { revision, proof, snapshot } = record
  if (revision !== 1 || typeof proof?.['serverSeedHash'] !== 'string') {
    return false
  }
  const serverSeed = await lockSeed(db, snapshot.players[0] ?? '')
  return serverSeed === undefined || sha256(serverSeed) !== proof['serverSeedHash']
}

async function writeRound(db: Database, record: RoundRecord): Promise<boolean> {
  const { roundId, revision, status, proof } = record
  const seedHash = proof?.['serverSeedHash']
  const row = {
    revision,
    status,
    seed_hash: typeof seedHash === 'string' ? seedHash : null,
    record: encode(record),
  }
  if (revision === 1) {
    const inserted = await db
      .insertInto('fortuna_rounds')
      .values({ round_id: roundId, ...row })
      .onConflict((conflict) => conflict.doNothing())
      .executeTakeFirst()
    return inserted.numInsertedOrUpdatedRows === 1n
  }
  const updated = await db
    .updateTable('fortuna_rounds')
    .set(row)
    .where('round_id', '=', roundId)
    .where('revision', '=', revision - 1)
    .executeTakeFirst()
  return updated.numUpdatedRows === 1n
}
