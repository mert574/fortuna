<script setup lang="ts">
import type { GameInfo, ScenarioResult } from '@fortuna/simulator'
import {
  BANDS,
  compareGroups,
  type Component,
  componentsOf,
  type Group,
  groupRows,
  sampleError,
  setChance,
  tableStats,
} from '@fortuna/tables'
import { computed, ref, shallowRef, watch } from 'vue'
import type { TableDraft } from '../../server/types.ts'
import type { Headline, SolveRequest, TableSummary as Summary } from '../types.ts'
import {
  buildTable,
  openTable,
  playScenario,
  solveTable,
  tableStory,
  tableSummary,
  usePublishTable,
  useTableVersions,
} from '../api.ts'
import { downloadLookup, downloadSummary } from '../exportTable.ts'
import { count, percent, points } from '../format.ts'
import ActionBar from './table/ActionBar.vue'
import ComponentBreakdown from './table/ComponentBreakdown.vue'
import GroupTable from './table/GroupTable.vue'
import RoundExample from './table/RoundExample.vue'
import TableSummary from './table/TableSummary.vue'
import BarChart from './BarChart.vue'

const props = defineProps<{ game: GameInfo }>()

const mode = ref(Object.keys(props.game.modes)[0] ?? '')
const config = computed(() => props.game.modes[mode.value])
const cost = computed(() => config.value?.costMultiplier ?? 1)
const defaultTarget = () => Math.round((config.value?.targetRtp ?? 0.95) * 10_000) / 100

const draft = shallowRef<TableDraft>()
const weights = ref<number[]>([])
const baseline = ref<number[]>([])
const history = ref<number[][]>([])
const live = shallowRef<Summary>()
const loadedVersion = ref<number>()
const locked = ref(new Set<string>())
const targetPct = ref(defaultTarget())
const rounds = ref(500_000)
const stories = ref(3)
const note = ref('')
const busy = ref('')
const error = ref('')
const message = ref('')
const menu = ref<HTMLDetailsElement>()
const example = ref<{ row: number; story: number; scenario?: ScenarioResult; error: string }>()

const { data: versions } = useTableVersions(() => props.game.id, mode)
const publish = usePublishTable()

const rows = computed(() => {
  return (draft.value?.rows ?? []).map((row, at) => ({ ...row, weight: weights.value[at] ?? 0 }))
})
const groups = computed(() => groupRows(rows.value, cost.value))
const components = computed(() => componentsOf(groups.value))
const lockedRows = computed(() => {
  const keys = locked.value
  return new Set(
    groups.value.filter((group) => keys.has(group.key)).flatMap((group) => group.indices),
  )
})

const isDirty = computed(() => weights.value.some((weight, at) => weight !== baseline.value[at]))
const isNew = computed(() => draft.value !== undefined && loadedVersion.value === undefined)
const isStale = computed(() => !!draft.value && draft.value.mathHash !== props.game.mathHash)

const liveVersion = computed(() => versions.value?.[0]?.version)
const basis = computed(() => {
  if (live.value) {
    return { rows: live.value.rows, label: `v${liveVersion.value} (live)` }
  }
  const asBuilt = (draft.value?.rows ?? []).map((row, at) => ({
    ...row,
    weight: baseline.value[at] ?? 0,
  }))
  return { rows: asBuilt, label: 'the build' }
})
const basisGroups = computed(() => groupRows(basis.value.rows, cost.value))
const changes = computed(() => compareGroups(groups.value, basisGroups.value))
const baselineGroups = computed(() => {
  const same = (draft.value?.rows ?? []).map((row, at) => ({
    ...row,
    weight: baseline.value[at] ?? 0,
  }))
  return groupRows(same, cost.value)
})
const changedGroups = computed(() => {
  const against = compareGroups(groups.value, baselineGroups.value)
  return [...against.values()].filter((change) => Math.abs(change.chance) > 1e-9).length
})

function headline(source: readonly { payout: number; weight: number; tags: string[] }[]): Headline {
  const stats = tableStats(source, cost.value)
  const maxChance = source.reduce((sum, row, at) => {
    return row.weight > 0 && row.payout / 1e6 === stats.maxPayout
      ? sum + (stats.chances[at] ?? 0)
      : sum
  }, 0)
  return { ...stats, maxChance }
}
const now = computed(() => headline(rows.value))
const before = computed(() => (live.value ? headline(live.value.rows) : undefined))
const sample = computed(() => sampleError(rows.value, cost.value))
const basisComponents = computed<Component[] | undefined>(() => {
  return live.value || isDirty.value ? componentsOf(basisGroups.value) : undefined
})

