import { useSyncExternalStore } from 'react'
import type { MarketId } from '../lib/model/markets.ts'
import { MARKETS } from '../lib/model/markets.ts'
import type { Position, WeekRef } from '../types.ts'

/** The ticket being built. Kept apart from saved data because it changes on every keystroke. */
export interface SlipLeg extends WeekRef {
  playerId: string
  playerName: string
  position: Position
  teamAbbreviation: string
  opponentAbbreviation: string
  eventId: string
  kickoff: string
  market: MarketId
  line: number
  /** Our projection when added, so the chance can follow the line. */
  mean: number
}

const KEY = 'coco-bongo:slip'
const listeners = new Set<() => void>()

function readSlip(): SlipLeg[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(saved) ? (saved as SlipLeg[]).filter((leg) => leg.market in MARKETS && leg.mean > 0) : []
  } catch {
    return []
  }
}

let slip = readSlip()

export function setSlip(change: (legs: SlipLeg[]) => SlipLeg[]): void {
  slip = change(slip)
  try {
    localStorage.setItem(KEY, JSON.stringify(slip))
  } catch {
    // A full disk only costs the unsaved draft surviving a reload.
  }
  listeners.forEach((listener) => listener())
}

export function useSlip(): SlipLeg[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => slip,
  )
}

export const isSameLeg = (first: Pick<SlipLeg, 'playerId' | 'eventId' | 'market'>, second: Pick<SlipLeg, 'playerId' | 'eventId' | 'market'>) =>
  first.playerId === second.playerId && first.eventId === second.eventId && first.market === second.market

/** Adds the leg, moves it to a different line, or removes it when the same line is chosen again. */
export function toggleSlipLeg(leg: SlipLeg): void {
  setSlip((legs) => {
    const existing = legs.find((other) => isSameLeg(other, leg))
    if (!existing) return [...legs, leg]
    if (existing.line === leg.line) return legs.filter((other) => other !== existing)
    return legs.map((other) => (other === existing ? { ...other, line: leg.line } : other))
  })
}

/** Games the group has decided to skip this week. */
const BOXED_KEY = 'coco-bongo:boxed'
let boxed: readonly string[] = (() => {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(BOXED_KEY) ?? '[]')
    return Array.isArray(saved) ? saved.filter((id) => typeof id === 'string') : []
  } catch {
    return []
  }
})()

export function setBoxed(change: (gameIds: readonly string[]) => readonly string[]): void {
  boxed = change(boxed)
  try {
    localStorage.setItem(BOXED_KEY, JSON.stringify(boxed))
  } catch {
    // Same as above: only the draft is lost.
  }
  listeners.forEach((listener) => listener())
}

export function useBoxed(): readonly string[] {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => boxed,
  )
}
