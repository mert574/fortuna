import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { type OutcomeTable, tableHash } from '@fortuna/core'
import type { StoredVersion, TableStore, TableVersion } from './types.ts'

const MAX_ATTEMPTS = 20

function isMissing(error: unknown): boolean {
  return error instanceof Error && 'code' in error && error.code === 'ENOENT'
}

export function fileTableStore(directory: string, clock = Date.now): TableStore {
  function folderName(kind: string, name: string): string {
    if (name === '' || name === '.' || name === '..') {
      throw new RangeError(`Invalid ${kind}`)
    }
    return encodeURIComponent(name)
  }

  function place(gameId: string, mode: string): string {
    return join(directory, folderName('game id', gameId), folderName('mode', mode))
  }

  async function numbers(folder: string): Promise<number[]> {
    try {
      const names = await readdir(folder)
      return names.flatMap((name) => (/^\d+\.json$/.test(name) ? [Number.parseInt(name, 10)] : []))
    } catch (error) {
      if (isMissing(error)) {
        return []
      }
      throw error
    }
  }

  async function read(folder: string, version: number): Promise<StoredVersion> {
    return JSON.parse(await readFile(join(folder, `${version}.json`), 'utf8')) as StoredVersion
  }

  async function publish(table: OutcomeTable, note: string): Promise<TableVersion> {
    const folder = place(table.gameId, table.mode)
    await mkdir(folder, { recursive: true })
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt++) {
      const version = Math.max(0, ...(await numbers(folder))) + 1
      const stored: StoredVersion = {
        version,
        hash: tableHash(table),
        note,
        publishedAt: clock(),
        table,
      }
      try {
        await writeFile(join(folder, `${version}.json`), JSON.stringify(stored), { flag: 'wx' })
        const { table: _table, ...details } = stored
        return details
      } catch (error) {
        if (!(error instanceof Error && 'code' in error && error.code === 'EEXIST')) {
          throw error
        }
      }
    }
    throw new Error('Could not find a free version number')
  }

  async function versions(gameId: string, mode: string): Promise<TableVersion[]> {
    const folder = place(gameId, mode)
    const found = await Promise.all((await numbers(folder)).map((number) => read(folder, number)))
    return found
      .map(({ table: _table, ...details }) => details)
      .toSorted((left, right) => right.version - left.version)
  }

  return {
    publish,
    versions,
    async get(gameId, mode, version) {
      try {
        return (await read(place(gameId, mode), version)).table
      } catch (error) {
        if (isMissing(error)) {
          return undefined
        }
        throw error
      }
    },
    async live() {
      const tables: OutcomeTable[] = []
      for (const game of await readdir(directory).catch(() => [])) {
        for (const mode of await readdir(join(directory, game))) {
          const folder = join(directory, game, mode)
          const latest = Math.max(0, ...(await numbers(folder)))
          if (latest > 0) {
            tables.push((await read(folder, latest)).table)
          }
        }
      }
      return tables
    },
  }
}
