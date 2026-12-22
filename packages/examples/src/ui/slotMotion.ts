import { gsap } from 'gsap'

export const PITCH = 54
export const PAD = 4

const LIT = '0 0 0 3px #34d399, 0 0 22px 4px rgba(52, 211, 153, 0.6)'
const ORB_LIT = '0 0 0 3px #fde047, 0 0 26px 6px rgba(253, 224, 71, 0.75)'

export const xOf = (reel: number) => PAD + reel * PITCH
export const yOf = (row: number) => PAD + row * PITCH

export function place(element: HTMLElement, reel: number, row: number): void {
  gsap.set(element, { x: xOf(reel), y: yOf(row), scale: 1, opacity: 1, rotation: 0 })
}

function settle(timeline: gsap.core.Timeline, element: HTMLElement, at: number): void {
  timeline
    .to(
      element,
      {
        scaleY: 0.9,
        scaleX: 1.05,
        transformOrigin: '50% 100%',
        duration: 0.06,
        ease: 'power1.out',
      },
      at,
    )
    .to(element, { scaleY: 1, scaleX: 1, duration: 0.32, ease: 'elastic.out(1, 0.45)' }, at + 0.06)
}

export function fall(
  timeline: gsap.core.Timeline,
  element: HTMLElement,
  toRow: number,
  rows: number,
  at: number,
): number {
  const duration = 0.16 + 0.07 * Math.sqrt(rows) * 2
  timeline.to(element, { y: yOf(toRow), duration, ease: 'power2.in' }, at)
  settle(timeline, element, at + duration)
  return at + duration
}

export function drop(
  timeline: gsap.core.Timeline,
  element: HTMLElement,
  reel: number,
  row: number,
  at: number,
): number {
  const duration = 0.3 + 0.05 * row
  timeline.fromTo(
    element,
    { x: xOf(reel), y: -PITCH * 2, opacity: 1 },
    { y: yOf(row), duration, ease: 'power2.in' },
    at,
  )
  settle(timeline, element, at + duration)
  return at + duration
}

export function exit(
  timeline: gsap.core.Timeline,
  element: HTMLElement,
  distance: number,
  at: number,
): void {
  timeline.to(element, { y: `+=${distance}`, opacity: 0, duration: 0.34, ease: 'power2.in' }, at)
}

export function pop(timeline: gsap.core.Timeline, element: HTMLElement, at: number): void {
  timeline.to(element, { scale: 1.28, duration: 0.14, ease: 'power2.out' }, at).to(
    element,
    {
      scale: 0,
      opacity: 0,
      rotation: gsap.utils.random(-25, 25),
      duration: 0.26,
      ease: 'back.in(2)',
    },
    at + 0.14,
  )
}

export function light(
  timeline: gsap.core.Timeline,
  element: HTMLElement,
  isOrb: boolean,
  at: number,
): void {
  timeline
    .to(
      element,
      {
        scale: isOrb ? 1.35 : 1.1,
        boxShadow: isOrb ? ORB_LIT : LIT,
        opacity: 1,
        duration: 0.22,
        ease: 'power2.out',
      },
      at,
    )
    .to(
      element,
      { scale: isOrb ? 1.15 : 1.04, duration: 0.3, repeat: 1, yoyo: true, ease: 'sine.inOut' },
      at + 0.22,
    )
}

export function dim(timeline: gsap.core.Timeline, element: HTMLElement, at: number): void {
  timeline.to(element, { opacity: 0.35, duration: 0.25 }, at)
}

export function restore(timeline: gsap.core.Timeline, element: HTMLElement, at: number): void {
  timeline.to(
    element,
    { opacity: 1, scale: 1, boxShadow: 'none', duration: 0.2, clearProps: 'boxShadow' },
    at,
  )
}

export function paint(element: HTMLElement, tone: 'lit' | 'dim' | 'plain', isOrb: boolean): void {
  if (tone === 'lit') {
    gsap.set(element, { scale: isOrb ? 1.15 : 1.04, boxShadow: isOrb ? ORB_LIT : LIT, opacity: 1 })
  } else {
    gsap.set(element, { scale: 1, boxShadow: 'none', opacity: tone === 'dim' ? 0.35 : 1 })
  }
}
