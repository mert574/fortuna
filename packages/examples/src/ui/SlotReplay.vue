<script setup lang="ts">
import { gsap } from 'gsap'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, useTemplateRef, watch } from 'vue'
import {
  cascadePlan,
  gridOf,
  hasTone,
  reelsOf,
  statsOf,
  totalOf,
  transitionBetween,
} from './slotFrames.ts'
import {
  drop,
  dim,
  exit,
  fall,
  light,
  PAD,
  PITCH,
  paint,
  place,
  pop,
  restore,
  xOf,
  yOf,
} from './slotMotion.ts'
import type { Piece, StepsBlock } from './types.ts'
import type { Frame } from '@fortuna/simulator'

const SYMBOLS: Record<string, string> = {
  A: 'bg-rose-600 text-white',
  B: 'bg-orange-500 text-white',
  C: 'bg-amber-400 text-neutral-900',
  D: 'bg-lime-500 text-neutral-900',
  E: 'bg-teal-600 text-white',
  F: 'bg-sky-600 text-white',
  G: 'bg-indigo-600 text-white',
  H: 'bg-violet-600 text-white',
  I: 'bg-slate-500 text-white',
  S: 'bg-neutral-900 text-amber-300 ring-2 ring-amber-300',
}
const ORB = 'bg-fuchsia-600 text-yellow-200 text-sm ring-2 ring-yellow-300'
const HOLD_SECONDS = 0.35

const props = defineProps<{ block: StepsBlock }>()

const frames = computed(() => props.block.frames)
const last = computed(() => frames.value.length - 1)
const index = ref(0)
const frame = computed(() => frames.value[index.value])
const pieces = ref<Piece[]>([])
const isPlaying = ref(false)
const isBusy = ref(false)
const isFast = ref(false)
const total = ref(0)
const board = useTemplateRef<HTMLElement>('board')

const grid = computed(() => gridOf(frames.value[0] as Frame))
const rowCount = computed(() => grid.value.cells.length / grid.value.columns)
const wells = computed(() => {
  return grid.value.cells.map((_, at) => ({
    reel: at % grid.value.columns,
    row: Math.floor(at / grid.value.columns),
  }))
})
const size = computed(() => ({
  width: `${xOf(grid.value.columns - 1) + 48 + PAD}px`,
  height: `${yOf(rowCount.value - 1) + 48 + PAD}px`,
}))
const items = computed(() => {
  return (statsOf(frame.value as Frame)?.items ?? []).map((item) => {
    return item.label === 'Total' ? { ...item, value: `${Number(total.value.toFixed(2))}x` } : item
  })
})

let nextId = 0
let current: gsap.core.Timeline | undefined
let holdTween: gsap.core.Tween | undefined
let releaseHold: (() => void) | undefined
let looping = false

const isOrb = (text: string) => /^x\d+$/.test(text)
const look = (text: string) => (isOrb(text) ? ORB : (SYMBOLS[text] ?? 'bg-neutral-700 text-white'))

function piecesFor(source: Frame): Piece[] {
  return reelsOf(source).flatMap((cells, reel) => {
    return cells.flatMap((cell, row) => {
      return cell.tone === 'muted' ? [] : [{ id: nextId++, text: cell.text, reel, row }]
    })
  })
}

function elementOf(piece: Piece): HTMLElement {
  return board.value?.querySelector(`[data-id="${piece.id}"]`) as HTMLElement
}

function toneOf(source: Frame, piece: Piece): 'lit' | 'dim' | 'plain' {
  if (reelsOf(source)[piece.reel]?.[piece.row]?.tone === 'good') {
    return 'lit'
  }
  return hasTone(source, 'good') ? 'dim' : 'plain'
}

function emphasize(timeline: gsap.core.Timeline, source: Frame, at: number): number {
  let end = at
  for (const piece of pieces.value) {
    const tone = toneOf(source, piece)
    if (tone === 'lit') {
      light(timeline, elementOf(piece), isOrb(piece.text), at)
      end = at + 0.85
    } else if (tone === 'dim') {
      dim(timeline, elementOf(piece), at)
    }
  }
  return end
}

