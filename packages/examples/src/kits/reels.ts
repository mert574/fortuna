import type { Rng } from '@fortuna/core'
import type { Board, BoardSize, Paytable, Position, Strips, SymbolCounts, Win } from './types.ts'

const WILD = 'WILD'

/** Spreads each symbol evenly along the strip. */
export function buildStrip(counts: SymbolCounts): string[] {
  return Object.entries(counts)
    .flatMap(([symbol, count]) => {
      return Array.from({ length: count }, (_, index) => ({
        symbol,
        place: (index + 0.5) / count,
      }))
    })
    .toSorted((left, right) => left.place - right.place)
    .map(({ symbol }) => symbol)
}

// A window of neighbouring symbols from a random stop, as on a physical reel.
function window(rng: Rng, strip: readonly string[], length: number): string[] {
  const stop = rng.intBelow(strip.length)
  return Array.from({ length }, (_, row) => strip[(stop + row) % strip.length] as string)
}

export function spin(rng: Rng, strips: Strips, { rows }: BoardSize): Board {
  return strips.map((strip) => window(rng, strip, rows))
}

/** Removes the winning symbols, lets the rest fall and fills the top from the strips. */
export function cascade(rng: Rng, board: Board, win: Win, strips: Strips): Board {
  return board.map((symbols, reel) => {
    const kept = symbols.filter((_, row) => {
      return !win.positions.some(([atReel, atRow]) => atReel === reel && atRow === row)
    })
    const missing = symbols.length - kept.length
    if (missing === 0) {
      return kept
    }
    return [...window(rng, strips[reel] ?? [], missing), ...kept]
  })
}

/**
 * A symbol pays when it shows on neighbouring reels from the left.
 * Its pay is multiplied by the number of ways it can be traced across those reels.
 */
export function evaluateWays(board: Board, paytable: Paytable): Win {
  let totalHundredths = 0n
  const positions = new Map<string, Position>()

  for (const [symbol, pays] of Object.entries(paytable)) {
    const matches: Position[][] = []
    for (const [reel, symbols] of board.entries()) {
      const found = symbols.flatMap((shown, row): Position[] => {
        return shown === symbol || shown === WILD ? [[reel, row]] : []
      })
      if (found.length === 0) {
        break
      }
      matches.push(found)
    }

    const pay = pays[matches.length]
    if (pay) {
      const ways = matches.reduce((product, found) => product * found.length, 1)
      totalHundredths += BigInt(pay * ways)
      for (const position of matches.flat()) {
        positions.set(position.join(), position)
      }
    }
  }
  return { totalHundredths, positions: [...positions.values()] }
}
