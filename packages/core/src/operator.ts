import type {
  ActRequest,
  Amounts,
  Engine,
  MinorUnits,
  PlayerId,
  RoundView,
  StartRequest,
  Transaction,
} from './types.ts'

export interface MemoryOperator {
  start(request: Omit<StartRequest, 'staked'>): Promise<RoundView>
  act(request: Omit<ActRequest, 'staked'>): Promise<RoundView>
  view: Engine['view']
  balance(player: PlayerId): MinorUnits
}

/**
 * Stands in for the operator's backend in tests. It asks for a quote, takes the stake from a
 * balance, calls the engine, refunds the stake if the call fails and pays each credit once.
 */
export function memoryOperator(
  engine: Engine,
  openingBalances: Record<PlayerId, MinorUnits>,
): MemoryOperator {
  const balances = new Map(Object.entries(openingBalances))
  const taken = new Set<string>()
  const paid = new Set<string>()

  function add(player: PlayerId, amount: MinorUnits): void {
    balances.set(player, (balances.get(player) ?? 0n) + amount)
  }

  function debit(key: string, stakes: Amounts): Amounts {
    const fresh: Amounts = {}
    for (const [player, amount] of Object.entries(stakes)) {
      const id = `${key}:${player}`
      if (taken.has(id)) {
        continue
      }
      if ((balances.get(player) ?? 0n) < amount) {
        throw new Error(`Player ${player} can not afford ${amount}`)
      }
      add(player, -amount)
      taken.add(id)
      fresh[player] = amount
    }
    return fresh
  }

  function refund(fresh: Amounts, key: string): void {
    for (const [player, amount] of Object.entries(fresh)) {
      add(player, amount)
      taken.delete(`${key}:${player}`)
    }
  }

  function pay(credits: readonly Transaction[]): void {
    for (const { txId, player, amount } of credits) {
      if (!paid.has(txId)) {
        paid.add(txId)
        add(player, amount)
      }
    }
  }

  async function withStake(
    key: string,
    stakes: Amounts,
    call: (staked: Amounts) => Promise<RoundView>,
  ): Promise<RoundView> {
    const fresh = debit(key, stakes)
    try {
      const view = await call(stakes)
      pay(view.credits)
      return view
    } catch (error) {
      refund(fresh, key)
      throw error
    }
  }

  return {
    async start(request) {
      const stakes = await engine.quoteStart(request)
      return withStake(`start:${request.requestId}`, stakes, (staked) =>
        engine.start({ ...request, staked }),
      )
    },
    async act(request) {
      const stake = await engine.quoteAct(request)
      const key = `act:${request.roundId}:${request.requestId}`
      return withStake(key, { [request.player]: stake }, (staked) =>
        engine.act({ ...request, staked: staked[request.player] ?? 0n }),
      )
    },
    view: (roundId, player) => engine.view(roundId, player),
    balance: (player) => balances.get(player) ?? 0n,
  }
}
