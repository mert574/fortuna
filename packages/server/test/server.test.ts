import { credentials, Metadata } from '@grpc/grpc-js'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'
import { localSource, memoryStorage } from '@fortuna/core'
import { dice } from '../../examples/src/dice/game.ts'
import { listen, PROTO_PATH } from '../src/index.ts'
import { loadServices } from '../src/proto.ts'
import type { RunningServer } from '../src/index.ts'
import type { Alert } from '../src/types.ts'
import type { RoundReply, WatchMethod } from './types.ts'

const BET = '100'

function connect(port: number, token?: string) {
  const client = new (loadServices().Fortuna)(`127.0.0.1:${port}`, credentials.createInsecure())
  const metadata = new Metadata()
  if (token) {
    metadata.set('authorization', token)
  }
  function call<Reply>(method: string, request: unknown): Promise<Reply> {
    return new Promise((resolve, reject) => {
      const send = client[method] as (
        request: unknown,
        metadata: Metadata,
        callback: (error: Error | null, reply: Reply) => void,
      ) => void
      send.call(client, request, metadata, (error, reply) =>
        error ? reject(error) : resolve(reply),
      )
    })
  }
  return { client, metadata, call }
}

describe('fortuna server', () => {
  let running: RunningServer

  beforeEach(async () => {
    running = await listen(
      {
        games: [dice],
        storage: memoryStorage(),
        random: localSource,
        expectedRtp: { 'dice/main': 0.5 },
        alertRules: { windowRounds: 50, maxDeviations: 3 },
        token: 'secret',
      },
      '127.0.0.1:0',
    )
  })

  afterEach(async () => {
    await running.stop()
  })

  function start(requestId: string, player = 'p1') {
    return connect(running.port, 'secret').call<RoundReply>('Start', {
      game_id: 'dice',
      request_id: requestId,
      currency: 'EUR',
      bets: { [player]: BET },
      staked: { [player]: BET },
      mode: 'main',
      input_json: '{"rollUnder":25}',
    })
  }

  test('plays a round and says what the operator owes', async () => {
    const view = await start('r1')
    expect(view.status).toBe('ended')
    const again = await start('r1')
    expect(again.credits).toEqual(view.credits)
    const games = await connect(running.port, 'secret').call<{ games: { id: string }[] }>(
      'ListGames',
      {},
    )
    expect(games.games.map((game) => game.id)).toEqual(['dice'])
  })

  test('quotes the stake and refuses one that does not match', async () => {
    const { call } = connect(running.port, 'secret')
    const quote = await call<{ stakes: Record<string, string> }>('QuoteStart', {
      game_id: 'dice',
      currency: 'EUR',
      bets: { p1: BET },
      mode: 'main',
      input_json: '{"rollUnder":25}',
    })
    expect(quote.stakes).toEqual({ p1: BET })

    const wrong = call('Start', {
      game_id: 'dice',
      request_id: 'w1',
      currency: 'EUR',
      bets: { p1: BET },
      staked: { p1: '99' },
      mode: 'main',
      input_json: '{"rollUnder":25}',
    })
    await expect(wrong).rejects.toMatchObject({ code: 9, details: 'wrong-stake' })
  })

  test('rejects calls without the token', async () => {
    await expect(connect(running.port).call('ListGames', {})).rejects.toMatchObject({ code: 16 })
  })

  test('maps engine errors to gRPC codes', async () => {
    const bad = connect(running.port, 'secret').call('Start', {
      game_id: 'nope',
      request_id: 'x',
      currency: 'EUR',
      bets: { p1: BET },
      staked: { p1: BET },
    })
    await expect(bad).rejects.toMatchObject({ code: 5 })
  })

  test('counts finished rounds in the live stats', async () => {
    for (let index = 0; index < 20; index += 1) {
      await start(`s${index}`)
    }
    const { modes } = await connect(running.port, 'secret').call<{
      modes: { game_id: string; rounds: number; staked: string; expected_rtp: number }[]
    }>('Stats', {})
    expect(modes).toHaveLength(1)
    expect(modes[0]).toMatchObject({
      game_id: 'dice',
      rounds: 20,
      staked: '2000',
      expected_rtp: 0.5,
    })
  })

  test('a paused game or player refuses new rounds and the pause is logged', async () => {
    const { call } = connect(running.port, 'secret')
    await call('Pause', { scope: 'GAME', target: 'dice', actor: 'ops', reason: 'investigating' })
    await expect(start('p-1')).rejects.toMatchObject({ code: 9 })
    await call('Resume', { scope: 'GAME', target: 'dice', actor: 'ops', reason: 'all clear' })
    await expect(start('p-2')).resolves.toMatchObject({ status: 'ended' })

    await call('Pause', { scope: 'PLAYER', target: 'p1', actor: 'ops', reason: 'fraud check' })
    await expect(start('p-3')).rejects.toMatchObject({ code: 9 })
    const state = await call<{ paused: unknown[]; log: { actor: string; action: string }[] }>(
      'Controls',
      {},
    )
    expect(state.paused).toHaveLength(1)
    expect(state.log.map((entry) => `${entry.actor} ${entry.action}`)).toEqual([
      'ops pause',
      'ops resume',
      'ops pause',
    ])
  })

  test('streams an alert when the live RTP drifts from the expected one', async () => {
    const { client, metadata } = connect(running.port, 'secret')
    const alerts: Alert[] = []
    const stream = (client['Watch'] as WatchMethod)({}, metadata)
    stream.on('data', (alert: Alert) => alerts.push(alert))
    stream.on('error', () => undefined)
    // The game pays back about 90% but the server was told to expect 50%.
    for (let index = 0; index < 120; index += 1) {
      await connect(running.port, 'secret').call('Start', {
        game_id: 'dice',
        request_id: `d${index}`,
        currency: 'EUR',
        bets: { p1: BET },
        staked: { p1: BET },
        mode: 'main',
        input_json: '{"rollUnder":98}',
      })
    }
    await new Promise((resolve) => setTimeout(resolve, 100))
    stream.cancel()
    expect(alerts.some((alert) => alert.kind === 'rtp-drift')).toBe(true)
  })

  test('exposes the proto file', () => {
    expect(PROTO_PATH.endsWith('fortuna.proto')).toBe(true)
  })
})
