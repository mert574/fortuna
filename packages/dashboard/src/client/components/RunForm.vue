<script setup lang="ts">
import type { GameInfo, GameSettings, Method, ScenarioResult } from '@fortuna/simulator'
import { computed, ref } from 'vue'
import { playScenario, useRunActions } from '../api.ts'
import { humanize } from '../describe.ts'
import ScenarioView from './ScenarioView.vue'

const props = defineProps<{ game: GameInfo }>()
const { start } = useRunActions()

const mode = ref(Object.keys(props.game.modes)[0] ?? '')
const method = ref<Method>('simulate')
const rounds = ref(1_000_000)
const seed = ref('')
const strategy = ref(props.game.strategies[0])
const input = ref(JSON.stringify(props.game.exampleInput))
// Stays empty until edited, so changes in the code are picked up.
const editedMath = ref<string>()
const forcedDraws = ref('')
const scenario = ref<ScenarioResult>()
const error = ref('')

const math = computed({
  get: () => editedMath.value ?? JSON.stringify(JSON.parse(props.game.mathJson), null, 2),
  set: (value) => (editedMath.value = value),
})

const modes = computed(() => Object.entries(props.game.modes))

function settings(chosenMode = mode.value): GameSettings {
  const result: GameSettings = {
    gameId: props.game.id,
    mode: chosenMode,
    strategy: strategy.value,
    mathJson: editedMath.value,
  }
  if (props.game.takesInput) {
    result.input = JSON.parse(input.value)
  }
  return result
}

async function attempt(work: () => Promise<void>) {
  error.value = ''
  try {
    await work()
  } catch (failure) {
    error.value = (failure as Error).message
  }
}

function run() {
  return attempt(async () => {
    const request = { ...settings(), method: method.value, rounds: rounds.value }
    await start(seed.value ? { ...request, seed: seed.value } : request)
  })
}

function playOne(chosenMode: string) {
  return attempt(async () => {
    const draws = forcedDraws.value.split(',').filter((part) => part.trim() !== '')
    scenario.value = await playScenario({ ...settings(chosenMode), forcedDraws: draws.map(Number) })
  })
}
</script>

<template>
  <form class="card grid gap-4 sm:grid-cols-2" @submit.prevent="run">
    <div class="space-y-3">
      <label class="label">
        Mode
        <select v-model="mode" class="field">
          <option v-for="(_, name) in game.modes" :key="name">{{ name }}</option>
        </select>
      </label>
      <label v-if="game.takesInput" class="label">
        Input (JSON)
        <input v-model="input" class="field font-mono" />
      </label>
      <label v-if="game.strategies.length" class="label">
        Strategy
        <select v-model="strategy" class="field">
          <option v-for="name in game.strategies" :key="name">{{ name }}</option>
        </select>
      </label>
      <label class="label">
        Method
        <select v-model="method" class="field">
          <option value="simulate">Simulate</option>
          <option value="exact">Calculate exactly</option>
        </select>
      </label>
      <template v-if="method === 'simulate'">
        <label class="label">
          Rounds
          <input v-model.number="rounds" type="number" min="1" class="field" />
        </label>
        <label class="label">
          Seed (optional)
          <input v-model="seed" class="field" />
        </label>
      </template>
      <button type="submit" class="button">Run</button>
    </div>
    <div class="space-y-3">
      <label class="label">
        Math (changes here only affect the dashboard)
        <textarea v-model="math" rows="9" class="field font-mono"></textarea>
      </label>
      <button
        v-if="editedMath !== undefined"
        type="button"
        class="button-quiet"
        @click="editedMath = undefined"
      >
        Back to the math in code
      </button>
      <label class="label">
        Forced draws for a single round (optional)
        <input v-model="forcedDraws" class="field font-mono" placeholder="0, 12, 3" />
      </label>
      <div class="flex flex-wrap gap-2">
        <button
          v-for="[name, config] in modes"
          :key="name"
          type="button"
          class="button-quiet"
          @click="playOne(name)"
        >
          <template v-if="modes.length === 1">Play one round</template>
          <template v-else>Play {{ humanize(name) }} ({{ config.costMultiplier }}x)</template>
        </button>
      </div>
    </div>
    <p v-if="error" class="text-sm text-red-600 sm:col-span-2">{{ error }}</p>
    <ScenarioView v-if="scenario" :scenario="scenario" :game-id="game.id" class="sm:col-span-2" />
  </form>
</template>
