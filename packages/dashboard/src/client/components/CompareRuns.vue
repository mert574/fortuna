<script setup lang="ts">
import type { Run, Stats } from '@fortuna/simulator'
import { computed } from 'vue'
import { count, inputText, percent, withMargin } from '../format.ts'
import type { Row, Series } from '../types.ts'
import BarChart from './BarChart.vue'

const props = defineProps<{ runs: Run[] }>()

const finished = computed(() => props.runs.filter((run) => run.stats))
const names = computed(() => {
  return finished.value.map((run, index) => {
    return `${index + 1}: ${run.mathHash?.slice(0, 8)} ${run.request.mode} ${inputText(run)}`
  })
})

const measures: [string, (stats: Stats) => string][] = [
  ['Rounds', (stats) => count(stats.rounds)],
  ['RTP', (stats) => withMargin(stats.rtp, stats.rtpMargin)],
  ['Volatility', (stats) => stats.volatility.toFixed(3)],
  ['Hit rate', (stats) => withMargin(stats.hitRate, stats.hitRateMargin)],
  ['Largest win', (stats) => `${stats.maxWinMultiple.toFixed(2)}x`],
  ['Rounds at max win', (stats) => percent(stats.maxWinRate, 4)],
]

const rows = computed<Row[]>(() => {
  return measures.map(([label, read]) => {
    return { label, values: finished.value.map((run) => read(run.stats!)) }
  })
})

const labels = computed(() => finished.value[0]?.stats?.buckets.map((bucket) => bucket.label) ?? [])
const series = computed<Series[]>(() => {
  return finished.value.map((run, index) => {
    const values = run.stats!.buckets.map((bucket) => bucket.share * 100)
    return { name: names.value[index] ?? '', values }
  })
})
const hasDifferentMath = computed(() => new Set(finished.value.map((run) => run.mathJson)).size > 1)
</script>

<template>
  <div v-if="finished.length" class="card space-y-3">
    <table class="w-full text-left text-sm">
      <thead>
        <tr>
          <th></th>
          <th v-for="name in names" :key="name" class="font-mono">{{ name }}</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.label"
          class="border-t border-neutral-200 dark:border-neutral-800"
        >
          <th class="py-1 font-medium">{{ row.label }}</th>
          <td v-for="(value, index) in row.values" :key="index">{{ value }}</td>
        </tr>
      </tbody>
    </table>
    <h3 class="text-sm font-medium">Share of rounds by payout (times the base bet)</h3>
    <BarChart :labels="labels" :series="series" />
    <details v-if="hasDifferentMath" class="text-sm">
      <summary>The math differs between these runs</summary>
      <div class="grid gap-2 sm:grid-cols-2">
        <pre v-for="(run, index) in finished" :key="run.id" class="overflow-auto font-mono text-xs"
          >{{ index + 1 }}: {{ run.mathJson }}</pre>
      </div>
    </details>
  </div>
</template>
