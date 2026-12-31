import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { potOf, projectOf, using, type Case, type Shape } from '../import/fitChecks'
import { preparePot } from '../import/prepare'
import { SHAPES, soup } from '../import/testShapes'
import { normalizeProject } from './defaults'
import { buildMould, buildMouldSolids } from './mould'
import { castPiece } from './piece'
import type { ImportedPot, MeshArrays, MouldType } from './types'

let api: ManifoldApi
const pots = new Map<Shape, ImportedPot>()
beforeAll(async () => {
  api = await loadManifold()
  for (const shape of Object.keys(SHAPES) as Shape[]) pots.set(shape, potOf(api, shape))
})
const projectFor = (shape: Shape, mouldType: MouldType, more?: Case['more']) => projectOf(pots.get(shape)!, mouldType, more)
const volume = ({ positions, indices }: MeshArrays) => using(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices })), (m) => m.volume())

describe('an imported pot', () => {
  it('takes the same plaster as the same pot drawn', () => {
    // The drawn pot's own mesh, exported and read back in.
    for (const mouldType of ['one-piece', 'three-part'] as const) {
      const drawn = normalizeProject({ mouldType, potSource: 'test-cup', shrinkagePercent: 0, mould: { amountsOnWalls: false } })
      const own = buildMould(api, drawn)
      const { pot } = preparePot(api, [soup(hollowed(own.shape))], 'drawn.stl')
      const back = buildMould(api, normalizeProject({ ...drawn, potSource: 'import', imported: pot }))
      own.parts.forEach((p, i) => expect(volume(back.parts[i].plaster) / volume(p.plaster), `${mouldType} ${p.name}`).toBeCloseTo(1, 2))
      expect(back.pieces.map((p) => p.name)).toEqual(own.pieces.map((p) => p.name))
      expect(back.warnings).toEqual([])
      expect(back.sidesMatch).toBe(own.sidesMatch)
    }
  }, 60_000)

  it('scales with shrinkage and its own size', () => {
    const at = (more: object, scalePercent = 100) => using(buildMouldSolids(api, { ...projectFor('vase', 'three-part', { imported: { scalePercent } }), ...more }).shape, (m) => m.volume())
    const plain = at({})
    expect(at({ shrinkagePercent: 10 }) / plain).toBeCloseTo(1 / 0.9 ** 3, 2)
    expect(at({}, 50) / plain).toBeCloseTo(1 / 8, 3)
  })

  it('has its own boards for the two sides of a mug, and warns that they need supports', () => {
    const r = buildMould(api, projectFor('mug', 'three-part', { imported: { turnDegrees: 327 } }))
    expect(r.sidesMatch).toBe(false)
    expect([r.handled, r.hasHandle]).toEqual([false, true])
    expect(r.locking).toBeNull()
    expect(r.warnings.join()).toContain('will need supports')
    expect(buildMould(api, projectFor('vase', 'three-part')).sidesMatch).toBe(true)
  })

  it('shows what locks', () => {
    for (const [shape, mouldType, turnDegrees, parts] of [['jar', 'one-piece', 0, ['one-piece']], ['vase', 'two-part', 0, ['bottom-half', 'top-half']], ['mug', 'three-part', 0, ['side-a', 'side-b']]] as const) {
      const r = buildMould(api, projectFor(shape, mouldType, { imported: { turnDegrees } }))
      expect(r.locking, shape).not.toBeNull()
      expect([...new Set(r.lockedParts)].sort().every((p) => (parts as readonly string[]).includes(p)), `${shape} ${r.lockedParts}`).toBe(true)
      expect(r.warnings.join()).toContain('locks into the mould')
    }
  }, 60_000)

  it('can be shown as the finished pot, with its handle', () => {
    const p = projectFor('mug', 'three-part', { imported: { turnDegrees: 327 } })
    const { piece, slip } = castPiece(api, p, 4, 2, buildMould(api, p).cavity)
    expect(volume(piece)).toBeGreaterThan(60_000)
    expect(volume(piece) + volume(slip!)).toBeGreaterThan(volume(piece) * 2)
    expect(Math.max(...piece.positions.filter((_, i) => i % 3 === 0))).toBeGreaterThan(60)
  }, 60_000)
})

/** The pot with its hollow, as another program would save it. `solid` is the mould's own idea of it. */
function hollowed(solid: MeshArrays): MeshArrays {
  const whole = new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: solid.positions, triVerts: solid.indices }))
  const { max } = whole.boundingBox()
  const well = using(api.Manifold.cylinder(max[2], 12, 12, 64), (m) => m.translate([0, 0, 12]))
  const made = toArrays(using(whole.subtract(well), (m) => m.translate([0, 0, 0])))
  whole.delete()
  well.delete()
  return made
}