function countUp(timeline: gsap.core.Timeline, target: number, at: number): void {
  const counter = { value: total.value }
  timeline.to(
    counter,
    {
      value: target,
      duration: 0.7,
      ease: 'power1.out',
      onUpdate: () => (total.value = counter.value),
    },
    at,
  )
}

function run(build: (timeline: gsap.core.Timeline) => void): Promise<void> {
  return new Promise((resolve) => {
    const timeline = gsap.timeline({ paused: true, onComplete: resolve })
    current = timeline
    build(timeline)
    timeline.timeScale(isFast.value ? 2 : 1).play()
  })
}

function wait(seconds: number): Promise<void> {
  return new Promise((resolve) => {
    releaseHold = resolve
    holdTween = gsap.delayedCall(seconds / (isFast.value ? 2 : 1), resolve)
  })
}

function stop(): void {
  current?.progress(1)
  current?.kill()
  current = undefined
  holdTween?.kill()
  releaseHold?.()
  isBusy.value = false
}

async function show(at: number): Promise<void> {
  stop()
  index.value = at
  const source = frames.value[at] as Frame
  pieces.value = piecesFor(source)
  total.value = totalOf(source)
  await nextTick()
  for (const piece of pieces.value) {
    place(elementOf(piece), piece.reel, piece.row)
    paint(elementOf(piece), toneOf(source, piece), isOrb(piece.text))
  }
}

async function respin(next: Frame, target: number): Promise<void> {
  const old = pieces.value
  const arriving = piecesFor(next)
  pieces.value = [...old, ...arriving]
  await nextTick()
  await run((timeline) => {
    old.forEach((piece, at) =>
      exit(timeline, elementOf(piece), (rowCount.value + 2) * PITCH, at * 0.01),
    )
    const start = old.length > 0 ? 0.4 : 0
    let end = start
    for (const piece of arriving) {
      const landed = drop(
        timeline,
        elementOf(piece),
        piece.reel,
        piece.row,
        start + piece.reel * 0.09,
      )
      end = Math.max(end, landed)
    }
    emphasize(timeline, next, end + 0.2)
    countUp(timeline, totalOf(next), 0)
  })
  pieces.value = arriving
}

async function popWinners(next: Frame): Promise<void> {
  const cells = reelsOf(next)
  const isWinner = (piece: Piece) => cells[piece.reel]?.[piece.row]?.tone === 'muted'
  await run((timeline) => {
    pieces.value
      .filter(isWinner)
      .forEach((piece, at) => pop(timeline, elementOf(piece), at * 0.035))
    pieces.value
      .filter((piece) => !isWinner(piece))
      .forEach((piece) => restore(timeline, elementOf(piece), 0))
  })
  pieces.value = pieces.value.filter((piece) => !isWinner(piece))
}

async function cascadeTo(from: Frame, next: Frame): Promise<void> {
  const plan = cascadePlan(from, next)
  const arriving: Piece[] = []
  const moves: { piece: Piece; toRow: number }[] = []
  plan.forEach(({ survivors, fresh }, reel) => {
    for (const { fromRow, toRow } of survivors) {
      const piece = pieces.value.find(
        (candidate) => candidate.reel === reel && candidate.row === fromRow,
      )
      if (piece && toRow !== fromRow) {
        moves.push({ piece, toRow })
      }
    }
    for (const { row, text } of fresh) {
      arriving.push({ id: nextId++, text, reel, row })
    }
  })
  const distances = moves.map(({ piece, toRow }) => toRow - piece.row)
  pieces.value = [...pieces.value, ...arriving]
  await nextTick()
  await run((timeline) => {
    let end = 0
    moves.forEach(({ piece, toRow }, at) => {
      const landed = fall(timeline, elementOf(piece), toRow, distances[at] ?? 1, piece.reel * 0.03)
      end = Math.max(end, landed)
    })
    for (const piece of arriving) {
      const landed = drop(
        timeline,
        elementOf(piece),
        piece.reel,
        piece.row,
        0.12 + piece.reel * 0.04 + piece.row * 0.05,
      )
      end = Math.max(end, landed)
    }
    for (const { piece, toRow } of moves) {
      piece.row = toRow
    }
    emphasize(timeline, next, end + 0.15)
    countUp(timeline, totalOf(next), 0)
  })
}

