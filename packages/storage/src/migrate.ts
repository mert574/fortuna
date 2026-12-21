import { Migrator } from 'kysely/migration'
import { migrations } from './migrations/index.ts'
import type { Database } from './types.ts'

const ATTEMPTS = 5

export async function migrate(db: Database, schema?: string): Promise<void> {
  const migrator = new Migrator({
    db,
    provider: { getMigrations: async () => migrations },
    // Our own names, so migrations of the developer's app in the same database don't mix with ours.
    migrationTableName: 'fortuna_migration',
    migrationLockTableName: 'fortuna_migration_lock',
    // Without a schema, Kysely takes a table in any Postgres schema to be this one.
    ...(schema && { migrationTableSchema: schema }),
  })

  // SQLite has no migration lock, so another process can get there first. Trying again settles it.
  for (let attempt = 1; ; attempt++) {
    const { error } = await migrator.migrateToLatest()
    if (!error) {
      return
    }
    if (attempt >= ATTEMPTS) {
      throw error
    }
    await new Promise((resolve) => setTimeout(resolve, attempt * 20))
  }
}
