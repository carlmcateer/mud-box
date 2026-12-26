import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { defaultProject, handlePointsFor, normalizeProject, PRESETS, SEAL } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from './mould'
import type { CupHandle, MouldSettings, PotDesign, Project } from './types'

let api: ManifoldApi
/** The starting cup, or another ready-made shape, with a handle on it. */
const design = (mould: Partial<MouldSettings> = {}, { preset = 0, handle = {}, pot = {}, ...rest }: Partial<Omit<Project, 'pot'>> & { preset?: number; handle?: Partial<CupHandle>; pot?: Partial<PotDesign> } = {}): Project => {
  const d = defaultProject()
  const { points } = PRESETS[preset]
  return normalizeProject({ ...d, ...rest, mould: { ...d.mould, ...mould }, pot: { ...d.pot, points, ...pot, handle: { ...d.pot.handle, points: handlePointsFor(points[points.length - 1].height), enabled: true, ...handle } } })
}
const texture = (type: 'waves' | 'flutes', more = {}) => ({ texture: { ...defaultProject().pot.texture, type, ...more } })

const DESIGNS: [string, () => Project][] = [
  ['the starting cup', () => design()],
  ['outside foot, air release', () => design({ footStyle: 'outside', airRelease: true })],
  ['medium box', () => design({ boxSize: 'medium' })],
  ['large box, outside foot', () => design({ boxSize: 'large', footStyle: 'outside' })],
  ['relief cuts', () => design({ hollowBoards: false })],
  ['end plugs', () => design({ endPlugs: true })],
  ['waves', () => design({}, { pot: texture('waves') })],
  ['flat flutes', () => design({}, { pot: texture('flutes', { fluteCut: 'flat', seamFadeAngle: 0, fluteCount: 12 }) })],
  ['a tumbler', () => design({}, { preset: 1 })],
  ['a bowl', () => design({}, { preset: 2 })],
  ['a bottle', () => design({}, { preset: 4 })],
  ['a thick handle', () => design({}, { handle: { middle: { width: 26, thickness: 18 } } })],
]

const using = <T>(m: Manifold, fn: (m: Manifold) => T): T => {
  try {
    return fn(m)
  } finally {
    m.delete()
  }
}
const overlap = (a: Manifold, b: Manifold) => using(a.intersect(b), (m) => m.volume())
const moved = (m: Manifold, v: [number, number, number], fn: (m: Manifold) => number) => using(m.translate(v), fn)

beforeAll(async () => {
  api = await loadManifold()
})

