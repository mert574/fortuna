import { loadPackageDefinition } from '@grpc/grpc-js'
import type { ServiceClientConstructor } from '@grpc/grpc-js'
import { loadSync } from '@grpc/proto-loader'
import { fileURLToPath } from 'node:url'

export const PROTO_PATH = fileURLToPath(new URL('../proto/fortuna.proto', import.meta.url))

export interface Services {
  Fortuna: ServiceClientConstructor
}

export function loadServices(): Services {
  const definition = loadSync(PROTO_PATH, {
    keepCase: true,
    longs: Number,
    enums: String,
    defaults: true,
    oneofs: true,
  })
  const loaded = loadPackageDefinition(definition) as unknown as {
    fortuna: { v1: Services }
  }
  return loaded.fortuna.v1
}
