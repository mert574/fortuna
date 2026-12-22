<script setup lang="ts">
import type { Block } from '@fortuna/simulator'
import { gsap } from 'gsap'
import { onBeforeUnmount, useTemplateRef, watch } from 'vue'
import { prefersCalm } from './motion.ts'

const DEAL_GAP = 0.75
const DEALER_LAG = 0.38

const props = defineProps<{ block: Extract<Block, { kind: 'cards' }> }>()

const row = useTemplateRef<HTMLElement>('row')
let timeline: gsap.core.Timeline | undefined

const rank = (text: string) => text.slice(0, -1)
const suit = (text: string) => text.slice(-1)

function deal(): void {
  timeline?.kill()
  const cards = row.value?.querySelectorAll('[data-card]')
  if (!cards || prefersCalm()) {
    return
  }
  const lag = props.block.label.startsWith('Dealer') ? DEALER_LAG : 0
  timeline = gsap.timeline()
  cards.forEach((card, at) => {
    const start = lag + at * DEAL_GAP
    timeline
      ?.fromTo(
        card,
        { x: 320, y: -120, rotation: 24, opacity: 0, rotationY: 180, scale: 0.85 },
        {
          x: 0,
          y: 0,
          rotation: 0,
          opacity: 1,
          rotationY: 0,
          scale: 1,
          duration: 0.6,
          ease: 'power3.out',
        },
        start,
      )
      .fromTo(
        card,
        { z: 0 },
        { z: 40, duration: 0.3, yoyo: true, repeat: 1, ease: 'sine.inOut' },
        start,
      )
  })
}

watch(() => props.block, deal, { immediate: true, flush: 'post' })
onBeforeUnmount(() => timeline?.kill())
</script>

<template>
  <div ref="row" class="flex gap-2 py-1 [perspective:900px]">
    <span
      v-for="(card, index) in block.cards"
      :key="index"
      data-card
      class="relative h-24 w-16 [transform-style:preserve-3d]"
    >
      <span
        class="absolute inset-0 flex flex-col justify-between rounded-lg border border-neutral-300 bg-white p-1.5 font-semibold shadow-md [backface-visibility:hidden]"
        :class="card.tone === 'bad' ? 'text-red-600' : 'text-neutral-900'"
      >
        <span class="text-base leading-none">{{ rank(card.text) }}<br />{{ suit(card.text) }}</span>
        <span class="absolute inset-0 flex items-center justify-center text-3xl">
          {{ suit(card.text) }}
        </span>
      </span>
      <span
        class="absolute inset-0 rounded-lg border-2 border-white bg-blue-800 bg-[repeating-linear-gradient(45deg,transparent_0_5px,rgba(255,255,255,0.12)_5px_10px)] shadow-md [backface-visibility:hidden] [transform:rotateY(180deg)]"
      ></span>
    </span>
  </div>
</template>
