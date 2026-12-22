<script setup lang="ts">
import type { ScenarioResult } from '@fortuna/simulator'
import { computed, provide } from 'vue'
import { GAME_ID } from '../games/index.ts'
import VisualBlock from './VisualBlock.vue'

const props = defineProps<{ scenario: ScenarioResult; gameId: string }>()
provide(GAME_ID, props.gameId)

const pretty = (json: string) => JSON.stringify(JSON.parse(json), null, 2)
// Counted in bets, so that "160x" can't be read as the player's money growing 160 times.
function bets(amount: number): string {
  const count = Number((amount / Number(props.scenario.bet)).toFixed(2))
  return count === 1 ? '1 bet' : `${count} bets`
}

const outcome = computed(() => {
  const staked = Number(props.scenario.staked)
  const paid = Number(props.scenario.paid)
  if (paid === 0) {
    return `Player paid ${bets(staked)} and got back nothing`
  }
  const summary = `Player paid ${bets(staked)} and got back ${bets(paid)}`
  if (paid > staked) {
    return `${summary}, ${Number((paid / staked).toFixed(2))} times what they paid`
  }
  if (paid < staked) {
    return `${summary}, ${Math.round((paid / staked) * 100)}% of what they paid`
  }
  return `${summary}, breaking even`
})
</script>

<template>
  <div class="space-y-2 text-sm">
    <p class="font-medium">{{ outcome }}</p>
    <VisualBlock v-for="(block, index) in scenario.blocks" :key="index" :block="block" />
    <details>
      <summary>Moves and events</summary>
      <pre class="max-h-64 overflow-auto font-mono text-xs">{{ pretty(scenario.movesJson) }}</pre>
    </details>
    <details>
      <summary>Final state, including secrets</summary>
      <pre class="max-h-64 overflow-auto font-mono text-xs">{{ pretty(scenario.stateJson) }}</pre>
    </details>
  </div>
</template>
