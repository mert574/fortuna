import type { Run } from '@fortuna/simulator'

export function percent(value: number, digits = 3): string {
  return `${(value * 100).toFixed(digits)}%`
}

export function withMargin(value: number, margin: number | undefined): string {
  if (margin === undefined) {
    return percent(value)
  }
  return `${percent(value)} ± ${percent(margin)}`
}

export function count(value: number): string {
  return value.toLocaleString('en-US')
}

export function inputText(run: Run): string {
  const { input, strategy } = run.request
  const parts: string[] = []
  if (input !== undefined && input !== null) {
    parts.push(JSON.stringify(input))
  }
  if (strategy) {
    parts.push(strategy)
  }
  return parts.join(' ')
}
