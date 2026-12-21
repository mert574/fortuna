import type { GameTypes, PlayerId, SetupContext } from './types.ts'

export function solePlayer<Types extends GameTypes>(context: SetupContext<Types>): PlayerId {
  const [player, ...others] = context.players
  if (player === undefined || others.length > 0) {
    throw new Error('This game needs exactly one player')
  }
  return player
}
