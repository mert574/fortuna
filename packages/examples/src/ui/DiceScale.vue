<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { gsap } from 'gsap'
import { computed, onBeforeUnmount, ref, useTemplateRef, watch } from 'vue'
import { prefersCalm } from './motion.ts'

const ZONES = { good: 'bg-emerald-500', bad: 'bg-red-500' } as const
const TICKS = [0, 25, 50, 75, 100]
const ROLL_SECONDS = 1.3
const FLICKER_SECONDS = 0.07

const props = defineProps<{ block: Extract<Block, { kind: 'scale' }> }>()

const bubble = useTemplateRef<HTMLElement>('bubble')
const shown = ref(props.block.value)
const place = ref(0)
const isSettled = ref(true)
let timeline: gsap.core.Timeline | undefined

const percentOf = (value: number) => ((value + 0.5) / props.block.size) * 100
const at = computed(() => `${place.value}%`)
const isWin = computed(() => {
  const { value, zones } = props.block
  return zones.find(({ from, to }) => value >= from && value < to)?.tone === 'good'
})

function roll(): void {
  timeline?.kill()
  const { value, size } = props.block
  const target = percentOf(value)
  if (prefersCalm()) {
    shown.value = value
    place.value = target
    isSettled.value = true
    return
  }
  isSettled.value = false
  const spin = { progress: 0 }
  const travel = { at: gsap.utils.random(8, 92) }
  let flicker = -1
  place.value = travel.at
  timeline = gsap
    .timeline({ onComplete: () => (isSettled.value = true) })
    .to(
      spin,
      {
        progress: 1,
        duration: ROLL_SECONDS,
        ease: 'none',
        onUpdate() {
          const step = Math.floor((spin.progress * ROLL_SECONDS) / FLICKER_SECONDS)
          if (step !== flicker) {
            flicker = step
            shown.value = spin.progress < 0.95 ? gsap.utils.random(0, size - 1, 1) : value
          }
        },
      },
      0,
    )
    .to(
      travel,
      {
        at: target,
        duration: ROLL_SECONDS + 0.35,
        ease: 'back.out(1.4)',
        onUpdate: () => (place.value = travel.at),
      },
      0,
    )
    .fromTo(
      bubble.value,
      { scale: 1 },
      { scale: 1.3, duration: 0.14, yoyo: true, repeat: 1, ease: 'power2.out' },
      ROLL_SECONDS - 0.05,
    )
}

watch(() => props.block, roll, { immediate: true, flush: 'post' })
onBeforeUnmount(() => timeline?.kill())
</script>

<template>
  <div class="space-y-2 py-2">
    <div class="relative h-14">
      <span
        ref="bubble"
        class="absolute top-0 min-w-14 -translate-x-1/2 rounded-lg px-3 py-1 text-center text-xl font-bold text-white tabular-nums shadow transition-colors duration-200"
        :class="isSettled ? (isWin ? 'bg-emerald-600' : 'bg-red-600') : 'bg-neutral-800'"
        :style="{ left: at }"
      >
        {{ shown }}
      </span>
      <span
        class="absolute top-9 size-3 -translate-x-1/2 rotate-45 bg-neutral-900 dark:bg-white"
        :style="{ left: at }"
      ></span>
    </div>
    <div
      class="relative flex h-6 overflow-hidden rounded-full shadow-[inset_0_2px_5px_rgba(0,0,0,0.35)]"
    >
      <span
        v-for="(zone, index) in block.zones"
        :key="index"
        class="h-full"
        :class="ZONES[zone.tone as keyof typeof ZONES] ?? 'bg-neutral-300'"
        :style="{ width: `${((zone.to - zone.from) / block.size) * 100}%` }"
      ></span>
    </div>
    <div class="relative h-4 text-xs text-neutral-500 tabular-nums">
      <span
        v-for="tick in TICKS"
        :key="tick"
        class="absolute -translate-x-1/2"
        :style="{ left: `${(tick / block.size) * 100}%` }"
      >
        {{ tick }}
      </span>
    </div>
  </div>
</template>
