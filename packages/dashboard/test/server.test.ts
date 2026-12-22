import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { createSimulator } from '@fortuna/simulator'
import { fileTableStore } from '@fortuna/tables/store'
import { afterAll, describe, expect, test } from 'vitest'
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

describe('tables', () => {
  let directory: string | undefined
  afterAll(async () => {
    if (directory) {
      await rm(directory, { recursive: true })
    }
  })

  test('builds, solves, publishes and opens a table', async () => {
    directory = await mkdtemp(join(tmpdir(), 'fortuna-dashboard-'))
    const tableServer = createServer({ simulator, tables: fileTableStore(directory) })
    const post = (url: string, payload: object) => {
      return tableServer.inject({ method: 'POST', url, headers, payload })
    }

    const built = await post('/api/tables/build', {
      gameId: 'slots',
      mode: 'base',
      rounds: 20_000,
      stories: 2,
      seed: 'dashboard',
    })
    const draft = built.json()
    expect(draft.rows[0]).toMatchObject({ stories: 2 })
    expect(draft).not.toHaveProperty('rows.0.stories.0')

    const weights = draft.rows.map((row: { weight: number }) => row.weight)
    const solved = await post(`/api/tables/drafts/${draft.id}/solve`, { weights, targetRtp: 0.9 })
    expect(solved.json().rtp).toBeCloseTo(0.9, 4)

    const published = await post(`/api/tables/drafts/${draft.id}/publish`, {
      weights: solved.json().weights,
      note: 'solved',
    })
    expect(published.json()).toMatchObject({ version: 1, note: 'solved' })

    const versions = await tableServer.inject({ url: '/api/tables/slots/base', headers })
    expect(versions.json()).toHaveLength(1)
    const story = await tableServer.inject({
      url: `/api/tables/drafts/${draft.id}/stories/0/0`,
      headers,
    })
    expect(story.json().draws.length).toBeGreaterThan(0)
    const summary = await tableServer.inject({ url: '/api/tables/slots/base/1/summary', headers })
    expect(summary.json().rows).toHaveLength(draft.rows.length)
    expect(summary.json().rows[0]).toMatchObject({ tags: [], observed: expect.any(Number) })
    const opened = await post('/api/tables/open', { gameId: 'slots', mode: 'base', version: 1 })
    expect(opened.json().rows.map((row: { weight: number }) => row.weight)).toEqual(
      solved.json().weights,
    )
  }, 60_000)

  test('refuses weights that do not fit the draft', async () => {
    const tableServer = createServer({ simulator, tables: fileTableStore(directory as string) })
    const gone = await tableServer.inject({
      method: 'POST',
      url: '/api/tables/drafts/nothing/publish',
      headers,
      payload: { weights: [1], note: '' },
    })
    expect(gone.statusCode).toBe(400)
    expect(gone.json().message).toContain('draft is gone')
  })

  test('says so when there is nowhere to keep tables', async () => {
    const response = await server.inject({ url: '/api/tables/slots/base', headers })
    expect(response.statusCode).toBe(400)
  })
})
