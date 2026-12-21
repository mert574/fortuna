export function percent(value: number, digits = 3): string {
  return `${(value * 100).toFixed(digits)}%`
}

export function count(value: number): string {
  return value.toLocaleString('en-US')
}
