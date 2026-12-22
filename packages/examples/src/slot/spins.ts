import { hundredths, type PlayerId, ratio } from '@fortuna/core'
import { cascade, evaluateScatterPays, playSpins, spin } from '../kits/reels.ts'
import type { Board } from '../kits/types.ts'
import type { SlotContext, TumbleOptions, TumbleResult } from './types.ts'

export const SCATTERS_TO_TRIGGER = 4
export const SCATTERS_TO_RETRIGGER = 3

export function countScatters(board: Board): number {
  return board.flat().filter((symbol) => symbol === 'SCATTER').length
}

export function orbValue(symbol: string): number {
  return symbol.startsWith('x') ? Number(symbol.slice(1)) : 0
}

export function orbsOn(board: Board): number {
  return board.flat().reduce((sum, symbol) => sum + orbValue(symbol), 0)
}

export function tumble(context: SlotContext, options: TumbleOptions): TumbleResult {
  const { player, strips, carried } = options
  const { paytable, rows } = context.math
  let board = spin(context.rng, strips, { rows })
  context.emit('reveal', { board })

  let base = 0n
  for (let win = evaluateScatterPays(board, paytable); win.totalHundredths > 0n;) {
    base += win.totalHundredths
    board = cascade(context.rng, board, win, strips)
    context.emit('cascade', { board, win })
    win = evaluateScatterPays(board, paytable)
  }
  context.state.public.board = board
  if (base === 0n) {
    return { board, carried }
  }

  const orbs = orbsOn(board)
  const multiplier = Math.max(1, carried + orbs)
  context.emit('multiply', { orbs, multiplier, base: Number(base) })
  context.pay(player, context.baseBet(player), hundredths(base).times(ratio(multiplier)))
  return { board, carried: carried + orbs }
}

export function playFreeSpins(context: SlotContext, player: PlayerId, spinCount: number): void {
  context.tag('freeSpins')
  let carried = 0
  playSpins({
    spins: spinCount,
    isOver: () => context.reachedMaxWin(player),
    play() {
      const result = tumble(context, { player, strips: context.math.reels.free, carried })
      carried = result.carried
      return countScatters(result.board) >= SCATTERS_TO_RETRIGGER ? context.math.retriggerSpins : 0
    },
  })
}
