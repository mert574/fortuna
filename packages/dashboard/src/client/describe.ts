import type { Run } from '@fortuna/simulator'
import type { Settings } from './types.ts'

const MAX_VALUE_LENGTH = 40

/** Turns "mineCount" into "mine count". */
export function humanize(name: string): string {
  return name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
}

function shorten(value: unknown): string {
  const text = typeof value === 'string' ? value : JSON.stringify(value)
  if (text.length <= MAX_VALUE_LENGTH) {
    return text
  }
  return `${text.slice(0, MAX_VALUE_LENGTH)}…`
}

function entries(value: unknown, prefix: string): Settings {
  if (typeof value !== 'object' || value === null) {
    return {}
  }
  const named = Object.entries(value).map(([key, item]) => {
    return [`${prefix}${humanize(key)}`, shorten(item)]
  })
  return Object.fromEntries(named)
}

function settingsOf(run: Run): Settings {
  const { mode, input, strategy, method } = run.request
  const settings: Settings = { mode, ...entries(input, '') }
  if (strategy) {
    settings.strategy = humanize(strategy)
  }
  settings.method = method === 'exact' ? 'exact' : 'simulated'
  return settings
}

/**
 * Settings of each run that are worth showing: input and strategy always,
 * everything else only when the runs differ in it.
 */
export function describeRuns(runs: readonly Run[]): Settings[] {
  const all = runs.map((run) => {
    const math = run.mathJson ? entries(JSON.parse(run.mathJson), 'math: ') : {}
    return { ...settingsOf(run), ...math }
  })
  const keys = [...new Set(all.flatMap(Object.keys))]
  const always = new Set([
    'strategy',
    ...runs.flatMap((run) => Object.keys(entries(run.request.input, ''))),
  ])
  const shown = keys.filter((key) => {
    return always.has(key) || new Set(all.map((settings) => settings[key])).size > 1
  })
  return all.map((settings) => {
    return Object.fromEntries(shown.map((key) => [key, settings[key] ?? '–']))
  })
}
