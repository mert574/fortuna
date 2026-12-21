import SqliteDatabase from 'better-sqlite3'
import { CompiledQuery, Kysely, PostgresDialect, SqliteDialect } from 'kysely'
import { Pool } from 'pg'
import { sqlStorage } from './storage.ts'
import type { PostgresOptions, SqlStorage, Tables } from './types.ts'

export { sqlStorage }
export type * from './types.ts'

const BUSY_RETRIES = 50

// Switching a new file to WAL can report busy without waiting when several processes open it.
async function useWriteAheadLog(database: SqliteDatabase.Database): Promise<void> {
  for (let attempt = 1; ; attempt++) {
    try {
      database.pragma('journal_mode = WAL')
      return
    } catch (error) {
      if (attempt >= BUSY_RETRIES) {
        throw error
      }
      await new Promise((resolve) => setTimeout(resolve, attempt * 2))
    }
  }
}

export async function sqliteStorage(path: string): Promise<SqlStorage> {
  const database = new SqliteDatabase(path)
  database.pragma('busy_timeout = 5000')
  await useWriteAheadLog(database)
  database.pragma('synchronous = FULL')
  return sqlStorage(new Kysely<Tables>({ dialect: new SqliteDialect({ database }) }))
}

// Keeps our tables away from the developer's own, and out of sight of their migration tool.
const DEFAULT_SCHEMA = 'fortuna'
const SCHEMA_NAME = /^[a-z_][a-z0-9_]*$/

export async function postgresStorage(
  connectionString: string,
  { schema = DEFAULT_SCHEMA }: PostgresOptions = {},
): Promise<SqlStorage> {
  if (!SCHEMA_NAME.test(schema)) {
    throw new Error(`Invalid schema name ${schema}`)
  }
  const pool = new Pool({ connectionString })
  // Without a listener, a dropped idle connection would crash the process.
  pool.on('error', (error) => console.error('Postgres connection lost', error))
  const dialect = new PostgresDialect({
    pool,
    async onCreateConnection(connection) {
      const level = 'set session characteristics as transaction isolation level read committed'
      await connection.executeQuery(CompiledQuery.raw(level))
      await connection.executeQuery(CompiledQuery.raw(`set search_path to ${schema}`))
    },
  })
  const db = new Kysely<Tables>({ dialect })
  try {
    return await sqlStorage(db, schema)
  } catch (error) {
    await db.destroy()
    throw error
  }
}
