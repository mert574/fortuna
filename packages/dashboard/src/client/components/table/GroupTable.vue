<script setup lang="ts">
import { type Group, type GroupChange, componentsOf } from '@fortuna/tables'
import { PAYOUT_UNIT } from '@fortuna/tables'
import { computed, nextTick, ref } from 'vue'
import { chanceText, count, oneIn, percent, points, titled } from '../../format.ts'
import { RUN_COLORS } from '../../palette.ts'
import type { TableSummaryRow } from '../../../server/types.ts'

const props = defineProps<{
  groups: Group[]
  rows: TableSummaryRow[]
  changes: Map<string, GroupChange> | undefined
  compareLabel: string
  locked: ReadonlySet<string>
  cost: number
}>()
const emit = defineEmits<{
  group: [group: Group, chance: number]
  row: [index: number, chance: number]
  lock: [group: Group]
  example: [row: number, story: number]
}>()

const PAGE = 40
const open = ref(new Set<string>())
const shown = ref(new Map<string, number>())

const components = computed(() => componentsOf(props.groups))
const total = computed(() => props.rows.reduce((sum, row) => sum + row.weight, 0))
const biggest = computed(() => Math.max(...props.groups.map((group) => group.rtp), 1e-9))
const colors = computed(() => {
  return new Map(
    components.value.map((item, at) => [item.name, RUN_COLORS[at % RUN_COLORS.length]]),
  )
})

function toggle(key: string) {
  const next = new Set(open.value)
  if (!next.delete(key)) {
    next.add(key)
  }
  open.value = next
}

function listed(group: Group): number[] {
  const limit = shown.value.get(group.key) ?? PAGE
  return group.indices
    .toSorted((left, right) => (props.rows[right]?.payout ?? 0) - (props.rows[left]?.payout ?? 0))
    .slice(0, limit)
}

function showMore(group: Group) {
  shown.value = new Map(shown.value).set(group.key, (shown.value.get(group.key) ?? PAGE) + PAGE)
}

const chanceOf = (index: number) =>
  total.value === 0 ? 0 : (props.rows[index]?.weight ?? 0) / total.value
const inputValue = (chance: number) => Number((chance * 100).toPrecision(4))
const returned = (payout: number) => payout / PAYOUT_UNIT / props.cost

async function edited(event: Event, send: (chance: number) => void, current: () => number) {
  const input = event.target as HTMLInputElement
  const typed = Number(input.value)
  if (input.value.trim() !== '' && Number.isFinite(typed)) {
    send(typed / 100)
  }
  await nextTick()
  input.value = String(inputValue(current()))
}

const thinRows = (group: Group) => group.indices.filter((i) => props.rows[i]?.observed === 1).length
</script>