const bandChart = computed(() => {
  const sum = (list: readonly Group[]) => {
    const totals = new Map<number, number>()
    list.forEach((group) => totals.set(group.band, (totals.get(group.band) ?? 0) + group.rtp))
    return totals
  }
  const current = sum(groups.value)
  const earlier = sum(basisGroups.value)
  const used = BANDS.map((_, band) => band).filter((band) => {
    return (current.get(band) ?? 0) > 0 || (earlier.get(band) ?? 0) > 0
  })
  const series = [
    { name: 'Now', color: '#818cf8', values: used.map((band) => (current.get(band) ?? 0) * 100) },
  ]
  if (live.value || isDirty.value) {
    const values = used.map((band) => (earlier.get(band) ?? 0) * 100)
    series.push({ name: basis.value.label, color: '#fbbf24', values })
  }
  return { labels: used.map((band) => BANDS[band]?.label ?? ''), series }
})

function reset() {
  draft.value = undefined
  weights.value = []
  baseline.value = []
  history.value = []
  live.value = undefined
  loadedVersion.value = undefined
  locked.value = new Set()
  error.value = ''
  message.value = ''
  targetPct.value = defaultTarget()
}

watch(mode, reset)

watch(
  () => [versions.value, mode.value] as const,
  async ([found, chosen]) => {
    const [latest] = found ?? []
    if (!latest) {
      live.value = undefined
      return
    }
    const summary = await tableSummary(props.game.id, chosen, latest.version)
    if (chosen === mode.value) {
      live.value = summary
    }
    if (!draft.value && !busy.value) {
      await open(latest.version)
    }
  },
  { immediate: true },
)

async function work(name: string, task: () => Promise<void>) {
  busy.value = name
  error.value = ''
  message.value = ''
  try {
    await task()
  } catch (failure) {
    error.value = (failure as Error).message
  } finally {
    busy.value = ''
  }
}

function load(table: TableDraft, version: number | undefined) {
  draft.value = table
  weights.value = table.rows.map((row) => row.weight)
  baseline.value = [...weights.value]
  history.value = []
  loadedVersion.value = version
  locked.value = new Set()
}

function open(version: number) {
  return work('Opening', async () => {
    load(await openTable(props.game.id, mode.value, version), version)
  })
}

function openFromMenu(version: number) {
  if (menu.value) {
    menu.value.open = false
  }
  return open(version)
}

function build() {
  if (isDirty.value && !window.confirm('Building again replaces your unpublished changes.')) {
    return Promise.resolve()
  }
  return work('Building', async () => {
    const built = await buildTable({
      gameId: props.game.id,
      mode: mode.value,
      rounds: rounds.value,
      stories: stories.value,
    })
    load(built, undefined)
    message.value = 'Built from the game code. Adjust it, then publish.'
  })
}

function commit(next: number[], text = '') {
  history.value = [...history.value.slice(-49), weights.value]
  weights.value = next
  message.value = text
  error.value = ''
}

function attempt(change: () => number[]) {
  try {
    commit(change())
  } catch (failure) {
    error.value = (failure as Error).message
    message.value = ''
  }
}

const setGroup = (group: Group, chance: number) => {
  attempt(() => setChance(rows.value, group.indices, chance, lockedRows.value))
}

function setRow(index: number, chance: number) {
  const group = groups.value.find((candidate) => candidate.indices.includes(index))
  if (!group) {
    return
  }
  const outside = rows.value.map((_, at) => at).filter((at) => !group.indices.includes(at))
  attempt(() => setChance(rows.value, [index], chance, new Set([...lockedRows.value, ...outside])))
}

function lockGroup(group: Group) {
  const next = new Set(locked.value)
  if (!next.delete(group.key)) {
    next.add(group.key)
  }
  locked.value = next
}

function lockComponent(part: Component) {
  const next = new Set(locked.value)
  const all = part.groups.every((group) => next.has(group.key))
  part.groups.forEach((group) => (all ? next.delete(group.key) : next.add(group.key)))
  locked.value = next
}

function undo() {
  const last = history.value.at(-1)
  if (last) {
    weights.value = last
    history.value = history.value.slice(0, -1)
    message.value = ''
  }
}

function discard() {
  commit([...baseline.value])
  history.value = []
}

