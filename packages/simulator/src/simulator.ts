import { availableParallelism } from 'node:os'
import { resolve } from 'node:path'
import { Piscina } from 'piscina'
import type { OutcomeTable, TableRow } from '@fortuna/core'
import { mergeTallies, summarize } from './tally.ts'
import type {
  ChunkTask,
  Collected,
  CollectTask,
  GameInfo,
  Job,
  Run,
  RunRequest,
  ScenarioResult,
  Simulator,
  SimulatorOptions,
  TableRequest,
  Tally,
  TaskResult,
} from './types.ts'

const CHUNK_ROUNDS = 20_000
const MAX_ROUNDS = 1_000_000_000
const DEFAULT_ROUNDS = 1_000_000
const DEFAULT_TABLE_ROUNDS = 500_000
const DEFAULT_STORIES = 3
const MAX_TABLE_ROUNDS = 2 ** 31

export function createSimulator(options: SimulatorOptions): Simulator {
  const modulePath = resolve(options.modulePath)
  const threads = options.threads ?? Math.max(availableParallelism() - 1, 1)
  const jobs = new Map<string, Job>()

  // A new pool every time, so the workers import the game code as it is now.
  function openPool(): Piscina {
    const filename = new URL('./worker.ts', import.meta.url).href
    return new Piscina({ filename, maxThreads: threads })
  }

  async function inFreshWorker<Result>(name: string, task: object): Promise<Result> {
    const pool = openPool()
    try {
      return await pool.run(task, { name })
    } finally {
      await pool.destroy()
    }
  }

  function record(run: Run, result: TaskResult, tallies: Tally[]): void {
    const total = mergeTallies(tallies.filter(Boolean))
    run.mathHash = result.mathHash
    run.mathJson = result.mathJson
    run.completedRounds = total.rounds
    run.stats = summarize(total, run.request.method === 'exact')
  }

  async function calculate(run: Run, pool: Piscina): Promise<void> {
    const task = { modulePath, request: run.request }
    const result: TaskResult = await pool.run(task, { name: 'exact' })
    record(run, result, [result.tally])
    run.totalRounds = run.completedRounds
  }

  async function simulate(run: Run, pool: Piscina): Promise<void> {
    const { request, totalRounds } = run
    const seed = request.seed ?? run.id
    const chunkCount = Math.ceil(totalRounds / CHUNK_ROUNDS)
    const tallies: Tally[] = []
    let next = 0

    async function work(): Promise<void> {
      while (next < chunkCount && run.status === 'running') {
        const chunk = next++
        const rounds = Math.min(CHUNK_ROUNDS, totalRounds - chunk * CHUNK_ROUNDS)
        const task: ChunkTask = { modulePath, request, seed, chunk, rounds }
        const result: TaskResult = await pool.run(task, { name: 'chunk' })
        tallies[chunk] = result.tally
        record(run, result, tallies)
      }
    }

    await Promise.all(Array.from({ length: threads }, work))
  }

  async function execute(run: Run, pool: Piscina): Promise<void> {
    try {
      if (run.request.method === 'exact') {
        await calculate(run, pool)
      } else {
        await simulate(run, pool)
      }
      if (run.status === 'running') {
        run.status = 'done'
      }
    } catch (error) {
      if (run.status === 'running') {
        run.status = 'failed'
        run.error = error instanceof Error ? error.message : String(error)
      }
    } finally {
      run.finishedAt = Date.now()
      await pool.destroy()
    }
  }

  async function buildTable(request: TableRequest): Promise<OutcomeTable> {
    const totalRounds = request.rounds ?? DEFAULT_TABLE_ROUNDS
    const stories = request.stories ?? DEFAULT_STORIES
    const isValid =
      Number.isInteger(totalRounds) && totalRounds > 0 && totalRounds <= MAX_TABLE_ROUNDS
    if (!isValid || !Number.isInteger(stories) || stories < 1) {
      throw new Error('rounds and stories must be whole numbers above zero')
    }
    const seed = request.seed ?? crypto.randomUUID()
    const chunkCount = Math.ceil(totalRounds / CHUNK_ROUNDS)
    const pool = openPool()
    try {
      const results: Collected[] = await Promise.all(
        Array.from({ length: chunkCount }, (_, chunk) => {
          const rounds = Math.min(CHUNK_ROUNDS, totalRounds - chunk * CHUNK_ROUNDS)
          const task: CollectTask = {
            modulePath,
            request: { ...request, stories },
            seed: `${seed}:${chunk}`,
            rounds,
          }
          return pool.run(task, { name: 'collect' })
        }),
      )
      const merged = new Map<string, TableRow>()
      for (const { rows } of results) {
        for (const { payout, tags, count, stories: found } of rows) {
          const key = JSON.stringify([tags, payout])
          const row = merged.get(key) ?? { payout, tags, weight: 0, observed: 0, stories: [] }
          row.weight += count
          row.observed += count
          row.stories.push(...found.slice(0, stories - row.stories.length))
          merged.set(key, row)
        }
      }
      return {
        gameId: request.gameId,
        mode: request.mode,
        mathHash: results[0]?.mathHash ?? '',
        rows: [...merged.values()].toSorted((left, right) => {
          return left.payout - right.payout || left.tags.join().localeCompare(right.tags.join())
        }),
      }
    } finally {
      await pool.destroy()
    }
  }

  function findJob(id: string): Job {
    const job = jobs.get(id)
    if (!job) {
      throw new Error(`Unknown run ${id}`)
    }
    return job
  }

  function start(request: RunRequest): Run {
    let totalRounds = 0
    if (request.method === 'simulate') {
      totalRounds = request.rounds ?? DEFAULT_ROUNDS
      const isValid = Number.isInteger(totalRounds) && totalRounds > 0 && totalRounds <= MAX_ROUNDS
      if (!isValid) {
        throw new Error(`rounds must be a whole number from 1 to ${MAX_ROUNDS}`)
      }
    }
    const run: Run = {
      id: crypto.randomUUID(),
      request,
      status: 'running',
      startedAt: Date.now(),
      completedRounds: 0,
      totalRounds,
    }
    const pool = openPool()
    jobs.set(run.id, { run, pool, finished: execute(run, pool) })
    return run
  }

  function cancel(id: string): void {
    const { run, pool } = findJob(id)
    if (run.status === 'running') {
      run.status = 'cancelled'
      void pool.destroy()
    }
  }

  return {
    games: () => inFreshWorker<GameInfo[]>('describe', { modulePath }),
    play: (request) => inFreshWorker<ScenarioResult>('scenario', { modulePath, request }),
    buildTable,
    verifyTable: (table) => inFreshWorker<string[]>('verify', { modulePath, table }),
    start,
    cancel,
    runs: () => [...jobs.values()].map((job) => job.run).toReversed(),
    run: (id) => jobs.get(id)?.run,
    async wait(id) {
      const { run, finished } = findJob(id)
      await finished
      return run
    },
    async close() {
      jobs.forEach((job) => cancel(job.run.id))
      await Promise.all([...jobs.values()].map((job) => job.finished))
    },
  }
}
