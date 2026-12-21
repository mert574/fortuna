import { fileURLToPath } from 'node:url'
import { createSimulator } from '@fortuna/simulator'
import { afterAll, expect, test } from 'vitest'
import { createServer } from '../src/server/server.ts'

const modulePath = fileURLToPath(new URL('../../examples/src/dashboard.ts', import.meta.url))
const simulator = createSimulator({ modulePath, threads: 2 })
const server = createServer({ simulator })
const headers = { host: 'localhost:4700' }

afterAll(() => simulator.close())

test('runs a simulation over the API', async () => {
  const payload = {
    method: 'simulate',
    gameId: 'dice',
    mode: 'main',
    input: { rollUnder: 50 },
    rounds: 1000,
  }

  const started = await server.inject({ method: 'POST', url: '/api/runs', headers, payload })
  await simulator.wait(started.json().id)
  const runs = await server.inject({ url: '/api/runs', headers })

  expect(runs.json()[0]).toMatchObject({ status: 'done', completedRounds: 1000 })
})

test('refuses other hosts and non JSON bodies', async () => {
  const rebound = await server.inject({ url: '/api/games', headers: { host: 'evil.example' } })
  const form = await server.inject({
    method: 'POST',
    url: '/api/runs',
    headers: { ...headers, 'content-type': 'text/plain' },
    payload: '{}',
  })

  expect(rebound.statusCode).toBe(403)
  expect(form.statusCode).toBe(400)
})

test('rejects a bad request', async () => {
  const response = await server.inject({ method: 'POST', url: '/api/runs', headers, payload: {} })

  expect(response.statusCode).toBe(400)
})
