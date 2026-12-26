import { beforeEach, describe, expect, it } from 'vitest'
import { capacityOf } from '../core/capacity'
import { startingFrom } from '../core/catalogue'
import { sectionOf } from '../core/defaults'
import { buildProfile } from '../core/profile'
import { useStore } from './store'

const state = () => useStore.getState()
const pot = () => state().project.pot
const shown = () => startingFrom(pot(), state().pieceWall)?.size.id ?? null
beforeEach(() => {
  state().newProject()
  state().setPieceWall(5)
})

describe('starting from the lists', () => {
  it('changes the outline and the handle, and nothing else', () => {
    state().setTexture({ type: 'waves', amplitude: 1.5 })
    state().setMould({ plasterThickness: 25 })
    const was = state().project
    state().pick('outline', [1])
    state().startFrom('mug-straight-standard')
    expect(shown()).toBe('mug-straight-standard')
    expect(pot().handle.enabled).toBe(true)
    expect(state().picked).toEqual([])
    const { points: _, handle: __, ...rest } = pot()
    const { points: ___, handle: ____, ...before } = was.pot
    expect(rest).toEqual(before)
    expect({ ...state().project, pot: null }).toEqual({ ...was, pot: null })
    state().startFrom('bowl-round-cereal')
    expect(pot().handle.enabled).toBe(false)
    state().startFrom('nothing like it')
    expect(shown()).toBe('bowl-round-cereal')
  })
  it('gives each mug the handle for its size, but keeps one of your own', () => {
    state().startFrom('mug-straight-espresso')
    const small = pot().handle
    expect(small.middle.width).toBe(12)
    state().startFrom('mug-rounded-large')
    expect(pot().handle.middle.width).toBe(16)
    state().startFrom('mug-straight-espresso')
    expect(pot().handle).toEqual(small)
    state().setCupHandle({ section: sectionOf('Strap') })
    state().startFrom('mug-straight-extra-large')
    expect(pot().handle.section).toEqual(sectionOf('Strap'))
    expect(pot().handle.middle.width).toBe(12)
    expect(pot().handle.points[4].height).toBeGreaterThan(small.points[4].height * 1.3)
  })
  it('remembers what you were making once the shape is your own, until you open another design', () => {
    state().startFrom('vase-shouldered-medium')
    state().editCurve('outline', (n) => n.map((q, i) => (i === 1 ? { ...q, x: q.x + 4 } : q)))
    expect(shown()).toBeNull()
    expect(state().startKind).toBe('vase')
    state().loadProject(state().project)
    expect(state().startKind).toBeNull()
  })
  it('works out a size for the clay it will have', () => {
    const wide = () => buildProfile(pot().points).maxRadius
    state().startFrom('tumbler-tapered-12-oz')
    const thick = wide()
    state().setPieceWall(3)
    state().startFrom('tumbler-tapered-12-oz')
    expect(wide()).toBeLessThan(thick - 1)
    expect(capacityOf(pot(), 3).usual).toBeCloseTo(354.9, 0)
  })
  it('scales the whole shape, handle and all, to hold what you type', () => {
    state().startFrom('mug-straight-standard')
    const [was, handle] = [buildProfile(pot().points), pot().handle]
    state().resizePot({ holds: 500 })
    const now = buildProfile(pot().points)
    expect(capacityOf(pot(), 5).usual / 500).toBeCloseTo(1, 2)
    expect(now.maxRadius / was.maxRadius).toBeCloseTo(now.height / was.height, 3)
    expect(pot().handle.points[4].height).toBeGreaterThan(handle.points[4].height)
    expect(shown()).toBeNull()
  })
})
