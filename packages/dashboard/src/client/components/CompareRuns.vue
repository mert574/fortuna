<script setup lang="ts">
import { computed } from 'vue'
import { describeRuns } from '../describe.ts'
import { percent } from '../format.ts'
import { MEASURES } from '../measures.ts'
import type { Measure, NumberedRun, Series } from '../types.ts'
import BarChart from './BarChart.vue'

const props = defineProps<{ runs: NumberedRun[] }>()

// Oldest first, so the difference reads as "what changed".
const finished = computed(() => {
  return props.runs.filter((item) => item.run.stats).toSorted((a, b) => a.number - b.number)
})
const settings = computed(() => describeRuns(finished.value.map((item) => item.run)))
const settingNames = computed(() => Object.keys(settings.value[0] ?? {}))
const isPair = computed(() => finished.value.length === 2)

function differs(name: string): boolean {
  return new Set(settings.value.map((item) => item[name])).size > 1
}

function margin(measure: Measure, index: number): string | undefined {
  const value = measure.margin?.(finished.value[index]!.run.stats!)
  return value === undefined ? undefined : `± ${percent(value, 2)}`
}

function difference(measure: Measure): string {
  const [before, after] = finished.value.map((item) => measure.value(item.run.stats!))
  const change = after! - before!
  if (change === 0) {
    return 'same'
  }
  const sign = change > 0 ? '+' : '−'
  const write = measure.change ?? measure.text
  return `${sign}${write(Math.abs(change))}`
}

// Leaves out the empty payout ranges on both ends.
const range = computed(() => {
  const used = finished.value.flatMap((item) => {
    return item.run.stats!.buckets.flatMap((bucket, index) => (bucket.share > 0 ? [index] : []))
  })
  return { from: Math.min(...used), to: Math.max(...used) + 1 }
})
const labels = computed(() => {
  const buckets = finished.value[0]?.run.stats?.buckets ?? []
  return buckets.slice(range.value.from, range.value.to).map((bucket) => bucket.label)
})
const series = computed<Series[]>(() => {
  return finished.value.map(({ run, number, color }) => {
    const buckets = run.stats!.buckets.slice(range.value.from, range.value.to)
    return { name: `Run ${number}`, color, values: buckets.map((bucket) => bucket.share * 100) }
  })
})
</script>

<template>
  <section v-if="finished.length" class="card space-y-4">
    <h2 class="font-semibold">{{ finished.length > 1 ? 'Comparison' : 'Result' }}</h2>
    <div class="overflow-x-auto">
      <table class="w-full text-left text-sm tabular-nums">
        <thead>
          <tr class="border-b border-neutral-300 dark:border-neutral-700">
            <th></th>
            <th v-for="item in finished" :key="item.run.id" class="py-2 pr-4">
              <span
                class="mr-2 inline-block size-2.5 rounded-full"
                :style="{ background: item.color }"
              ></span>
              Run {{ item.number }}
            </th>
            <th v-if="isPair" class="py-2 font-normal text-neutral-500">Change</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="name in settingNames" :key="name" class="text-neutral-500">
            <th class="py-1 pr-4 font-normal">{{ name }}</th>
            <td
              v-for="(item, index) in finished"
              :key="item.run.id"
              class="pr-4"
              :class="{ 'font-semibold text-neutral-900 dark:text-neutral-100': differs(name) }"
            >
              {{ settings[index]?.[name] }}
            </td>
            <td v-if="isPair"></td>
          </tr>
          <tr
            v-for="measure in MEASURES"
            :key="measure.label"
            class="border-t border-neutral-200 align-top dark:border-neutral-800"
          >
            <th class="py-2 pr-4 font-medium">
              {{ measure.label }}
              <span class="block text-xs font-normal text-neutral-500">{{ measure.help }}</span>
            </th>
            <td v-for="(item, index) in finished" :key="item.run.id" class="py-2 pr-4">
              <span class="text-base">{{ measure.text(measure.value(item.run.stats!)) }}</span>
              <span class="block text-xs text-neutral-500">{{ margin(measure, index) }}</span>
            </td>
            <td v-if="isPair" class="py-2 text-neutral-500">{{ difference(measure) }}</td>
          </tr>
        </tbody>
      </table>
    </div>
    <p class="text-xs text-neutral-500">± is the 95% error margin. More rounds make it smaller.</p>
    <div>
      <h3 class="font-medium">How rounds paid out</h3>
      <p class="text-sm text-neutral-500">Share of rounds, by payout compared to the base bet.</p>
      <BarChart :labels="labels" :series="series" />
    </div>
  </section>
</template>
