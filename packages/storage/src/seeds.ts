import { randomBytes } from 'node:crypto'
import {
  type FairSeeds,
  type PlayerId,
  type Rotation,
  type SeedCommitment,
  sha256,
} from '@fortuna/core'
import type { Database, FairSeedsTable } from './types.ts'

const SERVER_SEED_BYTES = 32

function newServerSeed(): string {
  return randomBytes(SERVER_SEED_BYTES).toString('hex')
}

function newRow(player: PlayerId, clientSeed: string, serverSeed: string): FairSeedsTable {
  return {
    player,
    server_seed: serverSeed,
    next_server_seed: newServerSeed(),
    client_seed: clientSeed,
    nonce: 0,
  }
}

function commitmentOf(row: FairSeedsTable): SeedCommitment {
  return {
    serverSeedHash: sha256(row.server_seed),
    nextServerSeedHash: sha256(row.next_server_seed),
    clientSeed: row.client_seed,
    nonce: row.nonce,
  }
}

async function currentRow(db: Database, player: PlayerId): Promise<FairSeedsTable> {
  await db
    .insertInto('fortuna_fair_seeds')
    .values(newRow(player, 'client', newServerSeed()))
    .onConflict((conflict) => conflict.doNothing())
    .execute()

  return db
    .selectFrom('fortuna_fair_seeds')
    .selectAll()
    .where('player', '=', player)
    .executeTakeFirstOrThrow()
}

/** The no-op update holds the row until the transaction ends. */
export async function lockSeed(db: Database, player: PlayerId): Promise<string | undefined> {
  const row = await db
    .updateTable('fortuna_fair_seeds')
    .set((expression) => ({ nonce: expression.ref('nonce') }))
    .where('player', '=', player)
    .returning('server_seed')
    .executeTakeFirst()
  return row?.server_seed
}

export async function takeNonce(db: Database, player: PlayerId): Promise<FairSeeds> {
  await currentRow(db, player)
  const row = await db
    .updateTable('fortuna_fair_seeds')
    .set((expression) => ({ nonce: expression('nonce', '+', 1) }))
    .where('player', '=', player)
    .returning(['server_seed', 'client_seed', 'nonce'])
    .executeTakeFirstOrThrow()

  return { serverSeed: row.server_seed, clientSeed: row.client_seed, nonce: row.nonce - 1 }
}

export async function commitment(db: Database, player: PlayerId): Promise<SeedCommitment> {
  return commitmentOf(await currentRow(db, player))
}

export async function rotate(
  db: Database,
  player: PlayerId,
  clientSeed: string,
): Promise<Rotation | 'round-open'> {
  await currentRow(db, player)
  return db.transaction().execute(async (transaction) => {
    await lockSeed(transaction, player)
    const current = await currentRow(transaction, player)
    const openRound = await transaction
      .selectFrom('fortuna_rounds')
      .select('round_id')
      .where('seed_hash', '=', sha256(current.server_seed))
      .where('status', '=', 'open')
      .executeTakeFirst()
    if (openRound) {
      return 'round-open'
    }
    const next = newRow(player, clientSeed, current.next_server_seed)
    await transaction
      .updateTable('fortuna_fair_seeds')
      .set(next)
      .where('player', '=', player)
      .execute()
    return { revealedServerSeed: current.server_seed, next: commitmentOf(next) }
  })
}
