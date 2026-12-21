<script setup lang="ts">
import { computed } from 'vue'
import { useGames, useRunActions, useRuns } from '../api.ts'
import CompareRuns from '../components/CompareRuns.vue'
import RunForm from '../components/RunForm.vue'
import RunList from '../components/RunList.vue'
import { useSelection } from '../selection.ts'

const props = defineProps<{ id: string }>()

const { data: games, error } = useGames()
const { data: runs } = useRuns()
const { cancel } = useRunActions()

const game = computed(() => games.value?.find((candidate) => candidate.id === props.id))
const gameRuns = computed(() => runs.value?.filter((run) => run.request.gameId === props.id) ?? [])
const { selected, toggle } = useSelection(gameRuns)
</script>

<template>
  <p v-if="error" class="text-red-600">{{ error.message }}</p>
  <template v-if="game">
    <h1 class="text-xl font-semibold">{{ game.id }}</h1>
    <RunForm :key="game.id" :game="game" />
    <RunList :runs="gameRuns" :selected="selected" @toggle="toggle" @cancel="cancel" />
    <CompareRuns v-if="selected.length" :runs="selected" />
  </template>
</template>
