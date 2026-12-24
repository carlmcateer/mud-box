import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { useStore } from '../state/store'
import { defaultProject, normalizeProject, PRESETS } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, placeInCup, type MouldSolids } from './mould'
import { castPot, cupAsPot, firedOutline, FOLDED, recessDepth, resizePoints } from './pot'
import { curveShape, insertNode, moveNodes } from './curve'
import { buildProfile, radiusAt, thin } from './profile'
import type { ControlPoint, MouldType, Project } from './types'

let api: ManifoldApi
const made: MouldSolids[] = []
beforeAll(async () => {
  api = await loadManifold()
})
afterAll(() => made.forEach(deleteSolids))

const at = (...p: [number, number][]): ControlPoint[] => p.map(([height, radius]) => ({ height, radius, ...curveShape() }))
const drawn = (points: ControlPoint[], patch: Partial<Project> = {}): Project => ({ ...defaultProject(), ...patch, pot: { ...defaultProject().pot, points } })
/** Fair to the overhang and draft rules: what a preset is for. */
const suited = (name: string): MouldType[] => (name === 'Tumbler' || name === 'Bowl' ? ['one-piece', 'three-part'] : ['three-part'])

describe('the profile curve', () => {
  it('starts and ends on its end points, and rises, for every preset', () => {
    for (const { points } of PRESETS) {
      const { curve, rises, height } = buildProfile(points)
      const last = points[points.length - 1]
      expect(curve[0]).toEqual([points[0].radius, 0])
      expect(curve[curve.length - 1][0]).toBeCloseTo(last.radius, 9)
      expect(curve[curve.length - 1][1]).toBeCloseTo(last.height, 9)
      expect(height).toBeCloseTo(last.height, 9)
      expect(rises).toBe(true)
    }
  })

  it('is a straight line between two points', () => {
    expect(radiusAt(buildProfile(at([0, 20], [40, 30])), 20)).toBeCloseTo(25, 9)
  })

  it('reports a profile that folds back, and builds nothing', () => {
    const folded = at([0, 30], [90, 40], [0, 50], [60, 40])
    expect(buildProfile(folded).rises).toBe(false)
    expect(() => buildMould(api, drawn(folded))).toThrow(FOLDED)
  })

  it('is thinned for the solid without moving more than the tolerance', () => {
    for (const { points } of PRESETS) {
      const table = buildProfile(points)
      const few = thin(table.curve, 0.02)
      expect(few.length).toBeLessThan(120)
      for (const [r, z] of table.curve) expect(Math.abs(radiusAt({ curve: few }, z) - r)).toBeLessThan(0.06)
    }
  })
})

describe('points', () => {
  it('can be added, moved and deleted in the store, down to two', () => {
    const s = useStore.getState
    s().newProject()
    s().editCurve('outline', (n) => insertNode(n, 50, 30).nodes, [2])
    expect(s().picked).toEqual([2])
    expect(s().project.pot.points[2]).toMatchObject({ height: 30, radius: 50, kind: 'smooth' })
    s().editCurve('outline', (n) => moveNodes(n, [0], -3, 30))
    expect(s().project.pot.points[0]).toMatchObject({ height: 0, radius: 22 })
    s().editCurve('outline', (n) => moveNodes(n, [2], -80, -90))
    expect(s().project.pot.points[2]).toMatchObject({ height: 0, radius: 0.5 })
    s().pick('outline', [0, 1, 2])
    s().deletePicked()
    expect(s().project.pot.points).toHaveLength(2)
    expect(s().project.pot.points[0].height).toBe(0)
    s().pick('outline', [0])
    s().deletePicked()
    expect(s().project.pot.points).toHaveLength(2)
    s().newProject()
  })

  it('give back exactly the size typed, with and without the proportion lock', () => {
    for (const { points } of PRESETS)
      for (const locked of [false, true]) {
        const before = buildProfile(points)
        const tall = buildProfile(resizePoints(points, { height: 97 }, locked))
        expect(tall.height).toBeCloseTo(97, 9)
        expect(tall.maxRadius).toBeCloseTo(before.maxRadius * (locked ? 97 / before.height : 1), 9)
        const wide = buildProfile(resizePoints(points, { diameter: 83 }, locked))
        expect(2 * wide.maxRadius).toBeCloseTo(83, 9)
        expect(wide.height).toBeCloseTo(before.height * (locked ? 83 / 2 / before.maxRadius : 1), 9)
      }
  })
})

