import { existsSync } from 'node:fs'
import fastifyStatic from '@fastify/static'
import Fastify, { type FastifyInstance } from 'fastify'
import { runSchema, scenarioSchema } from './schemas.ts'
import type { ServerOptions } from './types.ts'

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

export function createServer({ simulator, clientDir }: ServerOptions): FastifyInstance {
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

  if (clientDir && existsSync(clientDir)) {
    server.register(fastifyStatic, { root: clientDir })
  }
  return server
}