describe.each(DESIGNS)('a mould with a handle: %s', (_, project) => {
  let s: MouldSolids
  let parts: Manifold[]
  beforeAll(() => {
    s = buildMouldSolids(api, project())
    parts = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
  })
  afterAll(() => {
    deleteSolids(s)
    parts.forEach((m) => m.delete())
  })

  it('is made of valid single pieces', () => {
    expect(s.handled).toBe(true)
    expect(s.print.map((p) => p.name)).toEqual(expect.arrayContaining(['side-a-board', 'side-b-board', 'side-a-handle', 'side-b-handle']))
    for (const m of [...parts, s.shape, s.cavity, ...s.print.map((p) => p.solid), ...s.pours.flatMap((p) => [p.board, ...p.walls, ...(p.cupHandle ? [p.cupHandle] : [])])]) {
      expect(m.status()).toBe('NoError')
      expect(pieceCount(m)).toBe(1)
    }
  })

  it('leaves room in the plaster for the cup and its handle, and for nothing else', () => {
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(1.5)))
    for (const m of parts) expect(overlap(m, s.cavity)).toBeLessThan(1.5)
    // A block round the handle, clear of the keys and the pot's own ends: whatever isn't plaster there is cavity.
    const { min, max } = s.shape.boundingBox()
    const block = api.Manifold.cube([max[0] + 2, 2 * max[1], max[2] - min[2] - 4]).translate([0, -max[1], min[2] + 2])
    using(api.Manifold.difference([block, ...parts]), (empty) => {
      const cup = overlap(block, s.cavity)
      expect(Math.abs(empty.volume() - cup) / cup).toBeLessThan(0.002)
    })
    block.delete()
  })

  it('comes apart round the handle', () => {
    const [a, b, foot] = parts
    const inset = project().mould.footStyle === 'inset'
    for (const d of [0.1, 1, 5, 20]) {
      expect(moved(a, [0, d, 0], (m) => overlap(m, s.cavity) + overlap(m, b) + (inset ? overlap(m, foot) : 0))).toBeLessThan(1.5)
      expect(moved(b, [0, -d, 0], (m) => overlap(m, s.cavity) + overlap(m, a) + (inset ? overlap(m, foot) : 0))).toBeLessThan(1.5)
    }
  })

  it('has keys that fit with their clearance on both sides', () => {
    const { keyClearance } = project().mould
    for (const [mine, other, from] of [[1, 0, 0.001], [0, 1, -50.001]]) {
      const slab = api.Manifold.cube([1000, 50, 1000]).translate([-500, from, -500])
      const bumps = using(slab, (x) => parts[mine].intersect(x))
      expect(pieceCount(bumps)).toBeGreaterThanOrEqual(1)
      const gap = bumps.minGap(parts[other], 2)
      expect(gap).toBeGreaterThan(keyClearance - 0.05)
      expect(gap).toBeLessThan(keyClearance + 0.05)
      bumps.delete()
    }
  })

  it('goes together without clashes, and comes apart again', () => {
    for (const p of s.pours) {
      const all = [p.board, ...(p.cupHandle ? [p.cupHandle] : []), ...p.endPlugs.map((x) => x.solid), ...(p.plug ? [p.plug] : []), ...p.walls, ...p.clips, ...p.handles, p.poured]
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => {
        // Pips hold the half handle and the air plug.
        const rounding = a === p.cupHandle && b === p.poured // over a face of some 3000 mm²
        const pips = a === p.board && (b === p.cupHandle || b === p.plug)
        expect(overlap(a, b)).toBeLessThan(pips || rounding ? 1 : 0.02)
      }))
      if (!p.cupHandle) continue
      const spring = p.foot.seals && !p.foot.shared ? SEAL.height + 0.02 : 0
      const between = (m: Manifold) => using(m.trimByPlane([0, 0, 1], p.foot.zMin + spring), (x) => x.trimByPlane([0, 0, -1], spring - p.foot.zMax))
      const [cast, board] = [using(p.poured.add(p.cupHandle), between), between(p.board)]
      // The walls slide off sideways. Until they are past the board, the ribs that click them on rub along it.
      const ribs = 2 * (project().mould.snapHeight + 0.1) ** 2 * p.floorThickness
      for (const d of [3, 10, 30, 110])
        for (const [wall, way] of [[p.walls[0], -d], [p.walls[1], d]] as const) {
          expect(moved(wall, [way, 0, 0], (m) => overlap(m, cast))).toBeLessThan(0.01)
          expect(moved(wall, [way, 0, 0], (m) => overlap(m, board))).toBeLessThan(d === 110 ? 0.01 : ribs)
        }
      // The board comes off the plaster and the half handle, and that comes out of the plaster.
      for (const d of [0.5, 3, 12]) {
        expect(moved(p.cupHandle, [0, d, 0], (m) => overlap(m, p.board))).toBeLessThan(0.5)
        expect(moved(p.cupHandle, [0, -d, 0], (m) => overlap(m, p.poured))).toBeLessThan(0.5)
      }
      cast.delete()
      board.delete()
    }
  })

  it('closes the plaster in: it meets plastic wherever it is pushed', () => {
    for (const p of s.pours.slice(0, 2)) {
      const pla = api.Manifold.union([p.board, p.cupHandle!, ...p.walls])
      const { min, max } = p.poured.boundingBox()
      const [sx, sy, sz] = max.map((v, i) => v - min[i])
      for (const d of [-0.1, 0.1]) {
        expect(moved(p.poured, [d, 0, 0], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sy * sz * 0.8)
        expect(moved(p.poured, [0, 0, d], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sx * sy * 0.5)
      }
      expect(moved(p.poured, [0, -0.1, 0], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sx * sz * 0.7)
      pla.delete()
    }
  })
})

describe('a handle and the rest of the mould', () => {
  it('leaves the walls of a fixed box as they are', () => {
    const [plain, handled] = [design({ boxSize: 'large' }, { handle: { enabled: false } }), design({ boxSize: 'large' })].map((p) => buildMouldSolids(api, p))
    const wall = (m: MouldSolids) => m.print.filter((p) => p.name.endsWith('wall'))
    expect(wall(handled).map((p) => `${p.name} ${p.count}`)).toEqual(wall(plain).map((p) => `${p.name} ${p.count}`))
    wall(plain).forEach((p, i) => {
      using(p.solid.subtract(wall(handled)[i].solid), (x) => expect(x.volume()).toBeLessThan(0.01))
      using(wall(handled)[i].solid.subtract(p.solid), (x) => expect(x.volume()).toBeLessThan(0.01))
    })
    deleteSolids(plain)
    deleteSolids(handled)
  })

  it('widens the box on its own side only, and needs two kinds of wall', () => {
    const [plain, handled] = [design({}, { handle: { enabled: false } }), design()].map((p) => buildMouldSolids(api, p))
    const box = (m: MouldSolids) => using(placeInCup(m.pours[0].plaster, m.pours[0].toCup), (x) => x.boundingBox())
    expect(box(handled).min[0]).toBeCloseTo(box(plain).min[0], 3)
    expect(box(handled).max[0]).toBeGreaterThan(box(plain).max[0] + 20)
    expect(box(handled).max[1]).toBeCloseTo(box(plain).max[1], 3)
    const walls = handled.print.filter((p) => p.name.startsWith('side') && p.kind === 'wall')
    expect(walls.map((p) => `${p.name} ${p.count}`)).toEqual(['side-wall 2', 'side-handle-wall 2'])
    // Without beads round the pot they are all the same.
    const bare = buildMouldSolids(api, design({ hollowBoards: false }))
    expect(bare.print.filter((p) => p.name.startsWith('side') && p.kind === 'wall').map((p) => p.count)).toEqual([4])
    for (const m of [plain, handled, bare]) deleteSolids(m)
  })

  it('is left out of any other kind of mould, with a warning', () => {
    for (const mouldType of ['one-piece', 'four-part', 'five-part'] as const) {
      const [with_, without] = [true, false].map((enabled) => buildMould(api, { ...design({}, { handle: { enabled }, preset: 1 }), mouldType }, 0.5))
      expect(with_.pieces.map((p) => p.name)).toEqual(without.pieces.map((p) => p.name))
      expect(with_.warnings.filter((w) => !without.warnings.includes(w))).toEqual([expect.stringContaining('three-part mould')])
    }
  })

  it('starts without warnings', () => {
    expect(buildMould(api, design(), 0.5).warnings).toEqual([])
    expect(buildMould(api, design({ blockShape: 'octagon' }), 0.5).warnings).toEqual([expect.stringContaining('box-shaped')])
  })
})
