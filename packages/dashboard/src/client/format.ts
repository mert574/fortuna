export function percent(value: number, digits = 3): string {
  return `${(value * 100).toFixed(digits)}%`
}

export function count(value: number): string {
  return value.toLocaleString('en-US')
}

export function chanceText(chance: number): string {
  if (chance === 0) {
    return '0%'
  }
  const value = chance * 100
  const digits = value >= 1 ? 2 : 3
  const text = value.toLocaleString('en-US', {
    maximumSignificantDigits: Math.max(digits, value >= 1 ? 4 : digits),
    maximumFractionDigits: value >= 1 ? 2 : 8,
  })
  return `${text}%`
}

export function oneIn(chance: number): string {
  if (chance <= 0) {
    return 'never'
  }
  const odds = 1 / chance
  return odds < 10 ? `1 in ${Number(odds.toFixed(1))}` : `1 in ${count(Math.round(odds))}`
}

export function titled(name: string): string {
  const spaced = name.replace(/([a-z0-9])([A-Z])/g, '$1 $2').toLowerCase()
  return spaced.charAt(0).toUpperCase() + spaced.slice(1)
}

export function points(change: number, digits = 2): string {
  const value = change * 100
  if (Math.abs(value) < 0.5 * 10 ** -digits) {
    return '±0'
  }
  return `${value > 0 ? '+' : '−'}${Math.abs(value).toFixed(digits)} pts`
}