function describeChanges(from: Group[], to: Group[]): string {
  const moved = [...compareGroups(to, from)]
    .map(([key, change]) => ({ key, ...change, group: to.find((item) => item.key === key) }))
    .filter((item) => item.group && Math.abs(item.chance) > 5e-4)
    .toSorted((left, right) => Math.abs(right.chance) - Math.abs(left.chance))
    .slice(0, 3)
    .map((item) => `${item.group?.bandLabel} ${points(item.chance, 2)}`)
  return moved.length ? ` Biggest moves: ${moved.join(', ')}.` : ''
}

function solve() {
  const table = draft.value
  if (!table) {
    return Promise.resolve()
  }
  return work('Solving', async () => {
    const result = await solveTable(table.id, {
      weights: weights.value,
      targetRtp: targetPct.value / 100,
      costMultiplier: cost.value,
      locked: [...lockedRows.value],
    })
    const solved = rows.value.map((row, at) => ({ ...row, weight: result.weights[at] ?? 0 }))
    const text = `Solved to ${percent(result.rtp, 3)}.${describeChanges(groups.value, groupRows(solved, cost.value))}`
    commit(result.weights, text)
  })
}

function save() {
  const table = draft.value
  if (!table) {
    return Promise.resolve()
  }
  return work('Publishing', async () => {
    const saved = await publish(table.id, weights.value, note.value)
    baseline.value = [...weights.value]
    history.value = []
    loadedVersion.value = saved.version
    note.value = ''
    message.value = `Published as version ${saved.version}. It is live.`
  })
}

async function showExample(row: number, story: number) {
  const table = draft.value
  if (!table) {
    return
  }
  example.value = { row, story, error: '' }
  try {
    const { draws } = await tableStory(table.id, row, story)
    const scenario = await playScenario({
      gameId: props.game.id,
      mode: mode.value,
      forcedDraws: draws,
    })
    if (example.value?.row === row && example.value.story === story) {
      example.value = { row, story, scenario, error: '' }
    }
  } catch (failure) {
    example.value = { row, story, error: (failure as Error).message }
  }
}

const exampleTitle = computed(() => {
  const row = rows.value[example.value?.row ?? -1]
  return row ? `A ${count(Math.round((row.payout / 1e6 / cost.value) * 100) / 100)}x round` : ''
})
const exampleStories = computed(() => rows.value[example.value?.row ?? -1]?.stories ?? 1)
const time = (stamp: number) => new Date(stamp).toLocaleString()
</script>

