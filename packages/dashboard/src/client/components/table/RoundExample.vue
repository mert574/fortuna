<script setup lang="ts">
import type { ScenarioResult } from '@fortuna/simulator'
import { onBeforeUnmount, onMounted } from 'vue'
import ScenarioView from '../ScenarioView.vue'

defineProps<{
  title: string
  gameId: string
  scenario: ScenarioResult | undefined
  error: string
  story: number
  stories: number
}>()
const emit = defineEmits<{ close: []; story: [number] }>()

function onKey(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    emit('close')
  }
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))
</script>

<template>
  <div
    class="fixed inset-0 z-20 flex items-start justify-center overflow-y-auto bg-neutral-900/50 p-4"
    role="dialog"
    aria-modal="true"
    :aria-label="title"
    @click.self="emit('close')"
  >
    <div class="card mt-12 w-full max-w-xl space-y-3 shadow-xl">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h3 class="font-semibold">{{ title }}</h3>
          <p class="text-xs text-neutral-500">
            Variant {{ story + 1 }} of {{ stories }}. Every variant of a result pays the same.
          </p>
        </div>
        <div class="flex gap-1">
          <button
            v-if="stories > 1"
            type="button"
            class="button-quiet"
            @click="emit('story', (story + 1) % stories)"
          >
            Another story
          </button>
          <button type="button" class="button-quiet" @click="emit('close')">Close</button>
        </div>
      </div>
      <p v-if="error" class="text-sm text-red-600">{{ error }}</p>
      <ScenarioView v-if="scenario" :scenario="scenario" :game-id="gameId" />
      <p v-else-if="!error" class="text-sm text-neutral-500">Playing…</p>
    </div>
  </div>
</template>
