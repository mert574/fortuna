import type { RoundSink } from './types.ts'

const FLUSH_ROUNDS = 500
const FLUSH_MS = 2000

export const CLICKHOUSE_TABLE = `CREATE TABLE IF NOT EXISTS fortuna_rounds_log (
  time DateTime64(3),
  round_id String,
  game_id LowCardinality(String),
  mode LowCardinality(String),
  currency LowCardinality(String),
  staked UInt64,
  paid UInt64,
  tags Array(String)
) ENGINE = MergeTree ORDER BY (game_id, mode, time)`

interface ClickHouseOptions {
  /** For example http://localhost:8123 */
  url: string
  user?: string
  password?: string
}

/** Finished rounds are sent in batches over the HTTP interface. Create the table with CLICKHOUSE_TABLE. */
export function clickHouseSink(options: ClickHouseOptions): RoundSink & { flush(): Promise<void> } {
  let buffer: string[] = []
  let timer: NodeJS.Timeout | undefined

  async function flush(): Promise<void> {
    clearTimeout(timer)
    timer = undefined
    if (buffer.length === 0) {
      return
    }
    const body = buffer.join('\n')
    buffer = []
    const url = new URL(options.url)
    url.searchParams.set('query', 'INSERT INTO fortuna_rounds_log FORMAT JSONEachRow')
    const headers: Record<string, string> = {}
    if (options.user) {
      headers['authorization'] =
        `Basic ${Buffer.from(`${options.user}:${options.password ?? ''}`).toString('base64')}`
    }
    const response = await fetch(url, { method: 'POST', headers, body })
    if (!response.ok) {
      throw new Error(`ClickHouse insert failed: ${response.status} ${await response.text()}`)
    }
  }

  return {
    flush,
    async record(round) {
      buffer.push(
        JSON.stringify({
          time: round.time,
          round_id: round.roundId,
          game_id: round.gameId,
          mode: round.mode,
          currency: round.currency,
          staked: round.staked.toString(),
          paid: round.paid.toString(),
          tags: round.tags,
        }),
      )
      if (buffer.length >= FLUSH_ROUNDS) {
        await flush()
        return
      }
      timer ??= setTimeout(() => void flush().catch(console.error), FLUSH_MS)
    },
  }
}
