import { describe, expect, test } from 'vitest'
import {
  buildShuffledStrip,
  evaluateClusters,
  evaluateLines,
  evaluateScatterPays,
  playSpins,
} from '../src/kits/reels.ts'

const PAYS = { A: { 3: 10, 4: 40, 5: 100 }, B: { 3: 5, 4: 20, 5: 50 } }
const MIDDLE = [1, 1, 1, 1, 1]
const TOP = [0, 0, 0, 0, 0]

describe('evaluateLines', () => {
  test('pays a run from the left reel on each line', () => {
    const board = [
      ['B', 'A', 'B'],
      ['B', 'A', 'B'],
      ['B', 'A', 'A'],
      ['A', 'B', 'A'],
      ['A', 'B', 'A'],
    ]
    const win = evaluateLines(board, PAYS, [MIDDLE, TOP])
    // The middle line is A A A B B, so three As. The top line is B B B A A, so three Bs.
    expect(win.totalHundredths).toBe(15n)
    expect(win.positions).toHaveLength(6)
  })

  test('lets wilds stand in, also at the start of the line', () => {
    const board = [['WILD'], ['WILD'], ['B'], ['B'], ['C']]
    const win = evaluateLines(board, PAYS, [[0, 0, 0, 0, 0]])
    expect(win.totalHundredths).toBe(20n)
  })

  test('does not pay a run that is too short', () => {
    const board = [['A'], ['A'], ['B'], ['A'], ['A']]
    expect(evaluateLines(board, PAYS, [[0, 0, 0, 0, 0]]).totalHundredths).toBe(0n)
  })
})

describe('evaluateClusters', () => {
  test('pays touching groups by size and ignores diagonals', () => {
    const board = [
      ['A', 'A', 'B'],
      ['A', 'B', 'B'],
      ['B', 'A', 'B'],
    ]
    const win = evaluateClusters(board, { A: { 3: 10 }, B: { 3: 5 } })
    // A: three touch on the left and the fourth is alone. B: four touch and the last is alone.
    expect(win.totalHundredths).toBe(15n)
    expect(win.positions).toHaveLength(7)
  })

  test('uses the largest listed size that fits', () => {
    const board = [['A', 'A', 'A', 'A', 'A', 'A']]
    expect(evaluateClusters(board, { A: { 3: 1, 5: 9 } }).totalHundredths).toBe(9n)
  })
})

describe('playSpins', () => {
  test('adds the spins a spin wins and stops at the limit', () => {
    const wins = [0, 2, 0, 0, 0, 0]
    const played = playSpins({ spins: 2, play: (spin) => wins[spin - 1] ?? 0, isOver: () => false })
    expect(played).toBe(4)
    const limited = playSpins({ spins: 5, play: () => 0, isOver: () => true })
    expect(limited).toBe(0)
  })
})

describe('evaluateScatterPays', () => {
  const SCATTER_PAYS = { A: { 8: 10, 10: 25 }, B: { 8: 5 } }

  test('pays a symbol wherever it shows and takes all of them', () => {
    const board = [
      ['A', 'A', 'A', 'B'],
      ['A', 'A', 'A', 'B'],
      ['A', 'A', 'B', 'C'],
    ]
    const win = evaluateScatterPays(board, SCATTER_PAYS)
    expect(win.totalHundredths).toBe(10n)
    expect(win.positions).toHaveLength(8)
  })

  test('uses the highest tier reached and adds symbols together', () => {
    const board = [
      ['A', 'A', 'A', 'A', 'A'],
      ['A', 'A', 'A', 'A', 'A'],
      ['B', 'B', 'B', 'B', 'B'],
      ['B', 'B', 'B', 'C', 'C'],
    ]
    expect(evaluateScatterPays(board, SCATTER_PAYS).totalHundredths).toBe(30n)
  })

  test('pays nothing below the first tier', () => {
    const board = [['A', 'A', 'A', 'A', 'A', 'A', 'A', 'B']]
    expect(evaluateScatterPays(board, SCATTER_PAYS).totalHundredths).toBe(0n)
  })
})

describe('buildShuffledStrip', () => {
  test('keeps the counts and gives the same order for the same seed', () => {
    const strip = buildShuffledStrip({ A: 5, B: 3 }, 7)
    expect(strip.filter((symbol) => symbol === 'A')).toHaveLength(5)
    expect(strip).toHaveLength(8)
    expect(buildShuffledStrip({ A: 5, B: 3 }, 7)).toEqual(strip)
  })
})
