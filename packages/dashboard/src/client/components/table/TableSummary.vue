<script setup lang="ts">
import type { SampleError } from '@fortuna/tables'
import { computed } from 'vue'
import { count, oneIn, percent, points } from '../../format.ts'
import type { Headline } from '../../types.ts'

const props = defineProps<{
  now: Headline
  live?: Headline | undefined
  liveLabel: string
  sample: SampleError
  isBusy: boolean
}>()

const target = defineModel<number>('target', { required: true })
defineEmits<{ solve: [] }>()

const off = computed(() => props.now.rtp - target.value / 100)
const state = computed(() => {
  const distance = Math.abs(off.value)
  if (distance < 0.00005) {
    return { text: 'On target', tone: 'bg-emerald-100 text-emerald-800' }
  }
  const text = `${points(off.value, 3)} from target`
  return {
    text,
    tone: distance < 0.005 ? 'bg-amber-100 text-amber-900' : 'bg-red-100 text-red-800',
  }
})

const scaleMax = computed(() => Math.max(target.value / 100, props.now.rtp) * 1.25)
const fill = computed(() => `${Math.min((props.now.rtp / scaleMax.value) * 100, 100)}%`)
const tick = computed(() => `${Math.min((target.value / 100 / scaleMax.value) * 100, 100)}%`)

function change(now: number, before: number | undefined, digits = 2): string {
  return before === undefined ? '' : points(now - before, digits)
}
const vsLive = computed(() => {
  return props.live ? `${change(props.now.rtp, props.live.rtp, 3)} vs ${props.liveLabel}` : ''
})
</script>

<template>
  <section class="grid gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(0,1fr)]">
    <div class="space-y-3">
      <div class="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <span class="text-xs font-medium uppercase tracking-wide text-neutral-500">
          Return to player
        </span>
        <span class="text-4xl font-semibold tabular-nums">{{ percent(now.rtp, 3) }}</span>
        <span class="rounded-full px-2 py-0.5 text-xs font-medium" :class="state.tone">
          {{ state.text }}
        </span>
        <span v-if="vsLive" class="text-xs text-neutral-500">{{ vsLive }}</span>
      </div>

      <div class="relative h-2 rounded-full bg-neutral-200 dark:bg-neutral-800" aria-hidden="true">
        <div class="h-2 rounded-full bg-indigo-500" :style="{ width: fill }"></div>
        <div
          class="absolute -top-1 h-4 w-0.5 rounded bg-neutral-900 dark:bg-neutral-100"
          :style="{ left: tick }"
        ></div>
      </div>

      <div class="flex flex-wrap items-end gap-3">
        <label class="label w-32">
          Target RTP (%)
          <input v-model.number="target" type="number" step="0.01" class="field tabular-nums" />
        </label>
        <button type="button" class="button" :disabled="isBusy" @click="$emit('solve')">
          Match target RTP
        </button>
        <p class="max-w-sm pb-1 text-xs text-neutral-500">
          Locked groups keep their chance. The rest are scaled together, so the shape of the table
          stays.
        </p>
      </div>
    </div>

    <dl class="grid grid-cols-2 content-start gap-x-6 gap-y-3 text-sm">
      <div>
        <dt class="text-xs text-neutral-500">Hit frequency</dt>
        <dd class="text-lg tabular-nums">{{ percent(now.hitRate, 2) }}</dd>
        <dd class="text-xs text-neutral-500">
          {{ oneIn(now.hitRate) }}
          <template v-if="live"> · {{ change(now.hitRate, live.hitRate) }}</template>
        </dd>
      </div>
      <div>
        <dt class="text-xs text-neutral-500">Volatility</dt>
        <dd class="text-lg tabular-nums">{{ now.volatility.toFixed(2) }}</dd>
        <dd v-if="live" class="text-xs text-neutral-500">
          {{ (now.volatility - live.volatility).toFixed(2) }} vs {{ liveLabel }}
        </dd>
      </div>
      <div>
        <dt class="text-xs text-neutral-500">Max win</dt>
        <dd class="text-lg tabular-nums">{{ count(Math.round(now.maxPayout)) }}x</dd>
        <dd class="text-xs text-neutral-500">{{ oneIn(now.maxChance) }}</dd>
      </div>
      <div>
        <dt class="text-xs text-neutral-500">Built from</dt>
        <dd class="text-lg tabular-nums">{{ count(sample.rounds) }}</dd>
        <dd class="text-xs text-neutral-500">
          rounds, {{ percent(sample.rtp, 2) }} ± {{ percent(sample.margin, 2) }}
        </dd>
      </div>
      <p
        v-if="sample.thinRows"
        class="col-span-2 rounded-md bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-200"
      >
        {{ count(sample.thinRows) }} rows were seen only once and carry
        {{ percent(sample.thinShare, 0) }} of the built RTP. Build with more rounds to firm up the
        rare wins.
      </p>
    </dl>
  </section>
</template>