describe('a drawn pot', () => {
  it('is what a new design starts with; one saved before keeps its built-in cup', () => {
    expect(normalizeProject(null)).toMatchObject({ potSource: 'profile', shrinkagePercent: 12 })
    expect(normalizeProject({ mouldType: 'one-piece' })).toMatchObject({ potSource: 'test-cup', shrinkagePercent: 0 })
    expect(normalizeProject({ potSource: 'profile', pot: { points: [{ height: 9, radius: 1, kind: 'x', cornerRadius: -4 }, 'x', { height: 900, radius: 20, handleIn: { across: 1 }, handleOut: { across: 1, up: 9e9 } }] } }).pot.points).toEqual([
      { height: 0, radius: 5, ...curveShape(), cornerRadius: 0 },
      { height: 300, radius: 20, ...curveShape(), handleOut: { across: 1, up: 400 } },
    ])
  })

  it.each(PRESETS.flatMap(({ name, points }) => suited(name).flatMap((mouldType) => (['outside', 'inset'] as const).filter((f) => f === 'outside' || mouldType === 'three-part').map((footStyle) => ({ name, points, mouldType, footStyle })))))(
    'makes a sound mould that opens: $name, $mouldType, $footStyle foot',
    ({ points, mouldType, footStyle }) => {
      const base = drawn(points, { mouldType })
      const project = { ...base, mould: { ...base.mould, footStyle } }
      expect(buildMould(api, project).warnings).toEqual([])
      const s = buildMouldSolids(api, project)
      made.push(s)
      const table = buildProfile(points)
      const bb = s.shape.boundingBox()
      expect(bb.max[2]).toBeCloseTo(table.height / 0.88, 2)
      expect(bb.max[0]).toBeCloseTo(table.maxRadius / 0.88, 1)
      const parts = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
      const overlap = (a: (typeof parts)[number], b: (typeof parts)[number]) => {
        const both = a.intersect(b)
        const v = both.volume()
        both.delete()
        return v
      }
      parts.forEach((a, i) => {
        expect(overlap(a, s.cavity)).toBeLessThan(1)
        parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(1))
      })
      // Side A off sideways, or the pot straight up out of a single block.
      for (const d of [0.5, 5, 20]) {
        const pulled = mouldType === 'one-piece' ? s.cavity.translate([0, 0, d]) : parts[0].translate([0, d, 0])
        expect(overlap(pulled, mouldType === 'one-piece' ? parts[0] : s.cavity)).toBeLessThan(1)
        pulled.delete()
      }
      parts.forEach((p) => p.delete())
    },
    20_000,
  )

  it('warns, but still builds, when a one-piece mould would trap it or grip it', () => {
    const warnings = (points: ControlPoint[]) => buildMould(api, drawn(points, { mouldType: 'one-piece' })).warnings
    for (const { name, points } of PRESETS) {
      const trapped = warnings(points).some((w) => w.includes("won't lift out") && w.includes('three-part'))
      expect(trapped, name).toBe(!suited(name).includes('one-piece'))
    }
    expect(warnings(at([0, 38], [80, 40])).join()).toContain('tapers by only 1.4°')
  }, 30_000)

  it('makes sound parts from sharp corners, level ledges and straight walls, textured or not', () => {
    const corner = (height: number, radius: number, kind: ControlPoint['kind'] = 'sharp', cornerRadius = 2): ControlPoint => ({ height, radius, ...curveShape(kind, { cornerRadius }) })
    const stepped = [corner(0, 25), corner(12, 25), corner(12, 32), corner(40, 32, 'rounded', 5), corner(60, 38, 'rounded', 200), corner(80, 38)]
    const shouldered = [corner(0, 30), corner(50, 36), corner(50, 22, 'rounded', 3), corner(80, 22)]
    for (const points of [stepped, shouldered])
      for (const mouldType of ['one-piece', 'three-part', 'five-part'] as const)
        for (const type of ['none', 'waves'] as const) {
          const base = drawn(points, { mouldType })
          const project = normalizeProject({ ...base, pot: { ...base.pot, texture: { ...base.pot.texture, type } } })
          const { warnings } = buildMould(api, project, 0.5)
          expect(warnings.filter((w) => w.includes('valid solid') || w.includes('more than one piece')), `${mouldType} ${type}`).toEqual([])
          expect(warnings.some((w) => w.includes("won't lift out"))).toBe(mouldType === 'one-piece' && points === shouldered)
        }
  }, 60_000)

  it('gets a smaller foot ring, and says so, when the one set will not fit', () => {
    const base = drawn(at([0, 8], [30, 30], [80, 30]))
    const project = { ...base, pot: { ...base.pot, footRing: { enabled: true, points: [{ height: 0, inset: 6, ...curveShape() }, { height: 40, inset: 8, ...curveShape() }] } } }
    expect(recessDepth(castPot(project).recess)).toBeLessThan(40)
    const { warnings } = buildMould(api, project)
    expect(warnings.some((w) => w.includes('foot ring is too big'))).toBe(true)
    expect(warnings.some((w) => w.includes('valid solid') || w.includes('more than one piece'))).toBe(false)
  })

  it('made from a built-in cup follows it closely', () => {
    for (const mouldType of ['three-part', 'one-piece'] as const)
      for (const height of [40, 80, 160]) {
        const cup = normalizeProject({ mouldType, shape: { height, bellyHeight: height * 0.4 }, taperedCup: { height } })
        const [was, now] = [firedOutline(cup), buildProfile(cupAsPot(cup).points)]
        expect(now.rises).toBe(true)
        // Only the cup for moulds with sides has a foot ring.
        expect(cupAsPot(cup).footRing.enabled).toBe(mouldType !== 'one-piece')
        expect(now.height).toBeCloseTo(was.height, 0)
        // From just above the very edge of the foot, where the outline runs flat.
        for (let z = 2; z < was.height; z += 1) expect(Math.abs(radiusAt(now, z) - radiusAt(was, z)), `${mouldType} ${height} at ${z}`).toBeLessThan(0.7)
      }
  })
})
