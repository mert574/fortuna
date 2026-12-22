<script setup lang="ts">
import { RouterLink } from 'vue-router'
import { useGames } from '../api.ts'
import { percent } from '../format.ts'

const { data: games, error } = useGames()
</script>

<template>
  <p v-if="error" class="text-red-600">{{ error.message }}</p>
  <div class="grid gap-3 sm:grid-cols-3">
    <RouterLink v-for="game in games" :key="game.id" :to="`/games/${game.id}`" class="card">
      <h2 class="font-semibold">{{ game.id }}</h2>
      <p class="text-sm text-neutral-500">
        version {{ game.version }} · math {{ game.mathHash.slice(0, 8) }}
      </p>
      <p v-for="(mode, name) in game.modes" :key="name" class="text-sm">
        {{ name }}
        <span v-if="mode.targetRtp" class="mr-1"
          >· target RTP {{ percent(mode.targetRtp, 1) }}</span
        >
        <span v-if="mode.maxWinMultiplier">· max {{ mode.maxWinMultiplier }}x</span>
      </p>
    </RouterLink>
  </div>
</template>
