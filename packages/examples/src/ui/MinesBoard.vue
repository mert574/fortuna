<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { gsap } from 'gsap'
import { onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { prefersCalm } from './motion.ts'

const LOOKS = {
  good: 'bg-emerald-500/20 ring-2 ring-emerald-500',
  bad: 'bg-red-500/30 ring-2 ring-red-500',
  muted: 'bg-neutral-200 dark:bg-neutral-800',
  plain: 'bg-neutral-300 dark:bg-neutral-700',
  dark: 'bg-neutral-900',
} as const
const COVER = 'bg-neutral-300 shadow-[inset_0_-4px_0_rgba(0,0,0,0.15)] dark:bg-neutral-700'
const GEM_GAP = 0.16
const MINE_GAP = 0.07

const props = defineProps<{ block: Extract<Block, { kind: 'grid' }> }>()

const board = useTemplateRef<HTMLElement>('board')
let timeline: gsap.core.Timeline | undefined

function cellsWith(tone: string): number[] {
  return props.block.cells.flatMap((cell, index) => (cell.tone === tone ? [index] : []))
}

function reveal(tl: gsap.core.Timeline, index: number, at: number): void {
  const cover = board.value?.querySelector(`[data-cover="${index}"]`)
  const content = board.value?.querySelector(`[data-content="${index}"]`)
  tl.to(cover as Element, { rotationX: 90, duration: 0.22, ease: 'power2.in' }, at)
  tl.fromTo(
    content as Element,
    { rotationX: -90, scale: 0.7 },
    { rotationX: 0, scale: 1, duration: 0.4, ease: 'back.out(2.2)' },
    at + 0.2,
  )
}

function run(): void {
  timeline?.kill()
  const root = board.value
  if (!root) {
    return
  }
  gsap.set(root.querySelectorAll('[data-cover]'), { rotationX: 0, opacity: 1 })
  gsap.set(root.querySelectorAll('[data-content]'), { rotationX: 0, scale: 1 })
  gsap.set(root, { x: 0 })
  if (prefersCalm()) {
    for (const index of [...cellsWith('good'), ...cellsWith('bad'), ...cellsWith('muted')]) {
      gsap.set(root.querySelector(`[data-cover="${index}"]`), { opacity: 0 })
    }
    return
  }
  gsap.set(root.querySelectorAll('[data-content]'), { rotationX: -90 })
  const tl = gsap.timeline()
  timeline = tl
  const gems = cellsWith('good')
  gems.forEach((index, at) => reveal(tl, index, 0.2 + at * GEM_GAP))
  let clock = 0.2 + gems.length * GEM_GAP + 0.25
  const hits = cellsWith('bad')
  for (const index of hits) {
    reveal(tl, index, clock)
    tl.to(root, { x: 7, duration: 0.045, repeat: 9, yoyo: true, ease: 'sine.inOut' }, clock + 0.25)
    tl.to(root, { x: 0, duration: 0.05 }, clock + 0.75)
    clock += 0.9
  }
  cellsWith('muted').forEach((index, at) => reveal(tl, index, clock + at * MINE_GAP))
}

watch(() => props.block, run, { immediate: true, flush: 'post' })
onBeforeUnmount(() => timeline?.kill())
</script>

<template>
  <div
    ref="board"
    class="grid w-fit gap-1.5 rounded-xl bg-neutral-100 p-2 [perspective:700px] dark:bg-neutral-900"
    :style="{ gridTemplateColumns: `repeat(${block.columns}, 3.25rem)` }"
  >
    <span v-for="(cell, index) in block.cells" :key="index" class="relative size-13">
      <span
        :data-content="index"
        class="absolute inset-0 flex items-center justify-center rounded-lg text-2xl"
        :class="LOOKS[cell.tone ?? 'plain']"
      >
        {{ cell.text }}
      </span>
      <span
        :data-cover="index"
        class="absolute inset-0 rounded-lg [backface-visibility:hidden]"
        :class="COVER"
      ></span>
    </span>
  </div>
</template>
