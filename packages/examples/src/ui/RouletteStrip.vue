<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { gsap } from 'gsap'
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { prefersCalm } from './motion.ts'

const FILLS = { bad: '#dc2626', dark: '#171717', good: '#059669' } as const
const RADIUS = 1100
const POCKET = { width: 44, height: 56, gap: 2 }
const WIDTH = 520
const CENTER_X = WIDTH / 2
const TOP = 16
const CENTER_Y = RADIUS + TOP + POCKET.height / 2
const SPIN_SECONDS = 3.8
const LAPS = 3

const props = defineProps<{ block: Extract<Block, { kind: 'strip' }> }>()

const pointer = useTemplateRef<SVGElement>('pointer')
const offset = ref(0)
const isSettled = ref(true)
let timeline: gsap.core.Timeline | undefined

const step = (POCKET.width + POCKET.gap) / RADIUS
const count = computed(() => props.block.cells.length)
const pockets = computed(() => {
  const size = count.value
  return props.block.cells.map((cell, index) => {
    const raw = index - props.block.marked - (props.block.stopAt - 0.5) + offset.value
    const turns = raw - size * Math.round(raw / size)
    return {
      text: cell.text,
      fill: FILLS[cell.tone as keyof typeof FILLS] ?? '#525252',
      angle: (turns * step * 180) / Math.PI,
      isResult: index === props.block.marked && isSettled.value,
    }
  })
})

function spin(): void {
  timeline?.kill()
  if (prefersCalm()) {
    offset.value = 0
    isSettled.value = true
    return
  }
  isSettled.value = false
  const start = count.value * LAPS + gsap.utils.random(0.2, 0.8)
  const state = { value: start }
  let ticks = Math.floor(start)
  offset.value = start
  timeline = gsap.timeline({ onComplete: () => (isSettled.value = true) }).to(state, {
    value: 0,
    duration: SPIN_SECONDS,
    ease: 'power4.out',
    onUpdate() {
      offset.value = state.value
      const passed = Math.floor(state.value)
      if (passed !== ticks) {
        ticks = passed
        gsap.fromTo(
          pointer.value,
          { rotation: -16, transformOrigin: '50% 0%' },
          { rotation: 0, duration: 0.12, ease: 'power2.out', overwrite: true },
        )
      }
    },
  })
}

watch(() => props.block, spin, { immediate: true, flush: 'post' })
onBeforeUnmount(() => timeline?.kill())
</script>

<template>
  <div class="relative w-fit max-w-full overflow-hidden rounded-xl bg-amber-900">
    <svg
      :viewBox="`0 0 ${WIDTH} 120`"
      class="block w-[40rem] max-w-full"
      role="img"
      aria-label="Roulette"
    >
      <g
        v-for="(pocket, index) in pockets"
        :key="index"
        :transform="`rotate(${pocket.angle} ${CENTER_X} ${CENTER_Y})`"
        :opacity="pocket.isResult ? 1 : 0.8"
      >
        <rect
          :x="CENTER_X - POCKET.width / 2"
          :y="TOP"
          :width="POCKET.width"
          :height="POCKET.height"
          rx="6"
          :fill="pocket.fill"
          :stroke="pocket.isResult ? '#fcd34d' : 'none'"
          stroke-width="3"
        />
        <text
          :x="CENTER_X"
          :y="TOP + POCKET.height / 2 + 6"
          text-anchor="middle"
          font-size="18"
          font-weight="700"
          fill="white"
        >
          {{ pocket.text }}
        </text>
      </g>
      <path
        ref="pointer"
        :d="`M ${CENTER_X - 9} 0 L ${CENTER_X + 9} 0 L ${CENTER_X} 13 Z`"
        fill="#fcd34d"
      />
    </svg>
    <div
      class="pointer-events-none absolute inset-0 rounded-xl shadow-[inset_0_8px_14px_rgba(0,0,0,0.55),inset_14px_0_16px_-8px_rgba(0,0,0,0.7),inset_-14px_0_16px_-8px_rgba(0,0,0,0.7)]"
    ></div>
  </div>
</template>
