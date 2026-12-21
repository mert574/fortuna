import type { Action, Game, GameTypes } from './types.ts'

export function gameBuilder<Types extends GameTypes>() {
  return {
    action: <Input = undefined>(action: Action<Types, Input>) => action,
    define: (game: Game<Types>) => game,
  }
}
