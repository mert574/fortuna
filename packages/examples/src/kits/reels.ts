import type { Rng } from '@fortuna/core'
import type {
  Board,
  BoardSize,
  FreeSpinsOptions,
  Paylines,
  Paytable,
  Position,
  Strips,
  SymbolCounts,
  Win,
} from './types.ts'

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

export function buildShuffledStrip(counts: SymbolCounts, seed: number): string[] {
  const strip = Object.entries(counts).flatMap(([symbol, count]) => Array(count).fill(symbol))
  let state = seed
  const next = () => {
    state = (state + 0x6d2b79f5) | 0
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state)
    mixed = (mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed)) ^ mixed
    return ((mixed ^ (mixed >>> 14)) >>> 0) / 2 ** 32
  }
  for (let at = strip.length - 1; at > 0; at--) {
    const other = Math.floor(next() * (at + 1))
    ;[strip[at], strip[other]] = [strip[other], strip[at]]
  }
  return strip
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

export function evaluateLines(board: Board, paytable: Paytable, lines: Paylines): Win {
  let totalHundredths = 0n
  const positions = new Map<string, Position>()

  for (const line of lines) {
    const shown = line.map((row, reel) => board[reel]?.[row] ?? '')
    const symbol = shown.find((candidate) => candidate !== WILD)
    const pays = symbol === undefined ? undefined : paytable[symbol]
    if (!pays) {
      continue
    }
    let run = 0
    while (run < shown.length && (shown[run] === symbol || shown[run] === WILD)) {
      run++
    }
    const pay = pays[run]
    if (pay) {
      totalHundredths += BigInt(pay)
      for (let reel = 0; reel < run; reel++) {
        const position: Position = [reel, line[reel] as number]
        positions.set(position.join(), position)
      }
    }
  }
  return { totalHundredths, positions: [...positions.values()] }
}

const NEIGHBOURS: readonly (readonly [number, number])[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
]

export function evaluateClusters(board: Board, paytable: Paytable): Win {
  let totalHundredths = 0n
  const positions: Position[] = []
  const seen = new Set<string>()

  for (const [startReel, symbols] of board.entries()) {
    for (const [startRow, symbol] of symbols.entries()) {
      const pays = paytable[symbol]
      if (!pays || seen.has(`${startReel},${startRow}`)) {
        continue
      }
      const group: Position[] = []
      const queue: Position[] = [[startReel, startRow]]
      seen.add(`${startReel},${startRow}`)
      for (let next = queue.shift(); next; next = queue.shift()) {
        group.push(next)
        for (const [stepReel, stepRow] of NEIGHBOURS) {
          const reel = next[0] + stepReel
          const row = next[1] + stepRow
          if (board[reel]?.[row] === symbol && !seen.has(`${reel},${row}`)) {
            seen.add(`${reel},${row}`)
            queue.push([reel, row])
          }
        }
      }
      const size = Object.keys(pays)
        .map(Number)
        .filter((listed) => listed <= group.length)
        .reduce((largest, listed) => Math.max(largest, listed), 0)
      const pay = pays[size]
      if (pay) {
        totalHundredths += BigInt(pay)
        positions.push(...group)
      }
    }
  }
  return { totalHundredths, positions }
}

export function evaluateScatterPays(board: Board, paytable: Paytable): Win {
  let totalHundredths = 0n
  const positions: Position[] = []

  for (const [symbol, pays] of Object.entries(paytable)) {
    const found = board.flatMap((symbols, reel) => {
      return symbols.flatMap((shown, row): Position[] => (shown === symbol ? [[reel, row]] : []))
    })
    const size = Object.keys(pays)
      .map(Number)
      .filter((listed) => listed <= found.length)
      .reduce((largest, listed) => Math.max(largest, listed), 0)
    const pay = pays[size]
    if (pay) {
      totalHundredths += BigInt(pay)
      positions.push(...found)
    }
  }
  return { totalHundredths, positions }
}

export function playSpins({ spins, play, isOver }: FreeSpinsOptions): number {
  let left = spins
  let played = 0
  while (left > 0 && !isOver()) {
    left--
    played++
    left += play(played)
  }
  return played
}
