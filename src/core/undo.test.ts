import { describe, expect, it } from 'vitest'
import { createHistory } from './undo'
import type { Project } from './types'

const P = (n: number) => ({ n }) as unknown as Project

describe('undo history', () => {
  it('undoes and redoes separate changes', () => {
    const h = createHistory()
    h.record(P(0), 0) // 0 → 1
    h.record(P(1), 1000) // 1 → 2
    expect(h.undo(P(2))).toEqual(P(1))
    expect(h.undo(P(1))).toEqual(P(0))
    expect(h.canUndo()).toBe(false)
    expect(h.redo(P(0))).toEqual(P(1))
    expect(h.redo(P(1))).toEqual(P(2))
    expect(h.canRedo()).toBe(false)
  })

  it('merges quick changes and whole gestures into one step', () => {
    const h = createHistory()
    h.record(P(0), 0)
    h.record(P(1), 100)
    h.record(P(2), 200)
    expect(h.undo(P(3))).toEqual(P(0))
    expect(h.canUndo()).toBe(false)

    const g = createHistory()
    g.setGesture(true)
    g.record(P(0), 0)
    g.record(P(1), 5000) // slow drag, still one step
    g.setGesture(false)
    g.record(P(2), 5100) // a new step after the gesture
    expect(g.undo(P(3))).toEqual(P(2))
    expect(g.undo(P(2))).toEqual(P(0))
  })

  it('a checkpoint starts a new step', () => {
    const h = createHistory()
    h.record(P(0), 0)
    h.checkpoint()
    h.record(P(1), 10)
    expect(h.undo(P(2))).toEqual(P(1))
  })

  it('a new change after undo clears redo', () => {
    const h = createHistory()
    h.record(P(0), 0)
    h.undo(P(1))
    h.record(P(0), 2000)
    expect(h.canRedo()).toBe(false)
  })

  it('keeps at most the limit', () => {
    const h = createHistory(3)
    for (let i = 0; i < 10; i++) h.record(P(i), i * 1000)
    let n = 0
    let cur = P(10)
    for (let p = h.undo(cur); p; p = h.undo(cur)) {
      cur = p
      n++
    }
    expect(n).toBe(3)
    expect(cur).toEqual(P(7))
  })
})
