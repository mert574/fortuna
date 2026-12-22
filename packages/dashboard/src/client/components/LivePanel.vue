<script setup lang="ts">
import type { Run } from '@fortuna/simulator'
import { computed } from 'vue'
import { useLive, useLiveActions } from '../api.ts'
import { count, percent } from '../format.ts'

const props = defineProps<{ gameId: string; runs: Run[] }>()

const { data: live } = useLive()
const { pause, resume } = useLiveActions()

const modes = computed(() =>
  live.value?.stats?.modes.filter((mode) => mode.game_id === props.gameId),
)
const pauseEntry = computed(() =>
  live.value?.controls?.paused.find(
    (entry) => entry.scope === 'GAME' && entry.target === props.gameId,
  ),
)

function simulatedRtp(mode: string): number | undefined {
  const latest = props.runs.find((run) => run.request.mode === mode && run.stats)
  return latest?.stats?.rtp
}

function tagShare(rounds: number, total: number): string {
  return percent(total > 0 ? rounds / total : 0, 2)
}

function togglePause(): void {
  if (pauseEntry.value) {
    void resume(props.gameId, 'Resumed from the dashboard')
    return
  }
  void pause(props.gameId, 'Paused from the dashboard')
}
</script>

<template>
  <section v-if="live?.connected" class="card space-y-3">
    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="font-semibold">Live</h2>
        <p class="text-sm text-neutral-500">
          Rounds played on the server since it started, next to your latest simulation.
        </p>
      </div>
      <div class="flex items-center gap-3 text-sm">
        <span v-if="pauseEntry" class="text-amber-600">
          Paused by {{ pauseEntry.actor }}: {{ pauseEntry.reason }}
        </span>
        <button type="button" class="button-quiet" @click="togglePause">
          {{ pauseEntry ? 'Resume game' : 'Pause game' }}
        </button>
      </div>
    </div>
    <p v-if="!modes?.length" class="text-sm text-neutral-500">No rounds have finished yet.</p>
    <table v-else class="w-full text-sm tabular-nums">
      <thead class="text-left text-neutral-500">
        <tr>
          <th class="py-1 font-normal">Mode</th>
          <th class="font-normal">Rounds</th>
          <th class="font-normal">Live RTP</th>
          <th class="font-normal">Recent RTP</th>
          <th class="font-normal">Simulated</th>
          <th class="font-normal">Expected</th>
          <th class="font-normal">Win rate</th>
        </tr>
      </thead>
      <tbody>
        <template v-for="mode in modes" :key="`${mode.mode}-${mode.currency}`">
          <tr class="border-t border-neutral-200 dark:border-neutral-800">
            <td class="py-1.5 font-medium">
              {{ mode.mode }} <span class="text-neutral-500">{{ mode.currency }}</span>
            </td>
            <td>{{ count(mode.rounds) }}</td>
            <td>{{ percent(mode.rtp, 2) }}</td>
            <td>{{ mode.window_rounds ? percent(mode.window_rtp, 2) : '-' }}</td>
            <td>
              {{
                simulatedRtp(mode.mode) === undefined ? '-' : percent(simulatedRtp(mode.mode)!, 2)
              }}
            </td>
            <td>{{ mode.expected_rtp ? percent(mode.expected_rtp, 2) : '-' }}</td>
            <td>{{ percent(mode.hit_rate, 2) }}</td>
          </tr>
          <tr v-if="mode.tags.length">
            <td colspan="7" class="pb-1.5 text-neutral-500">
              <span v-for="tag in mode.tags" :key="tag.name" class="mr-3">
                {{ tag.name }} {{ tagShare(tag.rounds, mode.rounds) }}
              </span>
            </td>
          </tr>
        </template>
      </tbody>
    </table>
  </section>
</template>
