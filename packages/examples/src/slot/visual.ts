import type { Block, Frame, Visual } from '@fortuna/simulator'
import type { Board, Position } from '../kits/types.ts'
import { MOST_SCATTERS_AWARDED, slot } from './game.ts'
import { countScatters, SCATTERS_TO_TRIGGER } from './spins.ts'
import type { CascadeEvent, Playback, RevealEvent, ShownBoard, SlotTypes } from './types.ts'

// The special symbols are too long for a cell.
const SHORT_NAMES: Record<string, string> = { WILD: 'W', SCATTER: 'S' }
function grid(board: Board, label: string, winners: readonly Position[] = []): Block {
  const rows = board[0]?.length ?? 0
  const cells = Array.from({ length: rows }, (_, row) => {
    return board.map((symbols, reel) => {
      const isWinner = winners.some(([atReel, atRow]) => atReel === reel && atRow === row)
      const symbol = symbols[row] ?? ''
      const text = SHORT_NAMES[symbol] ?? symbol
      return { text, tone: isWinner ? ('good' as const) : ('plain' as const) }
    })
  })
  return { kind: 'grid', label, columns: board.length, cells: cells.flat() }
}

/** Each board with the win found on it, in the order they were shown. */
function boardsFrom(events: readonly { name: string; data: unknown }[]): ShownBoard[] {
  const boards: ShownBoard[] = []
  let spin = 0
  let cascade = 0
  for (const event of events) {
    const before = boards.at(-1)
    if (event.name === 'reveal') {
      spin++
      cascade = 1
      if (before) {
        before.endsSpin = true
      }
      boards.push({ spin, cascade, board: (event.data as RevealEvent).board })
      continue
    }
    const { board, win, multiplier } = event.data as CascadeEvent
    if (before) {
      before.win = win
      before.multiplier = multiplier
    }
    cascade++
    boards.push({ spin, cascade, board })
  }
  const last = boards.at(-1)
  if (last) {
    last.endsSpin = true
  }
  return boards
}

// Outside a bonus buy the first spin is the paid one and the rest are free.
function isPaidSpin({ spin }: ShownBoard, { mode }: Playback): boolean {
  return mode !== 'bonusBuy' && spin === 1
}

function spinName(shown: ShownBoard, playback: Playback): string {
  if (isPaidSpin(shown, playback)) {
    return 'Paid spin'
  }
  const number = playback.mode === 'bonusBuy' ? shown.spin : shown.spin - 1
  return `Free spin ${number} of ${playback.awarded}`
}

/** Free spins won by the board a spin ended on. */
function spinsWon(shown: ShownBoard, playback: Playback): number {
  const scatters = countScatters(shown.board)
  if (!shown.endsSpin || scatters < SCATTERS_TO_TRIGGER) {
    return 0
  }
  const { freeSpinAwards, retriggerSpins } = playback.math
  if (isPaidSpin(shown, playback)) {
    return freeSpinAwards[Math.min(scatters, MOST_SCATTERS_AWARDED)] ?? 0
  }
  return retriggerSpins
}

function frame(shown: ShownBoard, playback: Playback): Frame {
  const parts = [`${spinName(shown, playback)}, cascade ${shown.cascade}`]
  if (!isPaidSpin(shown, playback)) {
    parts.push(`multiplier x${playback.multiplier}`)
  }

  if (shown.win) {
    const win = (Number(shown.win.totalHundredths) / 100) * (shown.multiplier ?? 1)
    playback.total = Math.min(playback.total + win, playback.maxWin)
    parts.push(`wins ${Number(win.toFixed(2))}x`)
    if (!isPaidSpin(shown, playback)) {
      playback.multiplier++
    }
  } else {
    parts.push('no win')
  }
  parts.push(`total ${Number(playback.total.toFixed(2))}x`)

  const won = spinsWon(shown, playback)
  if (won > 0) {
    playback.awarded += won
    parts.push(`${won} free spins won`)
  }
  return { label: parts.join(' · '), blocks: [grid(shown.board, '', shown.win?.positions)] }
}

export const slotVisual: Visual<SlotTypes> = ({ mode, math, moves }) => {
  const playback: Playback = {
    mode,
    math,
    maxWin: slot.modes[mode]?.maxWinMultiplier ?? Infinity,
    awarded: mode === 'bonusBuy' ? math.bonusBuySpins : 0,
    total: 0,
    multiplier: 1,
  }
  const frames = boardsFrom(moves[0]?.events ?? []).map((shown) => frame(shown, playback))
  return [{ kind: 'steps', label: 'Play through the round', frames }]
}
