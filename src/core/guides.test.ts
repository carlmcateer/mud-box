import { describe, expect, it } from 'vitest'
import { normalizeProject, sanitizeGuides } from './defaults'
import { crossings, followsEdge, guideLine, guidePosition, measureFrom, snapPlace, withoutGuide } from './guides'
import { useStore } from '../state/store'
import type { Guide } from './types'

const refs = { foot: 25, rim: 30, height: 80 }
const guide = (id: string, kind: Guide['kind'], from: string, distance: number, degrees = 0): Guide => ({ id, kind, from, distance, degrees, asDiameter: false })

describe('guides', () => {
  const all = [guide('a', 'height', 'rim', -15), guide('b', 'height', 'a', -10), guide('c', 'radius', 'foot', 4)]
  it('are measured from the table, the edges of the pot or each other', () => {
    expect(all.map((g) => guidePosition(g, all, refs))).toEqual([65, 55, 29])
    // They keep their distance when the pot changes.
    expect(all.map((g) => guidePosition(g, all, { ...refs, height: 100, foot: 20 }))).toEqual([85, 75, 24])
    expect(followsEdge(all[1], all, ['rim'])).toBe(true)
    expect(followsEdge(all[2], all, ['rim'])).toBe(false)
  })

  it('stay put when they are measured from something else, or lose the guide they were measured from', () => {
    expect(measureFrom(all[1], 'base', all, refs)).toMatchObject({ from: 'base', distance: 55 })
    expect(measureFrom(all[0], 'b', all, refs), 'never in a loop').toEqual(all[0])
    expect(withoutGuide('a', all, refs)).toEqual([guide('b', 'height', 'base', 55), all[2]])
  })

  it('lean by the angle set, through the edge of the foot', () => {
    const g = guideLine(guide('d', 'angle', 'foot', 0, 45), [], refs)
    expect(g).toMatchObject({ x: 25, y: 0 })
    expect(crossings([[60, 0], [60, 80]], [g])[0]).toMatchObject({ x: 60, guide: 'd' })
    expect(crossings([[60, 0], [60, 80]], [g])[0].y).toBeCloseTo(35, 9)
  })

  it('load safely, and loops do not hang', () => {
    expect(sanitizeGuides('x')).toEqual([])
    expect(sanitizeGuides([{ kind: 'radius', from: 'nowhere', distance: 1e9 }])[0]).toMatchObject({ from: 'base', distance: 500 })
    const loop = [guide('a', 'height', 'b', 1), guide('b', 'height', 'a', 2)]
    expect(Number.isFinite(guidePosition(loop[0], loop, refs))).toBe(true)
    expect(normalizeProject({}).guides).toEqual([])
  })

  it('are part of the design, but are not saved as picks', () => {
    const s = useStore.getState
    s().newProject()
    const id = s().addGuide({ kind: 'height', from: 'base', distance: 40, degrees: 0, asDiameter: false })!
    expect(s().pickedGuide).toBe(id)
    s().setGuide(id, { distance: 42 })
    expect(s().project.guides[0].distance).toBe(42)
    s().deletePicked()
    expect(s().project.guides).toEqual([])
    s().newProject()
  })
})

describe('snapping', () => {
  const to = { near: 1, grid: 1, guides: [guideLine(guide('h', 'height', 'base', 40.3), [], refs), guideLine(guide('r', 'radius', 'base', 33.3), [], refs)], points: [[20.4, 10.2]] as [number, number][] }
  it('takes a guide first, then another point, then the grid', () => {
    expect(snapPlace(33.9, 40.9, to)).toMatchObject({ x: 33.3, y: 40.3 })
    expect(snapPlace(21, 25.4, to)).toMatchObject({ x: 20.4, y: 25, hints: [{ axis: 'x', at: 20.4 }] })
    expect(snapPlace(50.4, 60.7, to)).toEqual({ x: 50, y: 61, hints: [] })
    expect(snapPlace(50.44, 60.71, { ...to, grid: 0 })).toMatchObject({ x: 50.44, y: 60.71 })
  })
  it('finds where a leaning guide crosses another', () => {
    const lean = guideLine(guide('d', 'angle', 'foot', 0, 45), [], refs)
    const s = snapPlace(65, 40.5, { ...to, guides: [...to.guides, lean] })
    expect(s.x).toBeCloseTo(65.3, 9)
    expect(s.y).toBeCloseTo(40.3, 9)
    const free = snapPlace(45.2, 20.6, { ...to, grid: 0, guides: [lean] })
    expect(free.x - 25).toBeCloseTo(free.y, 9)
  })
})
