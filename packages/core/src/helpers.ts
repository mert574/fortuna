import type { Ratio } from './ratio.ts'
import { ratio } from './ratio.ts'
import { solePlayer } from './players.ts'
import type { Context, GameTypes, PlayerCall, PlayerId, SurvivalOdds, Turns } from './types.ts'

/** The multiplier that returns rtp on average for a win with the given chance. */
export function payoutForChance(rtp: Ratio, chance: Ratio): Ratio {
  return rtp.times(ratio(chance.denominator, chance.numerator))
}

/** The chance that picks without replacement all avoid the bad items. */
export function survivalChance({ total, bad, picks }: SurvivalOdds): Ratio {
  let chance = ratio(1)
  for (let pick = 0; pick < picks; pick++) {
    chance = chance.times(ratio(total - bad - pick, total - pick))
  }
  return chance
}

/** A start for a single player game that is over in one step. */
export function instantRound<Types extends GameTypes>(
  play: (context: Context<Types>, player: PlayerId) => void,
) {
  return (context: Context<Types>): void => {
    play(context, solePlayer(context))
    context.end()
  }
}

export function inPhase(phase: string) {
  return (context: { state: { public: { phase: string } } }): boolean => {
    return context.state.public.phase === phase
  }
}

export function onTurn(
  context: { state: { public: { turn: PlayerId } } },
  { player }: PlayerCall,
): boolean {
  return context.state.public.turn === player
}

export function nextTurn({ order, current, isOut }: Turns): PlayerId | undefined {
  const start = order.indexOf(current)
  const after = [...order.slice(start + 1), ...order.slice(0, start + 1)]
  return after.find((player) => !isOut?.(player))
}
