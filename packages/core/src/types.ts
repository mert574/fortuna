import type { Ratio } from './ratio.ts'

export type PlayerId = string
export type MinorUnits = bigint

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
  /** Returns an index, chosen in proportion to the whole number weights. */
  pickWeighted(weights: readonly number[]): number
  shuffle<Item>(items: readonly Item[]): Item[]
  /** Picks without replacement. The order of the picks carries no meaning. */
  choose<Item>(items: readonly Item[], count: number): Item[]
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
  /** A valid input, used to prefill simulations. */
  exampleInput?: Types['input']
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

export type Proof = Record<string, string | number>

export interface RandomSeed {
  seed: Uint8Array
  proof?: Proof
}

export type RandomSource = (request: RandomRequest) => Promise<RandomSeed>

export interface Transaction {
  txId: string
  roundId: string
  player: PlayerId
  amount: MinorUnits
  currency: string
}

export type DebitResult = 'ok' | 'rejected'

/**
 * Every method must be safe to repeat with the same txId.
 * Refunding a debit that hasn't happened moves no money, and that txId must be rejected afterwards.
 */
export interface Wallet {
  debit(transaction: Transaction): Promise<DebitResult>
  credit(transaction: Transaction): Promise<void>
  refund(transaction: Transaction): Promise<void>
}

export interface GameEvent {
  name: string
  data: unknown
  to?: PlayerId
}

export type Amounts = Record<PlayerId, MinorUnits>

export type RoundStatus = 'open' | 'ended'

export interface RoundSetup {
  roundId: string
  players: PlayerId[]
  mode: string
  input: unknown
  bets: Amounts
  currency: string
}

export interface Snapshot extends RoundSetup {
  state: RoundState<GameTypes>
  staked: Amounts
  paid: Amounts
  rake: MinorUnits
  tags: string[]
  seed: string
  randomPosition: number
  /** Set when the round was drawn from a table. */
  table?: TablePick
  status: RoundStatus
}

export interface RoundRecord {
  roundId: string
  gameId: string
  gameVersion: number
  mathHash: string
  revision: number
  status: RoundStatus
  proof?: Proof
  snapshot: Snapshot
}

export interface Step {
  roundId: string
  revision: number
  requestId: string
  action: string
  player: PlayerId
  input: unknown
  now: number
  events: GameEvent[]
  payouts: Amounts
  /** Tells a retry apart from a different request with the same requestId. */
  fingerprint: string
}

export interface PendingCall {
  kind: 'credit' | 'refund'
  transaction: Transaction
}

export interface Intent {
  transaction: Transaction
  requestId: string
  fingerprint: string
  createdAt: number
}

export interface Commit {
  record: RoundRecord
  step: Step
  credits: readonly Transaction[]
  intentTxIds: readonly string[]
  /** Until then only the committing instance sends the credits. */
  claimCreditsUntil: number
}

export interface CallClaim {
  now: number
  until: number
  limit: number
}

export type CommitResult = 'ok' | 'conflict' | 'duplicate' | 'abandoned' | 'seed-rotated'

export type IntentResult = 'ok' | 'abandoned' | 'duplicate' | 'mismatch'

export interface Storage {
  load(roundId: string): Promise<RoundRecord | undefined>
  steps(roundId: string): Promise<Step[]>
  findStep(roundId: string, requestId: string): Promise<Step | undefined>
  /** Saves everything in one transaction or nothing. */
  commit(change: Commit): Promise<CommitResult>
  saveIntent(intent: Intent): Promise<IntentResult>
  /**
   * Turns an uncommitted intent into a pending refund. Its txId can never commit after this.
   * Returns the refund if this call queued it.
   */
  abandonIntent(txId: string, claimedUntil: number): Promise<PendingCall | undefined>
  intentsOlderThan(time: number, limit: number): Promise<Intent[]>
  /** Forgets abandoned intents that are old and already refunded. */
  purgeAbandoned(createdBefore: number): Promise<void>
  /** Hands out unclaimed calls so two instances don't send the same one. */
  claimCalls(claim: CallClaim): Promise<PendingCall[]>
  markSent(call: PendingCall): Promise<void>
}

