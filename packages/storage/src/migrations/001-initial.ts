import { type Kysely, sql } from 'kysely'

// Fortuna has no users yet, so change this file instead of adding migrations.
export async function up(db: Kysely<unknown>): Promise<void> {
  await db.schema
    .createTable('fortuna_rounds')
    .addColumn('round_id', 'text', (column) => column.primaryKey())
    .addColumn('revision', 'integer', (column) => column.notNull())
    .addColumn('status', 'text', (column) => column.notNull())
    .addColumn('seed_hash', 'text')
    .addColumn('record', 'text', (column) => column.notNull())
    .execute()

  await db.schema
    .createTable('fortuna_steps')
    .addColumn('round_id', 'text', (column) => column.notNull())
    .addColumn('revision', 'integer', (column) => column.notNull())
    .addColumn('request_id', 'text', (column) => column.notNull())
    .addColumn('step', 'text', (column) => column.notNull())
    .addPrimaryKeyConstraint('fortuna_steps_key', ['round_id', 'revision'])
    .addUniqueConstraint('fortuna_steps_request', ['round_id', 'request_id'])
    .execute()

  await db.schema
    .createTable('fortuna_intents')
    .addColumn('tx_id', 'text', (column) => column.primaryKey())
    .addColumn('status', 'text', (column) => column.notNull())
    .addColumn('created_at', 'bigint', (column) => column.notNull())
    .addColumn('intent', 'text', (column) => column.notNull())
    .execute()

  await db.schema
    .createTable('fortuna_outbox')
    .addColumn('tx_id', 'text', (column) => column.primaryKey())
    .addColumn('claimed_until', 'bigint', (column) => column.notNull())
    .addColumn('call', 'text', (column) => column.notNull())
    .execute()

  await db.schema
    .createTable('fortuna_fair_seeds')
    .addColumn('player', 'text', (column) => column.primaryKey())
    .addColumn('server_seed', 'text', (column) => column.notNull())
    .addColumn('next_server_seed', 'text', (column) => column.notNull())
    .addColumn('client_seed', 'text', (column) => column.notNull())
    .addColumn('nonce', 'integer', (column) => column.notNull())
    .execute()

  await db.schema
    .createIndex('fortuna_open_rounds_by_seed')
    .on('fortuna_rounds')
    .column('seed_hash')
    .where(sql<boolean>`status = 'open'`)
    .execute()

  await db.schema
    .createIndex('fortuna_pending_intents_by_age')
    .on('fortuna_intents')
    .column('created_at')
    .where(sql<boolean>`status = 'pending'`)
    .execute()

  await db.schema
    .createIndex('fortuna_abandoned_intents_by_age')
    .on('fortuna_intents')
    .column('created_at')
    .where(sql<boolean>`status = 'abandoned'`)
    .execute()

  await db.schema
    .createIndex('fortuna_outbox_by_claim')
    .on('fortuna_outbox')
    .column('claimed_until')
    .execute()
}
