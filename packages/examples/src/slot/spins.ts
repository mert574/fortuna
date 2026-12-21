import { hundredths, type PlayerId, ratio } from '@fortuna/core'
import { cascade, evaluateWays, spin } from '../kits/reels.ts'
import type { Board } from '../kits/types.ts'
import type { SlotContext, TumbleOptions, TumbleResult } from './types.ts'

const ROWS = 3
export const SCATTERS_TO_TRIGGER = 3

export function countScatters(board: Board): number {
  return board.flat().filter((symbol) => symbol === 'SCATTER').length
}

export function tumble(context: SlotContext, options: TumbleOptions): TumbleResult {
  const { player, strips, startMultiplier, multiplierGrows } = options
  let multiplier = startMultiplier
  let board = spin(context.rng, strips, { rows: ROWS })
  context.emit('reveal', { board })

  let win = evaluateWays(board, context.math.paytable)
  while (win.totalHundredths > 0n && !context.reachedMaxWin(player)) {
    const payout = hundredths(win.totalHundredths).times(ratio(multiplier))
    context.pay(player, context.baseBet(player), payout)
    board = cascade(context.rng, board, win, strips)
    context.emit('cascade', { board, win, multiplier })
    if (multiplierGrows) {
      multiplier++
    }
    win = evaluateWays(board, context.math.paytable)
  }
  context.state.public.board = board
  return { board, multiplier }
}

export function playFreeSpins(context: SlotContext, player: PlayerId, spinCount: number): void {
  context.tag('freeSpins')
  let multiplier = 1
  let spinsLeft = spinCount

  while (spinsLeft > 0 && !context.reachedMaxWin(player)) {
    spinsLeft--
    const result = tumble(context, {
      player,
      strips: context.math.reels.free,
      startMultiplier: multiplier,
      multiplierGrows: true,
    })
    multiplier = result.multiplier
    if (countScatters(result.board) >= SCATTERS_TO_TRIGGER) {
      spinsLeft += context.math.retriggerSpins
    }
  }
}
