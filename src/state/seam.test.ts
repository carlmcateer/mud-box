import { beforeEach, describe, expect, it } from 'vitest'
import { seamOf } from '../core/pot'
import { useStore } from './store'

const state = () => useStore.getState()
const seam = () => state().project.seamHeight
beforeEach(() => {
  state().newProject()
  state().setMouldType('two-part')
})

describe('the seam of a two-part mould', () => {
  it('follows the widest place until it is moved, and again once it is let go', () => {
    const was = seamOf(state().project)
    expect(seam()).toBeNull()
    // The third point is the widest: raise it, and the seam goes with it.
    state().editCurve('outline', (n) => n.map((p, i) => (i === 2 ? { ...p, y: p.y + 6 } : p)))
    expect(seamOf(state().project)).toBeGreaterThan(was + 3)
    state().setSeamHeight(30)
    state().editCurve('outline', (n) => n.map((p, i) => (i === 2 ? { ...p, y: p.y + 4 } : p)))
    expect(seamOf(state().project)).toBe(30)
    state().setSeamHeight(null)
    expect(seamOf(state().project)).toBeGreaterThan(was + 6)
  })
  it('keeps clear of the foot and the rim', () => {
    state().setSeamHeight(2)
    expect(seam()).toBe(10)
    state().setSeamHeight(500)
    expect(seam()).toBe(state().project.pot.points[state().project.pot.points.length - 1].height - 10)
  })
  it('stays as far up a pot that is resized, and starts again with a new shape', () => {
    state().resizePot({ height: 80 })
    state().setSeamHeight(20)
    state().resizePot({ height: 120 })
    expect(seam()).toBeCloseTo(30, 1)
    state().resizePot({ diameter: 90 })
    expect(seam()).toBeCloseTo(30, 1)
    state().startFrom('moon-jar-full-round-small')
    expect(seam()).toBeNull()
    state().setSeamHeight(40)
    state().resetMould()
    expect(seam()).toBeNull()
  })
  it('is kept while another kind of mould is tried', () => {
    state().setSeamHeight(33)
    state().setMouldType('three-part')
    state().setMouldType('two-part')
    expect(seam()).toBe(33)
    expect(state().project.mould.airRelease).toBe(true)
  })
})
