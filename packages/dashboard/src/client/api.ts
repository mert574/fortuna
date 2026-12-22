import type {
  GameInfo,
  Run,
  RunRequest,
  ScenarioRequest,
  ScenarioResult,
  TableRequest,
} from '@fortuna/simulator'
import type { LiveControl, LiveControls, LiveStats } from '@fortuna/server'
import type { SolveResult, TableVersion } from '@fortuna/tables'
import type { TableDraft } from '../server/types.ts'
import type { SolveRequest, TableSummary } from './types.ts'
import { useQuery, useQueryClient } from '@tanstack/vue-query'
import { computed, type MaybeRefOrGetter, toValue } from 'vue'

const POLL_MS = 500
const LIVE_POLL_MS = 2000

async function call<Result>(path: string, body?: unknown): Promise<Result> {
  const init: RequestInit = {}
  if (body !== undefined) {
    init.method = 'POST'
    init.headers = { 'content-type': 'application/json' }
    init.body = JSON.stringify(body)
  }
  const response = await fetch(`/api/${path}`, init)
  const result = await response.json()
  if (!response.ok) {
    throw new Error(result.message ?? response.statusText)
  }
  return result
}

export function useGames() {
  return useQuery({ queryKey: ['games'], queryFn: () => call<GameInfo[]>('games') })
}

export function useRuns() {
  return useQuery({
    queryKey: ['runs'],
    queryFn: () => call<Run[]>('runs'),
    refetchInterval: (query) => {
      const isRunning = query.state.data?.some((run) => run.status === 'running')
      return isRunning && POLL_MS
    },
  })
}

export function useRunActions() {
  const queries = useQueryClient()
  const refresh = () => queries.invalidateQueries({ queryKey: ['runs'] })
  return {
    async start(request: RunRequest) {
      await call('runs', request)
      await refresh()
    },
    async cancel(id: string) {
      await call(`runs/${id}/cancel`, {})
      await refresh()
    },
  }
}

export function playScenario(request: ScenarioRequest) {
  return call<ScenarioResult>('scenarios', request)
}

export function buildTable(request: TableRequest) {
  return call<TableDraft>('tables/build', request)
}

export function openTable(gameId: string, mode: string, version: number) {
  return call<TableDraft>('tables/open', { gameId, mode, version })
}

export function solveTable(draftId: string, request: SolveRequest) {
  return call<SolveResult>(`tables/drafts/${draftId}/solve`, request)
}

export function tableSummary(gameId: string, mode: string, version: number) {
  const place = `${encodeURIComponent(gameId)}/${encodeURIComponent(mode)}`
  return call<TableSummary>(`tables/${place}/${version}/summary`)
}

export function tableStory(draftId: string, row: number, story: number) {
  return call<{ draws: number[] }>(`tables/drafts/${draftId}/stories/${row}/${story}`)
}

export function useTableVersions(gameId: MaybeRefOrGetter<string>, mode: MaybeRefOrGetter<string>) {
  return useQuery({
    queryKey: computed(() => ['tables', toValue(gameId), toValue(mode)]),
    queryFn: () => {
      const place = `${encodeURIComponent(toValue(gameId))}/${encodeURIComponent(toValue(mode))}`
      return call<TableVersion[]>(`tables/${place}`)
    },
  })
}

export function usePublishTable() {
  const queries = useQueryClient()
  return async (draftId: string, weights: number[], note: string) => {
    const version = await call<TableVersion>(`tables/drafts/${draftId}/publish`, { weights, note })
    await queries.invalidateQueries({ queryKey: ['tables'] })
    return version
  }
}

export interface LiveState {
  connected: boolean
  stats?: LiveStats
  controls?: LiveControls
}

export function useLive() {
  return useQuery({
    queryKey: ['live'],
    queryFn: () => call<LiveState>('live'),
    refetchInterval: LIVE_POLL_MS,
  })
}

export function useLiveActions() {
  const queries = useQueryClient()
  async function send(action: 'pause' | 'resume', gameId: string, reason: string) {
    await call<LiveControl>(`live/${action}`, { scope: 'GAME', target: gameId, reason })
    await queries.invalidateQueries({ queryKey: ['live'] })
  }
  return {
    pause: (gameId: string, reason: string) => send('pause', gameId, reason),
    resume: (gameId: string, reason: string) => send('resume', gameId, reason),
  }
}
