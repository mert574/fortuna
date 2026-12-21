import { describe, expect, test } from 'vitest'
import { decode, encode, percent, ratio } from '../src/index.ts'
import { SeededRng } from '../src/random.ts'

const SEED = 'ab'.repeat(32)

describe('ratio', () => {
  test('multiplies exactly and rounds money down', () => {
    expect(percent(99).times(ratio(100, 3)).applyTo(100n)).toBe(3300n)
    expect(ratio(2, 3).applyTo(100n)).toBe(66n)
  })

  test('picks the smaller value', () => {
    expect(ratio(1, 2).min(ratio(1, 3))).toEqual(ratio(1, 3))
  })
})

describe('seeded randomness', () => {
  test('gives the same numbers for the same seed and position', () => {
    const first = new SeededRng(SEED)
    first.intBelow(10)
    const resumed = new SeededRng(SEED, first.position)

    expect(resumed.intBelow(1000)).toBe(first.intBelow(1000))
  })

  test('spreads results evenly', () => {
    const rng = new SeededRng(SEED)
    const counts = Array.from({ length: 6 }, () => 0)
    for (let draw = 0; draw < 60_000; draw++) {
      const face = rng.intBelow(6)
      counts[face] = (counts[face] ?? 0) + 1
    }

    for (const count of counts) {
      expect(count).toBeGreaterThan(9_500)
      expect(count).toBeLessThan(10_500)
    }
  })

  test('shuffles without losing items', () => {
    const items = [1, 2, 3, 4, 5]

    expect(new SeededRng(SEED).shuffle(items).toSorted()).toEqual(items)
    expect(items).toEqual([1, 2, 3, 4, 5])
  })

  test('accepts the full 32 bit range and nothing above', () => {
    expect(() => new SeededRng(SEED).intBelow(2 ** 32)).not.toThrow()
    expect(() => new SeededRng(SEED).intBelow(2 ** 32 + 1)).toThrow(RangeError)
  })
})

test('bigint values survive encoding', () => {
  expect(decode(encode({ amount: 12n }))).toEqual({ amount: 12n })
})
