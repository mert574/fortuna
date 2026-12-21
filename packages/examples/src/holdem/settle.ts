import type { MinorUnits } from '@fortuna/core'
import { bestHands, splitPots } from '../kits/betting.ts'
import type { HoldemContext } from './types.ts'

export function settle(context: HoldemContext): void {
  const table = context.state.public
  const sawFlop = table.board.length > 0
  let rakeLeft = 0n
  if (sawFlop) {
    rakeLeft = context.math.rakeCap
  }

  for (const pot of splitPots(table)) {
    const rake = smaller((pot.amount * context.math.rakePercent) / 100n, rakeLeft)
    rakeLeft -= rake

    const winners = bestHands(pot.players, context.state.secret.holeCards, table.board)
    const share = (pot.amount - rake) / BigInt(winners.length)
    for (const winner of winners) {
      context.pay(winner, share)
    }
    // Includes odd chips. A real table would give those to a seat.
    context.rake(pot.amount - share * BigInt(winners.length))
  }
  context.end()
}

function smaller(first: MinorUnits, second: MinorUnits): MinorUnits {
  if (first < second) {
    return first
  }
  return second
}
