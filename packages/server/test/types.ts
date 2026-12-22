export type WatchMethod = (
  request: unknown,
  metadata: import('@grpc/grpc-js').Metadata,
) => import('@grpc/grpc-js').ClientReadableStream<unknown>

export interface RoundReply {
  round_id: string
  status: string
  credits: { tx_id: string; player: string; amount: string }[]
}
