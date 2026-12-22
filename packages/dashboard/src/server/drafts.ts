import type { OutcomeTable } from '@fortuna/core'
import type { TableDraft, TableSummaryRow } from './types.ts'

const MAX_DRAFTS = 20

export function summarize(rows: OutcomeTable['rows']): TableSummaryRow[] {
  return rows.map(({ payout, tags, weight, observed, stories }) => {
    return { payout, tags, weight, observed, stories: stories.length }
  })
}

export function createDrafts() {
  const tables = new Map<string, OutcomeTable>()

  return {
    add(table: OutcomeTable): TableDraft {
      const id = crypto.randomUUID()
      tables.set(id, table)
      for (const old of [...tables.keys()].slice(0, Math.max(tables.size - MAX_DRAFTS, 0))) {
        tables.delete(old)
      }
      const { gameId, mode, mathHash, rows } = table
      return { id, gameId, mode, mathHash, rows: summarize(rows) }
    },

    story(id: string, row: number, story: number): number[] {
      const draws = tables.get(id)?.rows[row]?.stories[story]
      if (!draws) {
        throw new Error('No such story. The draft may be gone')
      }
      return draws
    },

    withWeights(id: string, weights: readonly number[]): OutcomeTable {
      const table = tables.get(id)
      if (!table) {
        throw new Error('This draft is gone. Build or open the table again')
      }
      if (weights.length !== table.rows.length) {
        throw new Error('There must be one weight for every row')
      }
      return { ...table, rows: table.rows.map((row, at) => ({ ...row, weight: weights[at] ?? 0 })) }
    },
  }
}
