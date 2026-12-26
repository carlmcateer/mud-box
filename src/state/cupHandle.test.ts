import { beforeEach, describe, expect, it } from 'vitest'
import { handlePointsFor, PRESETS } from '../core/defaults'
import { nodesOf } from '../core/pot'
import { useStore } from './store'

const state = () => useStore.getState()
const pot = () => state().project.pot
beforeEach(() => state().newProject())

describe('the handle in the editor', () => {
  it('is off to begin with, and suits the pot when it is turned on', () => {
    expect(pot().handle.enabled).toBe(false)
    state().resizePot({ height: 120 })
    state().setCupHandle({ enabled: true })
    expect(pot().handle.points).toEqual(handlePointsFor(120))
    state().setPot({ points: PRESETS[1].points })
    expect(pot().handle.points).toEqual(handlePointsFor(PRESETS[1].points[PRESETS[1].points.length - 1].height))
  })
  it('keeps its place on the wall when a pot is scaled, once it has been changed', () => {
    state().setCupHandle({ enabled: true })
    state().editCurve('handle', (n) => n.map((q, i) => (i === 2 ? { ...q, x: q.x + 5 } : q)))
    const was = pot().handle.points.map((p) => p.height)
    state().resizePot({ height: 160 })
    pot().handle.points.forEach((p, i) => expect(p.height).toBeCloseTo(was[i] * 2, 3))
    // Drawing the rim higher leaves it where it is.
    const now = pot().handle.points
    state().editCurve('outline', (n) => n.map((q, i) => (i === n.length - 1 ? { ...q, y: q.y + 10 } : q)))
    expect(pot().handle.points).toEqual(now)
  })
  it('has ends that slide on the wall and nowhere else', () => {
    state().setCupHandle({ enabled: true })
    state().pick('handle', [4])
    state().editCurve('handle', (n) => n.map((q, i) => (i === 4 ? { ...q, x: q.x + 30, y: 70 } : q)))
    const end = nodesOf(pot(), 'handle')[4]
    expect(end.y).toBe(70)
    expect(end.x).toBeLessThan(33)
    expect(pot().handle.points[4].out).toBe(0)
  })
  it('keeps at least three points, and forgets what is picked when it is turned off', () => {
    state().setCupHandle({ enabled: true })
    state().pick('handle', [1, 2, 3])
    state().deletePicked()
    expect(pot().handle.points).toHaveLength(5)
    state().pick('handle', [1, 3])
    state().deletePicked()
    expect(pot().handle.points).toHaveLength(3)
    state().pick('handle', [1])
    const on = state().project
    state().setCupHandle({ enabled: false })
    expect(state().picked).toEqual([])
    state().restoreProject(on)
    state().pick('handle', [1])
    state().restoreProject({ ...on, pot: { ...on.pot, handle: { ...on.pot.handle, enabled: false } } })
    expect(state().picked).toEqual([])
  })
})
