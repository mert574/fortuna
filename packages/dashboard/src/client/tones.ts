import type { Tone } from '@fortuna/simulator'

export const FILLS: Record<Tone, string> = {
  good: 'bg-emerald-600 text-white',
  bad: 'bg-red-600 text-white',
  dark: 'bg-neutral-950 text-white',
  plain: 'bg-neutral-200 dark:bg-neutral-700',
  muted: 'bg-neutral-100 dark:bg-neutral-800',
}

export const INKS: Record<Tone, string> = {
  good: 'text-emerald-600',
  bad: 'text-red-600',
  dark: 'text-neutral-900',
  plain: 'text-neutral-900',
  muted: 'text-neutral-400',
}
