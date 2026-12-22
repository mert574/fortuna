import { createHmac } from 'node:crypto'
import type { Drift } from './stats.ts'
import type { Alert, AlertRules, FinishedRound, Webhook } from './types.ts'

const DEFAULT_RULES: AlertRules = { windowRounds: 1000, maxDeviations: 4 }
const DELIVERY_ATTEMPTS = 3
const DELIVERY_TIMEOUT_MS = 5000
const RETRY_DELAY_MS = 500

export type AlertListener = (alert: Alert) => void

export interface AlertHub {
  rules: AlertRules
  subscribe(listener: AlertListener): () => void
  raise(alert: Omit<Alert, 'time'>): void
  checkDrift(round: FinishedRound, drift: Drift | undefined, expected: number | undefined): void
}

async function deliver(webhook: Webhook, alert: Alert): Promise<void> {
  const body = JSON.stringify(alert)
  const headers: Record<string, string> = { 'content-type': 'application/json' }
  if (webhook.secret) {
    headers['x-fortuna-signature'] = createHmac('sha256', webhook.secret).update(body).digest('hex')
  }
  for (let attempt = 1; attempt <= DELIVERY_ATTEMPTS; attempt += 1) {
    try {
      const response = await fetch(webhook.url, {
        method: 'POST',
        headers,
        body,
        signal: AbortSignal.timeout(DELIVERY_TIMEOUT_MS),
      })
      if (response.ok) {
        return
      }
    } catch {
      // Try again below.
    }
    await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS * attempt))
  }
  console.error('Webhook delivery failed', webhook.url, alert.kind)
}

export function createAlertHub(
  webhooks: readonly Webhook[],
  rules: Partial<AlertRules> = {},
  clock: () => number = Date.now,
): AlertHub {
  const listeners = new Set<AlertListener>()
  const drifting = new Set<string>()
  const active = { ...DEFAULT_RULES, ...rules }

  function raise(alert: Omit<Alert, 'time'>): void {
    const full = { time: clock(), ...alert }
    listeners.forEach((listener) => listener(full))
    webhooks.forEach((webhook) => void deliver(webhook, full))
  }

  return {
    rules: active,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    raise,
    checkDrift(round, drift, expected) {
      if (!drift || expected === undefined) {
        return
      }
      const key = `${round.gameId}/${round.mode}`
      const off = Math.abs(drift.rtp - expected)
      const limit = active.maxDeviations * Math.max(drift.stdError, Number.EPSILON)
      if (off <= limit) {
        drifting.delete(key)
        return
      }
      if (drifting.has(key)) {
        return
      }
      drifting.add(key)
      raise({
        kind: 'rtp-drift',
        gameId: round.gameId,
        mode: round.mode,
        message: `RTP over the last ${drift.rounds} rounds is ${(drift.rtp * 100).toFixed(2)}%, expected ${(expected * 100).toFixed(2)}%`,
      })
    },
  }
}
