import type { Block, Frame, Tile, Visual } from '@fortuna/simulator'
import type { Board, Position, Win } from '../kits/types.ts'
import { MOST_SCATTERS_AWARDED, slot } from './game.ts'
import {
  countScatters,
  orbsOn,
  orbValue,
  SCATTERS_TO_RETRIGGER,
  SCATTERS_TO_TRIGGER,
} from './spins.ts'
import type {
  CascadeEvent,
  MultiplyEvent,
  Playback,
  RevealEvent,
  ShownBoard,
  SlotTypes,
} from './types.ts'

// The scatter is too long for a cell.
const SHORT_NAMES: Record<string, string> = { SCATTER: 'S' }

function isAt(positions: readonly Position[], reel: number, row: number): boolean {
  return positions.some(([atReel, atRow]) => atReel === reel && atRow === row)
}

function orbPositions(board: Board): Position[] {
  return board.flatMap((symbols, reel) => {
    return symbols.flatMap((symbol, row): Position[] => (orbValue(symbol) > 0 ? [[reel, row]] : []))
  })
}

function grid(
  board: Board,
  winners: readonly Position[],
  fresh: readonly Position[],
  isRemoved: boolean,
): Block {
  const rows = board[0]?.length ?? 0
  const cells = Array.from({ length: rows }, (_, row) => {
    return board.map((symbols, reel): Tile => {
      const isNew = isAt(fresh, reel, row)
      const symbol = symbols[row] ?? ''
      const text = SHORT_NAMES[symbol] ?? symbol
      if (!isAt(winners, reel, row)) {
        return { text, tone: 'plain', isNew }
      }
      if (isRemoved) {
        return { text: SHORT_NAMES[symbol] ?? symbol, tone: 'muted', isNew }
      }
      return { text, tone: 'good', isNew }
    })
  })
  return { kind: 'grid', label: '', columns: board.length, cells: cells.flat() }
}

function allPositions(board: Board): Position[] {
  return board.flatMap((symbols, reel) => symbols.map((_, row): Position => [reel, row]))
}

function freshAfter(board: Board, win: Win): Position[] {
  return board.flatMap((_, reel) => {
    const removed = win.positions.filter(([atReel]) => atReel === reel).length
    return Array.from({ length: removed }, (_, row): Position => [reel, row])
  })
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
      const { board } = event.data as RevealEvent
      boards.push({ spin, cascade, board, fresh: allPositions(board) })
    } else if (event.name === 'cascade') {
      const { board, win } = event.data as CascadeEvent
      if (before) {
        before.win = win
      }
      cascade++
      boards.push({ spin, cascade, board, fresh: freshAfter(board, win) })
    } else if (before) {
      before.multiply = event.data as MultiplyEvent
    }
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
  if (!shown.endsSpin) {
    return 0
  }
  const { freeSpinAwards, retriggerSpins } = playback.math
  if (isPaidSpin(shown, playback)) {
    if (scatters < SCATTERS_TO_TRIGGER) {
      return 0
    }
    return freeSpinAwards[Math.min(scatters, MOST_SCATTERS_AWARDED)] ?? 0
  }
  return scatters >= SCATTERS_TO_RETRIGGER ? retriggerSpins : 0
}

function times(amount: number): string {
  return `${Number(amount.toFixed(2))}x`
}

function frames(shown: ShownBoard, playback: Playback): Frame[] {
  const lands = shown.cascade === 1 ? 'The spin lands' : 'New symbols drop in'
  if (shown.cascade === 1) {
    playback.tumbled = 0
  }
  const tumbled = playback.tumbled + (shown.win ? Number(shown.win.totalHundredths) / 100 : 0)
  const orbs = orbsOn(shown.board)
  const isBonus = !isPaidSpin(shown, playback)
  const stats = (multiplier: number, total: number): Block => ({
    kind: 'stats',
    items: [
      { label: 'Spin', value: spinName(shown, playback) },
      { label: 'Tumble wins', value: tumbled > 0 ? times(tumbled) : 'none' },
      { label: 'Orb multiplier', value: multiplier > 1 ? `x${multiplier}` : 'none' },
      { label: 'Total', value: times(total) },
    ],
  })
  const shownMultiplier = Math.max(1, (isBonus ? playback.carried : 0) + orbs)
  const winners = shown.win?.positions ?? []
  const notes = [lands, shown.win ? 'matching symbols are lit' : 'no more wins']
  const won = spinsWon(shown, playback)
  if (won > 0) {
    playback.awarded += won
    notes.push(`${won} free spins won`)
  }

  const landed: Frame = {
    label: notes.join(', '),
    blocks: [
      stats(shownMultiplier, playback.total),
      grid(shown.board, winners, shown.fresh, false),
    ],
  }
  playback.tumbled = tumbled
  if (shown.win) {
    const removed: Frame = {
      label: 'The matching symbols are removed',
      blocks: [stats(shownMultiplier, playback.total), grid(shown.board, winners, [], true)],
    }
    return [landed, removed]
  }
  if (!shown.multiply) {
    return [landed]
  }

  const { multiplier, base } = shown.multiply
  const paid = Math.min((base / 100) * multiplier, playback.maxWin - playback.total)
  playback.total += paid
  playback.carried += shown.multiply.orbs
  const label =
    multiplier > 1
      ? `The orbs multiply the tumble wins: ${times(base / 100)} x ${multiplier} = ${times(paid)}`
      : `No orbs, so the tumble wins pay as they are: ${times(paid)}`
  const applied: Frame = {
    label,
    blocks: [
      stats(multiplier, playback.total),
      grid(shown.board, orbPositions(shown.board), [], false),
    ],
  }
  return [landed, applied]
}

export const slotVisual: Visual<SlotTypes> = ({ mode, math, moves }) => {
  const playback: Playback = {
    mode,
    math,
    maxWin: slot.modes[mode]?.maxWinMultiplier ?? Infinity,
    awarded: mode === 'bonusBuy' ? math.bonusBuySpins : 0,
    total: 0,
    carried: 0,
    tumbled: 0,
  }
  const steps = boardsFrom(moves[0]?.events ?? []).flatMap((shown) => frames(shown, playback))
  return [{ kind: 'steps', label: 'Play through the round', frames: steps }]
}
