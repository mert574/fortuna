<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { computed, inject } from 'vue'
import { gameUi } from 'game-ui'
import { GAME_ID } from '../games/index.ts'
import { FILLS, INKS } from '../tones.ts'
import StepsBlock from './StepsBlock.vue'

// Matches the w-10 of a strip cell.
const CELL_REM = 2.5

const props = defineProps<{ block: Block }>()
const gameId = inject(GAME_ID, '')
const custom = computed(() => gameUi[gameId]?.blocks?.[props.block.kind])
</script>

<template>
  <figure class="space-y-1">
    <figcaption v-if="'label' in block && block.label" class="font-medium">
      {{ block.label }}
    </figcaption>
    <component :is="custom" v-if="custom" :block="block" />
    <div v-else-if="block.kind === 'cards'" class="flex flex-wrap gap-1">
      <span
        v-for="(card, index) in block.cards"
        :key="index"
        class="flex h-16 w-11 items-center justify-center rounded-md border border-neutral-300 bg-white text-base font-semibold"
        :class="INKS[card.tone ?? 'plain']"
      >
        {{ card.text }}
      </span>
    </div>
    <div
      v-else-if="block.kind === 'grid'"
      class="grid w-fit gap-1"
      :style="{ gridTemplateColumns: `repeat(${block.columns}, 2.5rem)` }"
    >
      <span
        v-for="(cell, index) in block.cells"
        :key="index"
        class="flex h-10 items-center justify-center rounded-md text-lg"
        :class="FILLS[cell.tone ?? 'plain']"
      >
        {{ cell.text }}
      </span>
    </div>
    <div v-else-if="block.kind === 'strip'" class="overflow-x-auto">
      <div class="relative flex w-max py-2">
        <span
          v-for="(cell, index) in block.cells"
          :key="index"
          class="flex h-10 w-10 shrink-0 items-center justify-center"
          :class="[
            FILLS[cell.tone ?? 'plain'],
            index === block.marked ? 'font-bold' : 'opacity-50',
          ]"
        >
          {{ cell.text }}
        </span>
        <span
          class="absolute inset-y-0 w-0.5 -translate-x-1/2 bg-amber-400"
          :style="{ left: `${(block.marked + block.stopAt) * CELL_REM}rem` }"
        ></span>
      </div>
    </div>
    <dl v-else-if="block.kind === 'stats'" class="flex flex-wrap gap-x-6 gap-y-1">
      <div v-for="item in block.items" :key="item.label">
        <dt class="text-xs text-neutral-500">{{ item.label }}</dt>
        <dd class="text-base font-semibold tabular-nums">{{ item.value }}</dd>
      </div>
    </dl>
    <StepsBlock v-else-if="block.kind === 'steps'" :frames="block.frames" />
    <div v-else class="py-2">
      <div class="relative h-4">
        <span
          v-for="(zone, index) in block.zones"
          :key="index"
          class="absolute inset-y-0"
          :class="FILLS[zone.tone]"
          :style="{
            left: `${(zone.from / block.size) * 100}%`,
            width: `${((zone.to - zone.from) / block.size) * 100}%`,
          }"
        ></span>
        <span
          class="absolute -inset-y-1 w-1 -translate-x-1/2 rounded bg-neutral-900 dark:bg-white"
          :style="{ left: `${((block.value + 0.5) / block.size) * 100}%` }"
        ></span>
      </div>
    </div>
  </figure>
</template>
