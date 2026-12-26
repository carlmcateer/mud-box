import { beforeEach, describe, expect, it } from 'vitest'
import { mostSeam, seamOf } from '../core/pot'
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

describe('the seam of a mould on a base', () => {
  beforeEach(() => state().setMouldType('three-part'))
  const { mould, pot } = { mould: () => state().project.mould, pot: () => state().project.pot }

  it('brings its air valve and drops the foot fade, and gives both back', () => {
    const was = [mould().airRelease, pot().texture.footFadeHeight]
    expect(was).toEqual([false, 4])
    state().setMould({ footStyle: 'seam' })
    expect([mould().airRelease, pot().texture.footFadeHeight]).toEqual([true, 0])
    state().setMould({ footStyle: 'outside' })
    expect([mould().airRelease, pot().texture.footFadeHeight]).toEqual(was)
    // What you changed stays as it is.
    state().setMould({ footStyle: 'seam' })
    state().setMould({ airRelease: false })
    state().setTexture({ footFadeHeight: 7 })
    state().setMould({ footStyle: 'inset' })
    state().setMould({ footStyle: 'seam' })
    expect(pot().texture.footFadeHeight).toBe(7)
  })
  it('starts a third of the way up, and follows the shape until it is moved', () => {
    state().setMould({ footStyle: 'seam' })
    const height = () => pot().points[pot().points.length - 1].height
    expect(seamOf(state().project)).toBeCloseTo(height() / 3, 0)
    state().resizePot({ height: height() * 1.5 })
    expect(seam()).toBeNull()
    expect(seamOf(state().project)).toBeCloseTo(height() / 3, 0)
    state().setSeamHeight(20)
    state().setMould({ keyDepth: 3 })
    expect(seam()).toBe(20)
  })
  it('stays below a handle', () => {
    state().setMould({ footStyle: 'seam' })
    state().setCupHandle({ enabled: true })
    state().setSeamHeight(60)
    expect(seam()).toBe(mostSeam(state().project))
    expect(seam()).toBeLessThan(20)
  })
  it('goes back to an inset foot and its fades when the mould is reset', () => {
    state().setMould({ footStyle: 'seam' })
    state().setSeamHeight(20)
    state().resetMould()
    expect([mould().footStyle, seam(), pot().texture.footFadeHeight]).toEqual(['inset', null, 4])
  })
})
