<script setup lang="ts">
import { percent, points } from '../../format.ts'

defineProps<{
  changed: number
  isNew: boolean
  rtp: number
  rtpChange: number | undefined
  canUndo: boolean
  isBusy: boolean
  isStale: boolean
}>()
const note = defineModel<string>('note', { required: true })
defineEmits<{ undo: []; discard: []; publish: [] }>()
</script>

<template>
  <div
    class="sticky bottom-3 z-10 flex flex-wrap items-center gap-3 rounded-xl border border-indigo-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur dark:border-indigo-900 dark:bg-neutral-900/95"
  >
    <div class="min-w-48 text-sm">
      <div class="font-medium">
        {{
          isNew ? 'Not published yet' : `${changed} ${changed === 1 ? 'group' : 'groups'} changed`
        }}
      </div>
      <div class="text-xs text-neutral-500">
        RTP {{ percent(rtp, 3) }}
        <template v-if="rtpChange !== undefined"> · {{ points(rtpChange, 3) }} vs live</template>
      </div>
    </div>
    <input
      v-model="note"
      class="field min-w-48 flex-1"
      placeholder="What changed and why (kept with the version)"
      aria-label="Note for this version"
    />
    <button
      type="button"
      class="button-quiet"
      :disabled="!canUndo || isBusy"
      @click="$emit('undo')"
    >
      Undo
    </button>
    <button
      v-if="!isNew"
      type="button"
      class="button-quiet"
      :disabled="isBusy"
      @click="$emit('discard')"
    >
      Discard changes
    </button>
    <button
      type="button"
      class="button"
      :disabled="isBusy || isStale"
      :title="isStale ? 'The game math changed. Build the table again' : ''"
      @click="$emit('publish')"
    >
      Publish new version
    </button>
  </div>
</template>
