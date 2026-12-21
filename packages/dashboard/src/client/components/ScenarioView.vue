<script setup lang="ts">
import type { ScenarioResult } from '@fortuna/simulator'
import { computed } from 'vue'

const props = defineProps<{ scenario: ScenarioResult }>()

const pretty = (json: string) => JSON.stringify(JSON.parse(json), null, 2)
const multiple = computed(() => Number(props.scenario.paid) / Number(props.scenario.bet))
</script>

<template>
  <div class="space-y-2 text-sm">
    <p class="font-medium">Paid {{ multiple }}x the bet</p>
    <details open>
      <summary>Moves and events</summary>
      <pre class="max-h-64 overflow-auto font-mono text-xs">{{ pretty(scenario.movesJson) }}</pre>
    </details>
    <details>
      <summary>Final state, including secrets</summary>
      <pre class="max-h-64 overflow-auto font-mono text-xs">{{ pretty(scenario.stateJson) }}</pre>
    </details>
  </div>
</template>
