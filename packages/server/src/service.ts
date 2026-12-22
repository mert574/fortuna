import { FortunaError, createEngine } from '@fortuna/core'
import type { Engine, RoundView } from '@fortuna/core'
import { createAlertHub } from './alerts.ts'
import { createControls, memoryControlStore } from './controls.ts'
import { createStats } from './stats.ts'
import type {
  ControlChange,
  ControlEntry,
  Controls,
  FinishedRound,
  ServerOptions,
  StatsReport,
} from './types.ts'
import type { AlertHub } from './alerts.ts'

const REMEMBERED_ROUNDS = 10_000

export interface Service {
  engine: Engine
  controls: Controls
  alerts: AlertHub
  games(): { id: string; version: number; modes: string[] }[]
  start: Engine['start']
  act: Engine['act']
  view: Engine['view']
  stats(): StatsReport
  pause(change: ControlChange): ControlEntry
  resume(change: ControlChange): ControlEntry
}

function remember(seen: Set<string>, id: string): boolean {
  if (seen.has(id)) {
    return false
  }
  seen.add(id)
  if (seen.size > REMEMBERED_ROUNDS) {
    const [oldest] = seen
    seen.delete(oldest as string)
  }
  return true
}

function total(amounts: Record<string, bigint>): bigint {
  return Object.values(amounts).reduce((sum, amount) => sum + amount, 0n)
}

export function createService(options: ServerOptions): Service {
  const { games, storage, sinks = [] } = options
  const engine =
    options.engine ??
    createEngine({
      games,
      storage,
      random: options.random,
      ...(options.tables ? { tables: options.tables } : {}),
    })
  const controls = createControls(options.controlStore ?? memoryControlStore())
  const alerts = createAlertHub(options.webhooks ?? [], options.alertRules)
  const byId = new Map(games.map((game) => [game.id, game]))

  function expectedRtp(gameId: string, mode: string): number | undefined {
    return options.expectedRtp?.[`${gameId}/${mode}`] ?? byId.get(gameId)?.modes[mode]?.targetRtp
  }

  const stats = createStats(expectedRtp, alerts.rules.windowRounds)
  const opened = new Set<string>()
  const finished = new Set<string>()
  let openRounds = 0

  async function finishedRound(roundId: string): Promise<FinishedRound | undefined> {
    const record = await storage.load(roundId)
    if (!record) {
      return undefined
    }
    const { snapshot } = record
    return {
      roundId,
      gameId: record.gameId,
      mode: snapshot.mode,
      currency: snapshot.currency,
      staked: total(snapshot.staked),
      paid: total(snapshot.paid),
      tags: snapshot.tags,
    }
  }

  async function observe(view: RoundView): Promise<void> {
    if (view.status === 'open') {
      openRounds += remember(opened, view.roundId) ? 1 : 0
      return
    }
    if (!remember(finished, view.roundId)) {
      return
    }
    openRounds = Math.max(0, openRounds - (opened.has(view.roundId) ? 1 : 0))
    const round = await finishedRound(view.roundId)
    if (!round) {
      return
    }
    stats.record(round)
    alerts.checkDrift(round, stats.drift(round), expectedRtp(round.gameId, round.mode))
    const time = Date.now()
    await Promise.all(sinks.map((sink) => sink.record({ ...round, time }).catch(console.error)))
  }

  function refuseWhenPaused(gameId: string | undefined, players: readonly string[]): void {
    if (gameId !== undefined && controls.isGamePaused(gameId)) {
      throw new FortunaError('paused', `Game ${gameId} is paused`)
    }
    const stopped = players.find((player) => controls.isPlayerPaused(player))
    if (stopped !== undefined) {
      throw new FortunaError('paused', `Player ${stopped} is paused`)
    }
  }

  async function observed(work: Promise<RoundView>): Promise<RoundView> {
    try {
      const view = await work
      await observe(view)
      return view
    } catch (error) {
      if (!(error instanceof FortunaError)) {
        alerts.raise({ kind: 'round-failed', gameId: '', mode: '', message: String(error) })
      }
      throw error
    }
  }

  function change(action: 'pause' | 'resume', request: ControlChange): ControlEntry {
    const entry = controls[action](request)
    alerts.raise({
      kind: action === 'pause' ? 'paused' : 'resumed',
      gameId: request.scope === 'game' ? request.target : '',
      mode: '',
      message: `${request.actor} ${action}d ${request.scope} ${request.target}: ${request.reason}`,
    })
    return entry
  }

  return {
    engine,
    controls,
    alerts,
    games: () =>
      games.map((game) => ({
        id: game.id,
        version: game.version,
        modes: Object.keys(game.modes),
      })),
    async start(request) {
      refuseWhenPaused(request.gameId, Object.keys(request.bets))
      return await observed(engine.start(request))
    },
    async act(request) {
      refuseWhenPaused(undefined, [request.player])
      return await observed(engine.act(request))
    },
    view: (roundId, player) => engine.view(roundId, player),
    stats: () => stats.report(openRounds),
    pause: (request) => change('pause', request),
    resume: (request) => change('resume', request),
  }
}
