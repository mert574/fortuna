import { existsSync } from 'node:fs'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import { solveWeights } from '@fortuna/tables'
import { createDrafts, summarize } from './drafts.ts'
import {
  buildTableSchema,
  openTableSchema,
  pauseSchema,
  publishTableSchema,
  runSchema,
  scenarioSchema,
  solveTableSchema,
} from './schemas.ts'
import type { ServerOptions } from './types.ts'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function createServer({
  simulator,
  tables,
  clientDir,
  live,
}: ServerOptions): FastifyInstance {
  const server = Fastify()

  // The dashboard runs local code. Other websites must not reach it, also not by DNS rebinding.
  server.removeContentTypeParser('text/plain')
  server.addHook('onRequest', async (request, reply) => {
    if (!LOCAL_HOSTS.has(request.hostname)) {
      await reply.code(403).send({ message: 'The dashboard only answers local requests' })
    }
  })
  server.setErrorHandler((error: Error, _request, reply) => {
    return reply.code(400).send({ message: error.message })
  })

  server.get('/api/games', () => simulator.games())
  server.get('/api/runs', () => simulator.runs())
  server.post('/api/runs', (request) => simulator.start(runSchema.parse(request.body)))
  server.post<{ Params: { id: string } }>('/api/runs/:id/cancel', (request) => {
    simulator.cancel(request.params.id)
    return simulator.run(request.params.id)
  })
  server.post('/api/scenarios', (request) => simulator.play(scenarioSchema.parse(request.body)))

  server.get('/api/live', async () => {
    if (!live) {
      return { connected: false }
    }
    try {
      const [stats, controls] = await Promise.all([live.stats(), live.controls()])
      return { connected: true, stats, controls }
    } catch {
      return { connected: false }
    }
  })
  for (const action of ['pause', 'resume'] as const) {
    server.post(`/api/live/${action}`, async (request) => {
      if (!live) {
        throw new Error('This dashboard is not connected to a Fortuna server')
      }
      const change = pauseSchema.parse(request.body)
      return live[action]({ ...change, actor: 'dashboard' })
    })
  }

  function tableStore() {
    if (!tables) {
      throw new Error('This dashboard was started without a place to keep tables')
    }
    return tables
  }

  const drafts = createDrafts()

  server.post('/api/tables/build', async (request) => {
    return drafts.add(await simulator.buildTable(buildTableSchema.parse(request.body)))
  })
  server.post('/api/tables/open', async (request) => {
    const { version, ...where } = openTableSchema.parse(request.body)
    const table = await tableStore().get(where.gameId, where.mode, version)
    if (!table) {
      throw new Error('No such version')
    }
    return drafts.add(table)
  })
  server.post<{ Params: { id: string } }>('/api/tables/drafts/:id/solve', (request) => {
    const { weights, targetRtp, costMultiplier, locked } = solveTableSchema.parse(request.body)
    const table = drafts.withWeights(request.params.id, weights)
    return solveWeights(table.rows, {
      targetRtp,
      ...(costMultiplier ? { costMultiplier } : {}),
      ...(locked ? { locked } : {}),
    })
  })
  server.post<{ Params: { id: string } }>('/api/tables/drafts/:id/publish', async (request) => {
    const { weights, note } = publishTableSchema.parse(request.body)
    const store = tableStore()
    const table = drafts.withWeights(request.params.id, weights)
    const problems = await simulator.verifyTable(table)
    if (problems.length > 0) {
      const shown = problems.slice(0, 3).join('; ')
      throw new Error(`The table does not match the game: ${shown} (${problems.length} problems)`)
    }
    return store.publish(table, note)
  })
  server.get<{ Params: { id: string; row: string; story: string } }>(
    '/api/tables/drafts/:id/stories/:row/:story',
    (request) => {
      const { id, row, story } = request.params
      return { draws: drafts.story(id, Number(row), Number(story)) }
    },
  )
  server.get<{ Params: { gameId: string; mode: string; version: string } }>(
    '/api/tables/:gameId/:mode/:version/summary',
    async (request, reply) => {
      const { gameId, mode, version } = request.params
      const table = await tableStore().get(gameId, mode, Number(version))
      if (!table) {
        return reply.code(404).send({ message: 'No such version' })
      }
      return { gameId, mode, mathHash: table.mathHash, rows: summarize(table.rows) }
    },
  )
  server.get<{ Params: { gameId: string; mode: string } }>('/api/tables/:gameId/:mode', (request) =>
    tableStore().versions(request.params.gameId, request.params.mode),
  )

  if (clientDir && existsSync(clientDir)) {
    server.register(fastifyStatic, { root: clientDir })
  }
  return server
}
