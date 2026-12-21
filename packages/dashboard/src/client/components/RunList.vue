<script setup lang="ts">
import type { Run } from '@fortuna/simulator'
import { computed } from 'vue'
import { describeRuns } from '../describe.ts'
import { count, percent } from '../format.ts'
import type { NumberedRun } from '../types.ts'

const props = defineProps<{ runs: NumberedRun[]; selected: Run[] }>()
defineEmits<{ toggle: [id: string]; cancel: [id: string] }>()

const settings = computed(() => describeRuns(props.runs.map((item) => item.run)))
const isSelected = (run: Run) => props.selected.some((item) => item.id === run.id)
</script>

<template>
  <section v-if="runs.length" class="card space-y-2">
    <div>
      <h2 class="font-semibold">Runs</h2>
      <p class="text-sm text-neutral-500">Tick runs to compare them below.</p>
    </div>
    <ul class="divide-y divide-neutral-200 dark:divide-neutral-800">
      <li v-for="({ run, number, color }, index) in runs" :key="run.id">
        <label class="flex cursor-pointer items-center gap-3 py-2 text-sm">
          <input type="checkbox" :checked="isSelected(run)" @change="$emit('toggle', run.id)" />
          <span class="flex w-16 shrink-0 items-center gap-2 font-medium">
            <span
              class="size-2.5 rounded-full"
              :style="{ background: isSelected(run) ? color : 'transparent' }"
            ></span>
            Run {{ number }}
          </span>
          <span class="flex flex-1 flex-wrap gap-1">
            <span
              v-for="(value, name) in settings[index]"
              :key="name"
              class="rounded bg-neutral-100 px-1.5 py-0.5 dark:bg-neutral-800"
            >
              <span class="text-neutral-500">{{ name }}</span> {{ value }}
            </span>
          </span>
          <span v-if="run.status === 'running'" class="flex items-center gap-2">
            <progress
              :value="run.totalRounds ? run.completedRounds : undefined"
              :max="run.totalRounds || 1"
            />
            <button type="button" class="button-quiet" @click.prevent="$emit('cancel', run.id)">
              Cancel
            </button>
          </span>
          <span v-else-if="run.status === 'failed'" class="text-red-600">{{ run.error }}</span>
          <span v-else class="text-right tabular-nums">
            <span v-if="run.stats" class="font-medium">RTP {{ percent(run.stats.rtp, 2) }}</span>
            <span class="block text-neutral-500">
              {{ count(run.completedRounds) }} rounds
              <template v-if="run.status === 'cancelled'">, cancelled</template>
            </span>
          </span>
        </label>
      </li>
    </ul>
  </section>
</template>