<template>
  <section class="card space-y-5">
    <div class="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 class="text-lg font-semibold">Weight table</h2>
        <p class="text-sm text-neutral-500">
          The same game code played from a table of results. Tune how often each kind of result
          happens, then publish a version.
        </p>
      </div>
      <div class="flex flex-wrap items-end gap-2">
        <label v-if="Object.keys(game.modes).length > 1" class="label w-36">
          Mode
          <select v-model="mode" class="field">
            <option v-for="(_, name) in game.modes" :key="name">{{ name }}</option>
          </select>
        </label>
        <details v-if="versions?.length" ref="menu" class="relative">
          <summary class="button-quiet list-none">
            {{
              loadedVersion
                ? `Version ${loadedVersion}${loadedVersion === liveVersion ? ' (live)' : ''}`
                : 'Unpublished build'
            }}
            ▾
          </summary>
          <ul
            class="absolute left-0 z-10 mt-1 w-80 divide-y divide-neutral-100 rounded-lg border border-neutral-200 bg-white p-1 text-sm shadow-lg dark:divide-neutral-800 dark:border-neutral-700 dark:bg-neutral-900"
          >
            <li
              v-for="item in versions"
              :key="item.version"
              class="flex items-center gap-2 px-2 py-1.5"
            >
              <span class="w-8 font-medium">v{{ item.version }}</span>
              <span
                v-if="item.version === liveVersion"
                class="rounded bg-emerald-100 px-1.5 text-xs text-emerald-800"
              >
                live
              </span>
              <span class="flex-1 truncate text-xs text-neutral-500" :title="item.note">
                {{ item.note || time(item.publishedAt) }}
              </span>
              <button
                type="button"
                class="button-quiet"
                :disabled="!!busy || loadedVersion === item.version"
                @click="openFromMenu(item.version)"
              >
                Open
              </button>
            </li>
            <li class="px-2 py-1.5 text-xs text-neutral-500">
              Players get the live version. To go back, open an old one and publish it again.
            </li>
          </ul>
        </details>
        <button
          v-if="draft"
          type="button"
          class="button-quiet"
          @click="downloadLookup(`${game.id}-${mode}`, rows)"
        >
          Export lookup CSV
        </button>
        <button
          v-if="draft"
          type="button"
          class="button-quiet"
          @click="downloadSummary(`${game.id}-${mode}`, groups)"
        >
          Export summary CSV
        </button>
      </div>
    </div>

    <p
      v-if="error"
      class="rounded-md bg-red-50 px-3 py-2 text-sm text-red-700 dark:bg-red-950 dark:text-red-300"
    >
      {{ error }}
    </p>
    <p
      v-else-if="message"
      class="rounded-md bg-emerald-50 px-3 py-2 text-sm text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200"
    >
      {{ message }}
    </p>
    <p v-if="busy" class="text-sm text-neutral-500">{{ busy }}…</p>

    <div
      v-if="!draft && !busy"
      class="rounded-lg border border-dashed border-neutral-300 p-6 text-center dark:border-neutral-700"
    >
      <p class="font-medium">No table for {{ mode }} yet</p>
      <p class="mx-auto mt-1 max-w-md text-sm text-neutral-500">
        Fortuna plays your game and keeps the results, grouped by what they pay and which part of
        the game they came from. More rounds catch rarer wins.
      </p>
    </div>

    <template v-if="draft">
      <p v-if="isStale" class="rounded-md bg-amber-100 px-3 py-2 text-sm text-amber-900">
        The game math changed after this table was built. Build it again before publishing.
      </p>

      <TableSummary
        v-model:target="targetPct"
        :now="now"
        :live="before"
        :live-label="basis.label"
        :sample="sample"
        :is-busy="!!busy"
        @solve="solve"
      />

      <hr class="border-neutral-200 dark:border-neutral-800" />
      <ComponentBreakdown
        :components="components"
        :before="basisComponents"
        :locked-groups="locked"
        @lock="lockComponent"
      />

      <hr class="border-neutral-200 dark:border-neutral-800" />
      <section class="space-y-2">
        <div>
          <h3 class="font-medium">Where in the payout range the RTP sits</h3>
          <p class="text-sm text-neutral-500">
            What each payout band adds to the return, compared to what a round costs.
          </p>
        </div>
        <BarChart :labels="bandChart.labels" :series="bandChart.series" />
      </section>

      <hr class="border-neutral-200 dark:border-neutral-800" />
      <GroupTable
        :groups="groups"
        :rows="rows"
        :changes="changes"
        :compare-label="basis.label"
        :locked="locked"
        :cost="cost"
        @group="setGroup"
        @row="setRow"
        @lock="lockGroup"
        @example="showExample"
      />
    </template>

    <details
      class="rounded-lg border border-neutral-200 p-3 dark:border-neutral-800"
      :open="!draft"
    >
      <summary class="cursor-pointer text-sm font-medium">
        {{ draft ? 'Build again from the game code' : 'Build from the game code' }}
      </summary>
      <div class="mt-3 flex flex-wrap items-end gap-3">
        <label class="label w-36">
          Rounds to play
          <input v-model.number="rounds" type="number" min="1000" class="field" />
        </label>
        <label class="label w-36">
          Variants per result
          <input v-model.number="stories" type="number" min="1" max="20" class="field" />
        </label>
        <button type="button" class="button" :disabled="!!busy" @click="build">
          {{ draft ? 'Build again' : 'Build table' }}
        </button>
        <p class="max-w-sm pb-1 text-xs text-neutral-500">
          A story is one way the game can produce a result. Rounds can then be replayed from them.
        </p>
      </div>
    </details>

    <ActionBar
      v-if="draft && (isDirty || isNew)"
      v-model:note="note"
      :changed="changedGroups"
      :is-new="isNew"
      :rtp="now.rtp"
      :rtp-change="before ? now.rtp - before.rtp : undefined"
      :can-undo="history.length > 0"
      :is-busy="!!busy"
      :is-stale="isStale"
      @undo="undo"
      @discard="discard"
      @publish="save"
    />

    <RoundExample
      v-if="example"
      :title="exampleTitle"
      :game-id="game.id"
      :scenario="example.scenario"
      :error="example.error"
      :story="example.story"
      :stories="exampleStories"
      @close="example = undefined"
      @story="showExample(example.row, $event)"
    />
  </section>
</template>
