<script setup lang="ts">
import type { Run } from '@fortuna/simulator'
import { count, inputText, withMargin } from '../format.ts'

defineProps<{ runs: Run[]; selected: Run[] }>()
defineEmits<{ toggle: [id: string]; cancel: [id: string] }>()
</script>

<template>
  <div v-if="runs.length" class="card overflow-x-auto">
    <table class="w-full text-left text-sm">
      <thead class="text-neutral-500">
        <tr>
          <th class="pr-2">Compare</th>
          <th>Settings</th>
          <th>Math</th>
          <th>Rounds</th>
          <th>RTP</th>
          <th>Status</th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="run in runs"
          :key="run.id"
          class="border-t border-neutral-200 dark:border-neutral-800"
        >
          <td class="py-1">
            <input
              type="checkbox"
              :checked="selected.some((item) => item.id === run.id)"
              :aria-label="`Compare run ${run.id}`"
              @change="$emit('toggle', run.id)"
            />
          </td>
          <td>{{ run.request.mode }} {{ inputText(run) }}</td>
          <td class="font-mono">{{ run.mathHash?.slice(0, 8) }}</td>
          <td>{{ count(run.completedRounds) }}</td>
          <td>{{ run.stats ? withMargin(run.stats.rtp, run.stats.rtpMargin) : '' }}</td>
          <td>
            <div v-if="run.status === 'running'" class="flex items-center gap-2">
              <progress
                :value="run.totalRounds ? run.completedRounds : undefined"
                :max="run.totalRounds || 1"
              />
              <button type="button" class="button-quiet" @click="$emit('cancel', run.id)">
                Cancel
              </button>
            </div>
            <span v-else :class="{ 'text-red-600': run.status === 'failed' }">
              {{ run.error ?? run.status }}
            </span>
          </td>
        </tr>
      </tbody>
    </table>
  </div>
</template>
