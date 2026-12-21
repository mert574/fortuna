import type { Color } from './types.ts'

const LAST_RED = 7

export function colorOf(number: number): Color {
  if (number === 0) {
    return 'green'
  }
  if (number <= LAST_RED) {
    return 'red'
  }
  return 'black'
}