<template>
  <section class="space-y-2">
    <div>
      <h3 class="font-medium">Adjust the table</h3>
      <p class="text-sm text-neutral-500">
        Set how often a group of results happens. The rows inside keep their shape and the other
        groups give or take the difference. Lock a group to keep its chance.
      </p>
    </div>

    <div class="overflow-x-auto rounded-lg border border-neutral-200 dark:border-neutral-800">
      <table class="w-full min-w-[46rem] text-sm">
        <thead class="bg-neutral-50 text-left text-xs text-neutral-500 dark:bg-neutral-900">
          <tr>
            <th class="w-8 px-2 py-2"><span class="sr-only">Show rows</span></th>
            <th class="px-2 py-2 font-medium">Results</th>
            <th class="px-2 py-2 text-right font-medium">Chance</th>
            <th class="w-56 px-2 py-2 font-medium">Adds to RTP</th>
            <th class="px-2 py-2 text-right font-medium">vs {{ compareLabel }}</th>
            <th class="w-20 px-2 py-2 text-right font-medium">Lock</th>
          </tr>
        </thead>
        <tbody v-for="part in components" :key="part.name">
          <tr class="bg-neutral-50/60 dark:bg-neutral-900/60">
            <th colspan="6" class="px-3 py-1.5 text-left text-xs font-semibold">
              <span
                class="mr-2 inline-block size-2.5 rounded-sm"
                :style="{ backgroundColor: colors.get(part.name) }"
              ></span>
              {{ titled(part.name) }}
              <span class="ml-2 font-normal text-neutral-500">
                {{ percent(part.chance, 2) }} of rounds · {{ percent(part.rtp, 2) }} RTP
              </span>
            </th>
          </tr>
          <template v-for="group in part.groups" :key="group.key">
            <tr class="border-t border-neutral-100 align-top dark:border-neutral-800">
              <td class="px-2 py-2">
                <button
                  type="button"
                  class="size-6 rounded text-base leading-none text-neutral-500 hover:bg-neutral-100 dark:hover:bg-neutral-800"
                  :aria-expanded="open.has(group.key)"
                  :aria-label="`Show the rows of ${group.bandLabel}`"
                  @click="toggle(group.key)"
                >
                  {{ open.has(group.key) ? '▾' : '▸' }}
                </button>
              </td>
              <td class="px-2 py-2">
                <div class="font-medium">{{ group.bandLabel }}</div>
                <div class="text-xs text-neutral-500">
                  {{ count(group.indices.length) }}
                  {{ group.indices.length === 1 ? 'result' : 'results' }}
                  <span v-if="thinRows(group)" class="text-amber-700 dark:text-amber-400">
                    · {{ count(thinRows(group)) }} seen once
                  </span>
                </div>
              </td>
              <td class="px-2 py-2 text-right">
                <div class="inline-flex items-center gap-1">
                  <input
                    type="number"
                    step="any"
                    min="0"
                    max="100"
                    class="field w-28 text-right tabular-nums"
                    :value="inputValue(group.chance)"
                    :disabled="locked.has(group.key)"
                    :aria-label="`Chance of ${group.bandLabel} in ${titled(group.component)}`"
                    @change="
                      edited(
                        $event,
                        (chance) => emit('group', group, chance),
                        () =>
                          props.groups.find((candidate) => candidate.key === group.key)?.chance ??
                          0,
                      )
                    "
                  />
                  <span class="text-neutral-500">%</span>
                </div>
                <div class="mt-0.5 text-xs text-neutral-500">{{ oneIn(group.chance) }}</div>
              </td>
              <td class="px-2 py-2">
                <div class="flex items-center gap-2">
                  <div class="h-2 flex-1 rounded-full bg-neutral-100 dark:bg-neutral-800">
                    <div
                      class="h-2 rounded-full"
                      :style="{
                        width: `${(group.rtp / biggest) * 100}%`,
                        backgroundColor: colors.get(part.name),
                      }"
                    ></div>
                  </div>
                  <span class="w-16 text-right tabular-nums">{{ percent(group.rtp, 2) }}</span>
                </div>
              </td>
              <td class="px-2 py-2 text-right text-xs tabular-nums">
                <span
                  v-if="!changes?.get(group.key) || Math.abs(changes.get(group.key)!.chance) < 1e-9"
                  class="text-neutral-300 dark:text-neutral-700"
                  >–</span
                >
                <template v-else>
                  <div
                    :class="
                      Math.abs(changes.get(group.key)!.chance) > 1e-7
                        ? 'font-medium text-indigo-600 dark:text-indigo-400'
                        : 'text-neutral-400'
                    "
                  >
                    {{ points(changes.get(group.key)!.chance, 3) }} chance
                  </div>
                  <div class="text-neutral-500">
                    {{ points(changes.get(group.key)!.rtp, 3) }} RTP
                  </div>
                </template>
              </td>
              <td class="px-2 py-2 text-right">
                <button
                  type="button"
                  class="button-quiet"
                  :aria-pressed="locked.has(group.key)"
                  :class="{
                    'border-indigo-500 text-indigo-600 dark:text-indigo-400': locked.has(group.key),
                  }"
                  @click="emit('lock', group)"
                >
                  {{ locked.has(group.key) ? 'Locked' : 'Lock' }}
                </button>
              </td>
            </tr>

            <tr v-if="open.has(group.key)" class="bg-neutral-50/50 dark:bg-neutral-900/40">
              <td></td>
              <td colspan="5" class="px-2 pb-3">
                <table class="w-full text-xs">
                  <thead class="text-left text-neutral-500">
                    <tr>
                      <th class="py-1 font-normal">Pays</th>
                      <th class="py-1 text-right font-normal">Chance in the group</th>
                      <th class="py-1 text-right font-normal">Whole table</th>
                      <th class="py-1 text-right font-normal">Built from</th>
                      <th class="py-1 text-right font-normal">Round</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr
                      v-for="index in listed(group)"
                      :key="index"
                      class="border-t border-neutral-200/70 dark:border-neutral-800"
                    >
                      <td class="py-1 tabular-nums">
                        {{ count(Math.round(returned(rows[index]!.payout) * 100) / 100) }}x
                      </td>
                      <td class="py-1 text-right">
                        <input
                          type="number"
                          step="any"
                          min="0"
                          max="100"
                          class="field w-28 text-right tabular-nums"
                          :value="
                            inputValue(group.chance === 0 ? 0 : chanceOf(index) / group.chance)
                          "
                          :disabled="locked.has(group.key) || group.indices.length === 1"
                          :aria-label="`Share of the ${returned(rows[index]!.payout)}x result in its group`"
                          @change="
                            edited(
                              $event,
                              (share) => emit('row', index, share * group.chance),
                              () => (group.chance === 0 ? 0 : chanceOf(index) / group.chance),
                            )
                          "
                        />
                        %
                      </td>
                      <td class="py-1 text-right tabular-nums text-neutral-500">
                        {{ chanceText(chanceOf(index)) }} · {{ oneIn(chanceOf(index)) }}
                      </td>
                      <td class="py-1 text-right tabular-nums text-neutral-500">
                        {{ count(rows[index]!.observed) }}×
                      </td>
                      <td class="py-1 text-right">
                        <button
                          v-for="story in Math.min(rows[index]!.stories, 3)"
                          :key="story"
                          type="button"
                          class="button-quiet ml-1"
                          :title="`Play variant ${story} of this result`"
                          @click="emit('example', index, story - 1)"
                        >
                          ▶ {{ story }}
                        </button>
                      </td>
                    </tr>
                  </tbody>
                </table>
                <button
                  v-if="group.indices.length > (shown.get(group.key) ?? PAGE)"
                  type="button"
                  class="button-quiet mt-2"
                  @click="showMore(group)"
                >
                  Show more of {{ count(group.indices.length) }}
                </button>
              </td>
            </tr>
          </template>
        </tbody>
      </table>
    </div>
  </section>
</template>
