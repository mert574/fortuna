<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { computed } from 'vue'

const SYMBOLS: Record<string, string> = {
  A: 'bg-rose-600 text-white',
  B: 'bg-orange-500 text-white',
  C: 'bg-amber-400 text-neutral-900',
  D: 'bg-lime-500 text-neutral-900',
  E: 'bg-teal-600 text-white',
  F: 'bg-sky-600 text-white',
  G: 'bg-indigo-600 text-white',
  H: 'bg-violet-600 text-white',
  I: 'bg-slate-500 text-white',
  S: 'bg-neutral-900 text-amber-300 ring-2 ring-amber-300',
}
const ORB = 'bg-fuchsia-600 text-yellow-200 text-sm ring-2 ring-yellow-300'

function look(text: string): string {
  if (text === '') {
    return 'bg-neutral-800 ring-1 ring-neutral-600 ring-inset'
  }
  if (/^x\d+$/.test(text)) {
    return ORB
  }
  return SYMBOLS[text] ?? 'bg-neutral-700 text-white'
}

const props = defineProps<{ block: Extract<Block, { kind: 'grid' }> }>()

const rowCount = computed(() => props.block.cells.length / props.block.columns)
const reels = computed(() => {
  return Array.from({ length: props.block.columns }, (_, reel) => {
    return Array.from({ length: rowCount.value }, (_, row) => {
      return props.block.cells[row * props.block.columns + reel]!
    })
  })
})
const hasWin = computed(() => props.block.cells.some((cell) => cell.tone === 'good'))
</script>

<template>
  <div class="flex w-fit gap-1.5 rounded-xl bg-neutral-900 p-2 shadow-inner">
    <div v-for="(reel, index) in reels" :key="index" class="flex flex-col gap-1.5">
      <span
        v-for="(cell, row) in reel"
        :key="row"
        class="flex size-12 items-center justify-center rounded-lg text-lg font-bold transition"
        :class="[
          look(cell.text),
          cell.isNew ? 'ring-2 ring-sky-300' : '',
          cell.tone === 'good' ? 'scale-105 shadow-lg ring-4 ring-emerald-400' : '',
          hasWin && cell.tone !== 'good' ? 'opacity-40' : '',
        ]"
      >
        {{ cell.text }}
      </span>
    </div>
  </div>
</template>
