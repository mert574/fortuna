import type { PlayerCall, PlayerId } from '@fortuna/core'
import { isHandOver, isStreetDone, passTurn, startStreet } from '../kits/betting.ts'
import { settle } from './settle.ts'
import type { HoldemContext } from './types.ts'

const FLOP_SIZE = 3

export function isOnTurn(context: HoldemContext, { player }: PlayerCall): boolean {
  return context.state.public.turn === player
}

export function afterMove(context: HoldemContext, player: PlayerId, move: string): void {
  const table = context.state.public
  context.emit('move', { player, move })

  while (isStreetDone(table)) {
    if (isHandOver(table)) {
      settle(context)
      return
    }
    dealStreet(context)
  }
  passTurn(table)
  context.schedule(context.math.turnMs, 'timeout')
}

function dealStreet(context: HoldemContext): void {
  const table = context.state.public
  let cardCount = 1
  if (table.board.length === 0) {
    cardCount = FLOP_SIZE
  }
  table.board.push(...context.state.secret.deck.splice(0, cardCount))
  context.emit('board', table.board)
  startStreet(table)
}
