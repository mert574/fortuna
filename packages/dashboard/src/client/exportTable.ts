import { type Group, PAYOUT_UNIT, BANDS } from '@fortuna/tables'
import { componentName } from '@fortuna/tables'
import type { ExportRow } from './types.ts'

function download(name: string, text: string) {
  const link = document.createElement('a')
  link.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }))
  link.download = name
  link.click()
  URL.revokeObjectURL(link.href)
}

const csv = (lines: (string | number)[][]) => {
  return lines.map((line) => line.map((cell) => JSON.stringify(cell)).join(',')).join('\n') + '\n'
}

export function downloadLookup(name: string, rows: readonly ExportRow[]) {
  const lines = rows.map((row, id) => [
    id,
    row.weight,
    row.payout / PAYOUT_UNIT,
    componentName(row.tags),
  ])
  download(`${name}-lookup.csv`, csv([['id', 'weight', 'payout', 'component'], ...lines]))
}

export function downloadSummary(name: string, groups: readonly Group[]) {
  const lines = groups.map((group) => [
    group.component,
    BANDS[group.band]?.label ?? '',
    group.indices.length,
    group.chance,
    group.rtp,
  ])
  const header = ['component', 'band', 'results', 'chance', 'rtp']
  download(`${name}-summary.csv`, csv([header, ...lines]))
}