async function highlight(next: Frame): Promise<void> {
  await run((timeline) => {
    emphasize(timeline, next, 0)
    countUp(timeline, totalOf(next), 0.35)
  })
}

async function advance(to: number): Promise<void> {
  const from = frames.value[index.value] as Frame
  const next = frames.value[to] as Frame
  const kind = pieces.value.length > 0 ? transitionBetween(from, next) : 'respin'
  index.value = to
  isBusy.value = true
  if (kind === 'respin') {
    await respin(next, to)
  } else if (kind === 'pop') {
    await popWinners(next)
  } else if (kind === 'cascade') {
    await cascadeTo(from, next)
  } else {
    await highlight(next)
  }
  isBusy.value = false
}

async function start(): Promise<void> {
  stop()
  pieces.value = []
  total.value = 0
  index.value = 0
  await advance(0)
}

async function play(): Promise<void> {
  isPlaying.value = true
  if (looping) {
    return
  }
  looping = true
  if (index.value >= last.value) {
    await start()
  }
  while (isPlaying.value && index.value < last.value) {
    await advance(index.value + 1)
    await wait(HOLD_SECONDS)
  }
  isPlaying.value = false
  looping = false
}

function pause(): void {
  isPlaying.value = false
}

async function next(): Promise<void> {
  pause()
  if (isBusy.value) {
    current?.progress(1)
    return
  }
  if (index.value < last.value) {
    await advance(index.value + 1)
  }
}

async function back(): Promise<void> {
  pause()
  await show(Math.max(index.value - 1, 0))
}

async function end(): Promise<void> {
  pause()
  await show(last.value)
}

async function begin(): Promise<void> {
  pause()
  stop()
  looping = false
  await start()
  await play()
}

onMounted(begin)
watch(() => props.block, begin)
onBeforeUnmount(() => {
  pause()
  stop()
})
</script>

<template>
  <div v-if="frame" class="space-y-3">
    <div class="flex items-center gap-2">
      <button type="button" class="button-quiet" @click="back">Back</button>
      <button type="button" class="button-quiet w-16" @click="isPlaying ? pause() : play()">
        {{ isPlaying ? 'Pause' : 'Play' }}
      </button>
      <button type="button" class="button-quiet" @click="next">Next</button>
      <button type="button" class="button-quiet" @click="end">End</button>
      <button type="button" class="button-quiet" @click="isFast = !isFast">
        {{ isFast ? '2x' : '1x' }}
      </button>
      <span class="text-neutral-500 tabular-nums">{{ index + 1 }} / {{ frames.length }}</span>
    </div>
    <p>{{ frame.label }}</p>
    <dl class="flex flex-wrap gap-x-6 gap-y-1">
      <div v-for="item in items" :key="item.label">
        <dt class="text-xs text-neutral-500">{{ item.label }}</dt>
        <dd class="text-base font-semibold tabular-nums">{{ item.value }}</dd>
      </div>
    </dl>
    <div
      ref="board"
      class="relative overflow-hidden rounded-xl bg-neutral-900 shadow-[inset_0_6px_14px_rgba(0,0,0,0.6)]"
      :style="size"
    >
      <span
        v-for="well in wells"
        :key="`${well.reel}-${well.row}`"
        class="absolute size-12 rounded-lg bg-neutral-800"
        :style="{ left: `${xOf(well.reel)}px`, top: `${yOf(well.row)}px` }"
      ></span>
      <span
        v-for="piece in pieces"
        :key="piece.id"
        :data-id="piece.id"
        class="absolute top-0 left-0 flex size-12 items-center justify-center rounded-lg text-lg font-bold shadow-[inset_0_-3px_0_rgba(0,0,0,0.25),inset_0_2px_0_rgba(255,255,255,0.25)]"
        :class="look(piece.text)"
      >
        {{ piece.text }}
      </span>
    </div>
  </div>
</template>
