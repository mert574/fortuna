<script setup lang="ts">
import type { Component } from '@fortuna/tables'
import { computed } from 'vue'
import { count, oneIn, percent, points, titled } from '../../format.ts'
import { RUN_COLORS } from '../../palette.ts'

const props = defineProps<{
  components: Component[]
  before: Component[] | undefined
  lockedGroups: ReadonlySet<string>
}>()
defineEmits<{ lock: [component: Component] }>()

const total = computed(() => props.components.reduce((sum, item) => sum + item.rtp, 0))
const rows = computed(() => {
  return props.components.map((item, index) => {
    const earlier = props.before?.find((candidate) => candidate.name === item.name)
    return {
      item,
      color: RUN_COLORS[index % RUN_COLORS.length] as string,
      share: total.value === 0 ? 0 : item.rtp / total.value,
      average: item.chance === 0 ? 0 : item.rtp / item.chance,
      change: props.before ? item.rtp - (earlier?.rtp ?? 0) : undefined,
      isLocked: item.groups.every((group) => props.lockedGroups.has(group.key)),
    }
  })
})
</script>

<template>
  <section class="space-y-3">
    <div>
      <h3 class="font-medium">Where the RTP comes from</h3>
      <p class="text-sm text-neutral-500">
        Each part of the game and what it adds to the return. The parts add up to the total.
      </p>
    </div>

    <div class="flex h-3 overflow-hidden rounded-full bg-neutral-200 dark:bg-neutral-800">
      <div
        v-for="row in rows"
        :key="row.item.name"
        :style="{ width: `${row.share * 100}%`, backgroundColor: row.color }"
        :title="`${titled(row.item.name)}: ${percent(row.item.rtp, 2)}`"
      ></div>
    </div>

    <table class="w-full text-sm">
      <thead class="text-left text-xs text-neutral-500">
        <tr>
          <th class="py-1 font-normal">Part</th>
          <th class="py-1 text-right font-normal">Adds to RTP</th>
          <th class="py-1 text-right font-normal">Share</th>
          <th class="py-1 text-right font-normal">Happens</th>
          <th class="py-1 text-right font-normal">Pays when it does</th>
          <th class="py-1 pl-4 font-normal"><span class="sr-only">Lock</span></th>
        </tr>
      </thead>
      <tbody>
        <tr
          v-for="row in rows"
          :key="row.item.name"
          class="border-t border-neutral-100 dark:border-neutral-800"
        >
          <td class="py-1.5">
            <span
              class="mr-2 inline-block size-2.5 rounded-sm"
              :style="{ backgroundColor: row.color }"
            ></span
            >{{ titled(row.item.name) }}
          </td>
          <td class="py-1.5 text-right tabular-nums">
            {{ percent(row.item.rtp, 2) }}
            <span
              v-if="row.change !== undefined && Math.abs(row.change) > 1e-9"
              class="block text-xs text-neutral-500"
            >
              {{ points(row.change, 2) }}
            </span>
          </td>
          <td class="py-1.5 text-right tabular-nums">{{ percent(row.share, 1) }}</td>
          <td class="py-1.5 text-right tabular-nums">
            <template v-if="row.item.chance > 0.5">{{ percent(row.item.chance, 2) }}</template>
            <template v-else>{{ oneIn(row.item.chance) }}</template>
            <span v-if="row.item.chance <= 0.5" class="block text-xs text-neutral-500">
              {{ percent(row.item.chance, 3) }}
            </span>
          </td>
          <td class="py-1.5 text-right tabular-nums">
            {{ count(Math.round(row.average * 100) / 100) }}x
          </td>
          <td class="py-1.5 pl-4 text-right">
            <button
              type="button"
              class="button-quiet"
              :aria-pressed="row.isLocked"
              :title="`Keep how often ${titled(row.item.name).toLowerCase()} happens`"
              @click="$emit('lock', row.item)"
            >
              {{ row.isLocked ? 'Locked' : 'Lock' }}
            </button>
          </td>
        </tr>
      </tbody>
    </table>
  </section>
</template>
