import { Metadata, Server, ServerCredentials, status } from '@grpc/grpc-js'
import type { ServerUnaryCall, ServerWritableStream, sendUnaryData } from '@grpc/grpc-js'
import { FortunaError } from '@fortuna/core'
import type { ErrorCode, FairSeedStore } from '@fortuna/core'
import { loadServices } from './proto.ts'
import { createService } from './service.ts'
import type { Service } from './service.ts'
import type {
  Scope,
  ServerOptions,
  WireAct,
  WirePause,
  WirePlayer,
  WireQuoteAct,
  WireQuoteStart,
  WireRotate,
  WireStart,
  WireView,
} from './types.ts'
import {
  actFrom,
  actQuoteTo,
  alertTo,
  commitmentTo,
  entryTo,
  quoteActFrom,
  quoteStartFrom,
  quoteTo,
  startFrom,
  statsTo,
  viewTo,
} from './wire.ts'

const CODES: Record<ErrorCode, status> = {
  'unknown-game': status.NOT_FOUND,
  'unknown-round': status.NOT_FOUND,
  'invalid-request': status.INVALID_ARGUMENT,
  'not-allowed': status.PERMISSION_DENIED,
  'wrong-stake': status.FAILED_PRECONDITION,
  conflict: status.ABORTED,
  unsupported: status.UNIMPLEMENTED,
  paused: status.FAILED_PRECONDITION,
}

export interface RunningServer {
  service: Service
  port: number
  stop(): Promise<void>
}

function scopeOf(wire: string): Scope {
  if (wire === 'GAME') {
    return 'game'
  }
  if (wire === 'PLAYER') {
    return 'player'
  }
  throw new FortunaError('invalid-request', 'Scope must be GAME or PLAYER')
}

function failure(error: unknown): { code: status; message: string; details: string } {
  if (error instanceof FortunaError) {
    return { code: CODES[error.code], message: error.message, details: error.code }
  }
  console.error(error)
  return { code: status.INTERNAL, message: 'Internal error', details: 'internal' }
}

export async function listen(options: ServerOptions, address: string): Promise<RunningServer> {
  const service = createService(options)
  const server = new Server()

  function checkToken(metadata: Metadata): void {
    if (options.token !== undefined && metadata.get('authorization')[0] !== options.token) {
      throw Object.assign(new Error('Unauthorized'), { unauthorized: true })
    }
  }

  function unary<Request, Reply>(handle: (request: Request) => Promise<Reply> | Reply) {
    return (call: ServerUnaryCall<Request, Reply>, callback: sendUnaryData<Reply>): void => {
      void (async () => {
        try {
          checkToken(call.metadata)
          callback(null, await handle(call.request))
        } catch (error) {
          if (error instanceof Error && 'unauthorized' in error) {
            callback({ code: status.UNAUTHENTICATED, message: error.message })
            return
          }
          callback(failure(error))
        }
      })()
    }
  }

  function fairSeeds(): FairSeedStore {
    if (!options.fair) {
      throw new FortunaError('unsupported', 'This server was started without fair seeds')
    }
    return options.fair
  }

  const { Fortuna } = loadServices()
  server.addService(Fortuna.service, {
    ListGames: unary(() => ({ games: service.games() })),
    Start: unary(async (request: WireStart) => viewTo(await service.start(startFrom(request)))),
    Act: unary(async (request: WireAct) => viewTo(await service.act(actFrom(request)))),
    QuoteStart: unary(async (request: WireQuoteStart) =>
      quoteTo(await service.engine.quoteStart(quoteStartFrom(request))),
    ),
    QuoteAct: unary(async (request: WireQuoteAct) =>
      actQuoteTo(await service.engine.quoteAct(quoteActFrom(request))),
    ),
    View: unary(async (request: WireView) =>
      viewTo(await service.view(request.round_id, request.player)),
    ),
    Commitment: unary(async (request: WirePlayer) =>
      commitmentTo(await fairSeeds().commitment(request.player)),
    ),
    RotateSeed: unary(async (request: WireRotate) => {
      const rotation = await fairSeeds().rotate(request.player, request.client_seed)
      if (rotation === 'round-open') {
        throw new FortunaError('conflict', 'A round using the current seed is still open')
      }
      return {
        revealed_server_seed: rotation.revealedServerSeed,
        next: commitmentTo(rotation.next),
      }
    }),
    Pause: unary((request: WirePause) =>
      entryTo(service.pause({ ...request, scope: scopeOf(request.scope) })),
    ),
    Resume: unary((request: WirePause) =>
      entryTo(service.resume({ ...request, scope: scopeOf(request.scope) })),
    ),
    Controls: unary(() => {
      const { paused, log } = service.controls.state()
      return { paused: paused.map(entryTo), log: log.map(entryTo) }
    }),
    Stats: unary(() => statsTo(service.stats())),
    Watch(call: ServerWritableStream<unknown, unknown>) {
      try {
        checkToken(call.metadata)
      } catch {
        call.emit('error', { code: status.UNAUTHENTICATED, message: 'Unauthorized' })
        return
      }
      const unsubscribe = service.alerts.subscribe((alert) => call.write(alertTo(alert)))
      call.on('cancelled', unsubscribe)
      call.on('close', unsubscribe)
    },
  })

  const port = await new Promise<number>((resolve, reject) => {
    server.bindAsync(address, ServerCredentials.createInsecure(), (error, bound) =>
      error ? reject(error) : resolve(bound),
    )
  })
  return {
    service,
    port,
    stop: () =>
      new Promise((resolve) => {
        server.tryShutdown(() => resolve())
      }),
  }
}