/** One result of a table, found by playing the game with these draws. */
export interface TableRow {
  /** What the round pays, in millionths of the base bet. */
  payout: number
  /** The tags the game set in these rounds, sorted. Rows with other tags are other components. */
  tags: string[]
  weight: number
  /** How many rounds had this result when the table was built. It never changes. */
  observed: number
  /** Draw lists that all give this payout. A round replays one of them. */
  stories: number[][]
}

export interface OutcomeTable {
  gameId: string
  mode: string
  mathHash: string
  rows: TableRow[]
}

export interface TablePick {
  hash: string
  row: number
  story: number
}

export interface EngineOptions {
  games: readonly AnyGame[]
  /** Modes with a table here draw their rounds from it. */
  tables?: readonly OutcomeTable[]
  storage: Storage
  wallet: Wallet
  random: RandomSource
  clock?: () => number
  abandonedRetentionMs?: number
}

export type AnyGame = Game<any>

export interface StartRequest {
  gameId: string
  requestId: string
  bets: Amounts
  currency: string
  mode?: string
  input?: unknown
}

export interface ActRequest {
  roundId: string
  requestId: string
  player: PlayerId
  action: string
  input?: unknown
}

export interface RoundView {
  roundId: string
  revision: number
  status: RoundStatus
  public: unknown
  private: unknown
  events: GameEvent[]
  payouts: Amounts
  proof?: Proof
}

export interface Engine {
  start(request: StartRequest): Promise<RoundView>
  act(request: ActRequest): Promise<RoundView>
  view(roundId: string, player: PlayerId): Promise<RoundView>
  recover(olderThanMs: number): Promise<void>
}

export interface StepRequest {
  action: string
  player: PlayerId
  input: unknown
  now: number
}

export interface Applied {
  snapshot: Snapshot
  events: GameEvent[]
  payouts: Amounts
}

export interface Replayable {
  game: AnyGame
  record: RoundRecord
  steps: readonly Step[]
  seed: string
  table?: OutcomeTable
}

export type Verification = { valid: true } | { valid: false; reason: string }

export interface FairSeeds {
  serverSeed: string
  clientSeed: string
  nonce: number
}

export interface SeedCommitment {
  serverSeedHash: string
  /** Fixed before the player picks the next client seed. */
  nextServerSeedHash: string
  clientSeed: string
  nonce: number
}

export interface PlayerCommitment {
  serverSeedHash: string
  clientSeed: string
}

export interface Rotation {
  revealedServerSeed: string
  next: SeedCommitment
}

export interface FairSeedStore {
  /** Returns the seeds to use and increases the nonce in one step. */
  takeNonce(player: PlayerId): Promise<FairSeeds>
  /** What the player can see before betting. */
  commitment(player: PlayerId): Promise<SeedCommitment>
  /** Refused while a round using the current server seed is open. */
  rotate(player: PlayerId, clientSeed: string): Promise<Rotation | 'round-open'>
}

export type FairStorage = Storage & FairSeedStore

export type ErrorCode =
  | 'unknown-game'
  | 'unknown-round'
  | 'invalid-request'
  | 'not-allowed'
  | 'debit-rejected'
  | 'conflict'
  | 'unsupported'

export interface ValidationResult {
  value?: unknown
  issues?: readonly unknown[]
}

export interface StepContext {
  roundId: string
  requestId: string
  currency: string
}

export interface MemoryWallet extends Wallet {
  balance(player: PlayerId): MinorUnits
}

export interface RequestIdentity {
  requestId: string
  fingerprint: string
}

export interface SeedPair extends FairSeeds {
  nextServerSeed: string
}

export interface QueuedCall {
  call: PendingCall
  claimedUntil: number
}

export interface SimulationRequest {
  mode: string
  input: unknown
  bet: MinorUnits
  rng: Rng
  /** Needed for games with actions. */
  strategy?: string | undefined
  /** Keeps the events of the round. Off by default because it is slow. */
  trace?: boolean
}

export interface SimulatedMove extends Move {
  events: GameEvent[]
}

export interface SimulatedRound {
  staked: MinorUnits
  paid: MinorUnits
  reachedMaxWin: boolean
  moves: SimulatedMove[]
  snapshot: Snapshot
}

export interface SurvivalOdds {
  total: number
  bad: number
  picks: number
}

export interface Turns {
  order: readonly PlayerId[]
  current: PlayerId
  isOut?: (player: PlayerId) => boolean
}
