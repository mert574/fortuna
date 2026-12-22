import { execFile, spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { afterEach, describe, expect, test } from 'vitest'
import { localSource, memoryStorage } from '@fortuna/core'
import { dice } from '../../examples/src/dice/game.ts'
import { listen } from '../src/index.ts'
import type { RunningServer } from '../src/index.ts'

const run = promisify(execFile)
const root = fileURLToPath(new URL('../../..', import.meta.url))
const venv = `${root}.fortuna/venv/bin/python`
const python = existsSync(venv) ? venv : 'python3'
const hasGrpc = spawnSync(python, ['-c', 'import grpc, grpc_tools']).status === 0

describe.skipIf(!hasGrpc)('python client', () => {
  let running: RunningServer | undefined

  afterEach(async () => {
    await running?.stop()
  })

  test('a Python backend plays a game, takes the stakes itself and pauses it', async () => {
    running = await listen(
      {
        games: [dice],
        storage: memoryStorage(),
        random: localSource,
        token: 'secret',
      },
      '127.0.0.1:0',
    )
    const { stdout } = await run(
      python,
      [`${root}clients/python/smoke.py`, `127.0.0.1:${running.port}`],
      {
        cwd: `${root}clients/python`,
      },
    )
    expect(stdout.trim()).toBe('ok')
  }, 30_000)
})
