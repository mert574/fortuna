import type { GameInfo, Run, RunRequest, ScenarioRequest, ScenarioResult } from '@fortuna/simulator'
import { useQuery, useQueryClient } from '@tanstack/vue-query'

const POLL_MS = 500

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
