<script setup lang="ts">
import type { Frame } from '@fortuna/simulator'
import { computed, onBeforeUnmount, ref, watch } from 'vue'
import VisualBlock from './VisualBlock.vue'

const STEP_MS = 800

const props = defineProps<{ frames: Frame[] }>()

const position = ref(0)
const isPlaying = ref(false)
let timer: ReturnType<typeof setInterval> | undefined

const last = computed(() => props.frames.length - 1)
const frame = computed(() => props.frames[position.value])

function pause() {
  isPlaying.value = false
  clearInterval(timer)
}

function play() {
  pause()
  if (position.value >= last.value) {
    position.value = 0
  }
  isPlaying.value = true
  timer = setInterval(() => {
    position.value++
    if (position.value >= last.value) {
      pause()
    }
  }, STEP_MS)
}

function step(by: number) {
  pause()
  position.value = Math.min(Math.max(position.value + by, 0), last.value)
}

// A new round starts playing on its own.
watch(
  () => props.frames,
  () => {
    pause()
    position.value = 0
    if (last.value > 0) {
      play()
    }
  },
  { immediate: true },
)
onBeforeUnmount(pause)
</script>

<template>
  <div v-if="frame" class="space-y-2">
    <div v-if="frames.length > 1" class="flex items-center gap-2">
      <button type="button" class="button-quiet" @click="step(-1)">Back</button>
      <button type="button" class="button-quiet w-16" @click="isPlaying ? pause() : play()">
        {{ isPlaying ? 'Pause' : 'Play' }}
      </button>
      <button type="button" class="button-quiet" @click="step(1)">Next</button>
      <button type="button" class="button-quiet" @click="step(last)">End</button>
      <span class="text-neutral-500 tabular-nums">{{ position + 1 }} / {{ frames.length }}</span>
    </div>
    <p>{{ frame.label }}</p>
    <VisualBlock v-for="(block, index) in frame.blocks" :key="index" :block="block" />
  </div>
</template>
