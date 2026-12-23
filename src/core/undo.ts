/** Undo history logic, kept apart from the store and the DOM (see src/state/history.ts). */
import type { Project } from './types'

export const HISTORY_LIMIT = 100
export const MERGE_MS = 600

export interface History {
  /** Record a change from `prev` (call after the project changed). */
  record(prev: Project, now: number): void
  /** The next change starts a new step. */
  checkpoint(): void
  setGesture(on: boolean): void
  inGesture(): boolean
  undo(current: Project): Project | null
  redo(current: Project): Project | null
  canUndo(): boolean
  canRedo(): boolean
}

/** The history logic on its own (no store, no DOM), for tests. */
export function createHistory(limit = HISTORY_LIMIT, mergeMs = MERGE_MS): History {
  const past: Project[] = []
  let future: Project[] = []
  let forceNew = true
  let gesture = false
  let lastAt = -Infinity
  return {
    record(prev, now) {
      if (forceNew || (!gesture && now - lastAt > mergeMs)) {
        past.push(prev)
        if (past.length > limit) past.shift()
        forceNew = false
      }
      future = []
      lastAt = now
    },
    checkpoint() {
      forceNew = true
    },
    setGesture(on) {
      gesture = on
      forceNew = true
    },
    inGesture: () => gesture,
    undo(current) {
      const p = past.pop()
      if (!p) return null
      future.push(current)
      forceNew = true
      return p
    },
    redo(current) {
      const p = future.pop()
      if (!p) return null
      past.push(current)
      forceNew = true
      return p
    },
    canUndo: () => past.length > 0,
    canRedo: () => future.length > 0,
  }
}
