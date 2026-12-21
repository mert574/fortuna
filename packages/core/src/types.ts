export type PlayerId = string
export type MinorUnits = bigint
export type Ratio = readonly [numerator: bigint, denominator: bigint]

export interface GameTypes {
  math: unknown
  public: unknown
  secret: unknown
  private: unknown
  input: unknown
  events: object
}

export interface Rng {
  intBelow(maxExclusive: number): number
  shuffle<Item>(items: readonly Item[]): Item[]
}

export interface PlayerLimits {
  min: number
  max: number
}

export interface BetMode {
  costMultiplier: number
  targetRtp?: number
  maxWinMultiplier?: number
}

export interface RoundState<Types extends GameTypes> {
  public: Types['public']
  secret: Types['secret']
  private: Record<PlayerId, Types['private']>
}

export interface EmitOptions {
  to: PlayerId
}

export interface TimerArgs {
  player?: PlayerId
  input?: unknown
}

export interface SetupContext<Types extends GameTypes> {
  readonly players: readonly PlayerId[]
  readonly mode: string
  readonly math: Types['math']
  readonly input: Types['input']
}

export interface Context<Types extends GameTypes> extends SetupContext<Types> {
  readonly now: number
  readonly rng: Rng
  readonly state: RoundState<Types>
  baseBet(player: PlayerId): MinorUnits
  totalStaked(player: PlayerId): MinorUnits
  reachedMaxWin(player: PlayerId): boolean
  pay(player: PlayerId, amount: MinorUnits, multiplier?: Ratio): void
  rake(amount: MinorUnits): void
  emit<Name extends keyof Types['events'] & string>(
    name: Name,
    data: Types['events'][Name],
    options?: EmitOptions,
  ): void
  tag(name: string): void
  schedule(delayMs: number, action: string, args?: TimerArgs): void
  end(): void
}

export interface SchemaTypes<Output> {
  readonly input: unknown
  readonly output: Output
}

export interface SchemaProps<Output> {
  readonly version: 1
  readonly vendor: string
  readonly validate: (value: unknown) => unknown
  readonly types?: SchemaTypes<Output> | undefined
}

/** https://standardschema.dev */
export interface Schema<Output> {
  readonly '~standard': SchemaProps<Output>
}

export interface PlayerCall {
  player: PlayerId
}

export interface Call<Input> extends PlayerCall {
  input: Input
}

export interface Action<Types extends GameTypes, Input = unknown> {
  input?: Schema<Input>
  timerOnly?: boolean
  isAllowed?(context: Context<Types>, call: PlayerCall): boolean
  extraStake?(context: Context<Types>, call: Call<Input>): MinorUnits
  run(context: Context<Types>, call: Call<Input>): void
}

export interface StrategyView<Types extends GameTypes> {
  public: Types['public']
  private: Types['private'] | undefined
}

export interface Move {
  action: string
  input?: unknown
}

export type Strategy<Types extends GameTypes> = (view: StrategyView<Types>) => Move

export interface Game<Types extends GameTypes> {
  id: string
  version: number
  players: PlayerLimits
  math: Types['math']
  input?: Schema<Types['input']>
  modes: Record<string, BetMode>
  initialState(context: SetupContext<Types>): RoundState<Types>
  openingStakes?(context: Context<Types>): Record<PlayerId, MinorUnits>
  start(context: Context<Types>): void
  actions?: Record<string, Action<Types, any>>
  strategies?: Record<string, Strategy<Types>>
}

export interface RandomRequest {
  gameId: string
  roundId: string
  players: readonly PlayerId[]
}

export type RandomSource = (request: RandomRequest) => Promise<Uint8Array>

export interface Transaction {
  txId: string
  roundId: string
  player: PlayerId
  amount: MinorUnits
  currency: string
}

export type DebitResult = 'ok' | 'rejected'

/** Every method must be safe to repeat with the same txId. */
export interface Wallet {
  debit(transaction: Transaction): Promise<DebitResult>
  credit(transaction: Transaction): Promise<void>
  refund(transaction: Transaction): Promise<void>
}

export interface RoundRecord {
  roundId: string
  gameId: string
  gameVersion: number
  mathHash: string
  revision: number
  status: 'open' | 'ended'
  snapshot?: string
}

export interface Step {
  roundId: string
  revision: number
  requestId: string
  action: string
  player: PlayerId
  input: unknown
  now: number
}

export interface OutboxEntry {
  kind: 'credit' | 'refund'
  transaction: Transaction
}

export interface Commit {
  record: RoundRecord
  step: Step
  outbox: readonly OutboxEntry[]
  ownerToken?: bigint
}

export type CommitResult = 'ok' | 'conflict' | 'duplicate'

export interface LeaseRequest {
  roundId: string
  instanceId: string
  durationMs: number
}

export interface Storage {
  load(roundId: string): Promise<RoundRecord | undefined>
  steps(roundId: string, afterRevision: number): Promise<Step[]>
  commit(change: Commit): Promise<CommitResult>
  lease(request: LeaseRequest): Promise<bigint | undefined>
}
