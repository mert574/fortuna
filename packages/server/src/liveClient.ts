import { credentials, Metadata } from '@grpc/grpc-js'
import { loadServices } from './proto.ts'
import type { LiveControl, LiveControls, LiveSource, LiveStats, WirePause } from './types.ts'

type Method<Reply> = (
  request: unknown,
  metadata: Metadata,
  callback: (error: Error | null, reply?: Reply) => void,
) => void

/** Reads a running Fortuna server. The dashboard uses it to show live numbers next to simulations. */
export function connectLive(address: string, token?: string): LiveSource {
  const client = new (loadServices().Fortuna)(address, credentials.createInsecure())
  const metadata = new Metadata()
  if (token) {
    metadata.set('authorization', token)
  }

  function call<Reply>(name: string, request: unknown = {}): Promise<Reply> {
    return new Promise((resolve, reject) => {
      const send = client[name] as Method<Reply>
      send.call(client, request, metadata, (error, reply) =>
        error ? reject(error) : resolve(reply as Reply),
      )
    })
  }

  return {
    stats: () => call<LiveStats>('Stats'),
    controls: () => call<LiveControls>('Controls'),
    pause: (change: WirePause) => call<LiveControl>('Pause', change),
    resume: (change: WirePause) => call<LiveControl>('Resume', change),
    close: () => client.close(),
  }
}
