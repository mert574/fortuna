<script setup lang="ts">
import { computed } from 'vue'
import { useGames, useRunActions, useRuns } from '../api.ts'
import CompareRuns from '../components/CompareRuns.vue'
import LivePanel from '../components/LivePanel.vue'
import RunForm from '../components/RunForm.vue'
import RunList from '../components/RunList.vue'
import TableEditor from '../components/TableEditor.vue'
import { RUN_COLORS } from '../palette.ts'
import { useSelection } from '../selection.ts'
import type { NumberedRun } from '../types.ts'

const props = defineProps<{ id: string }>()

const { data: games, error } = useGames()
const { data: runs } = useRuns()
const { cancel } = useRunActions()

const game = computed(() => games.value?.find((candidate) => candidate.id === props.id))
const gameRuns = computed(() => runs.value?.filter((run) => run.request.gameId === props.id) ?? [])
const { selected, toggle } = useSelection(gameRuns)

// Runs arrive newest first. Colors follow the run so they stay put when ticking others.
const numbered = computed<NumberedRun[]>(() => {
  return gameRuns.value.map((run, index) => {
    const number = gameRuns.value.length - index
    return { run, number, color: RUN_COLORS[(number - 1) % RUN_COLORS.length]! }
  })
})
const compared = computed(() => {
  return numbered.value.filter((item) => selected.value.some((run) => run.id === item.run.id))
})
</script>

<template>
  <p v-if="error" class="text-red-600">{{ error.message }}</p>
  <template v-if="game">
    <h1 class="text-xl font-semibold">{{ game.id }}</h1>
    <RunForm :key="game.id" :game="game" />
    <RunList :runs="numbered" :selected="selected" @toggle="toggle" @cancel="cancel" />
    <LivePanel :game-id="game.id" :runs="gameRuns" />
    <CompareRuns v-if="compared.length" :runs="compared" />
    <TableEditor v-if="!game.actions.length && !game.takesInput" :key="game.id" :game="game" />
  </template>
</template>
