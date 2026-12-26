import { beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { useStore } from '../state/store'
import { defaultFootRing, defaultPot, defaultProject, defaultTexture, normalizeProject, PRESETS, sideCount, SEAL } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from './mould'
import { castPot, fitFootRing, recessDepth } from './pot'
import { curveShape, insertNode, moveNodes } from './curve'
import { buildProfile } from './profile'
import { fromSeam, sideAngle } from './textures'
import type { MouldSettings, MouldType, PotDesign, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

const design = (mouldType: MouldType, pot: Partial<PotDesign> = {}, mould: Partial<MouldSettings> = {}): Project => {
  const d = defaultProject()
  return normalizeProject({ ...d, mouldType, pot: { ...d.pot, ...pot }, mould: { ...d.mould, ...mould } })
}
const volume = (m: Manifold) => {
  const v = m.volume()
  m.delete()
  return v
}
const overlap = (a: Manifold, b: Manifold) => volume(a.intersect(b))
/** The volume `a` shares with `b` once `a` has moved. */
const after = (a: Manifold, by: [number, number, number], b: Manifold) => {
  const moved = a.translate(by)
  const v = overlap(moved, b)
  moved.delete()
  return v
}
const inCup = (s: MouldSolids) => s.pours.map((p) => placeInCup(p.plaster, p.toCup))
const waves = (patch = {}) => ({ texture: { ...defaultTexture(), type: 'waves' as const, seamFadeAngle: 0, ...patch } })
const SIDED = ['four-part', 'five-part'] as const

describe.each(SIDED)('a %s mould', (mouldType) => {
  const count = sideCount(mouldType)
  const cases = [
    { name: 'plain', p: design(mouldType) },
    { name: 'octagon, inset foot', p: design(mouldType, {}, { blockShape: 'octagon', footStyle: 'inset' }) },
    { name: 'round', p: design(mouldType, {}, { blockShape: 'round' }) },
    { name: 'a vase in a fixed box', p: design(mouldType, { points: PRESETS[3].points }, { boxSize: 'large' }) },
    { name: 'waves right to the rim', p: design(mouldType, waves()) },
    { name: 'sides that differ', p: design(mouldType, waves({ attractors: [{ id: 'a', kind: 'point', distanceFromAxis: 33, height: 40, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 40, effect: 'fade', strength: 100 }] })) },
    { name: 'odd settings', p: design(mouldType, {}, { plasterThickness: 20, edgeChamfer: 0, keyDepth: 9, galleryLedge: 0 }) },
  ]

  it.each(cases)('is sound and closes round the pot: $name', ({ p }) => {
    const s = buildMouldSolids(api, p)
    expect(s.pours).toHaveLength(count + 1)
    for (const m of [s.shape, s.cavity, ...s.pours.flatMap((x) => [x.plaster, x.poured, x.board]), ...s.print.map((x) => x.solid)]) {
      expect(m.status()).toBe('NoError')
      expect(pieceCount(m)).toBe(1)
    }
    const parts = inCup(s)
    // A plain pot is made of 128 flats, which don't line up again a third of a turn on: they miss by about 0.01 mm.
    const slight = count === 3 ? 60 : 1
    parts.forEach((a, i) => {
      expect(overlap(a, s.cavity)).toBeLessThan(slight)
      parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(1))
    })
    // Between them the sides leave only the cavity, the foot part and the gaps round the keys.
    const { zMin, zMax, halfWidth } = s.pours[0].foot
    const ringed = api.Manifold.cylinder(zMax - zMin - 2, halfWidth - 6, halfWidth - 6, 96)
    const core = ringed.translate([0, 0, zMin + 1])
    const all = api.Manifold.union([...parts, s.cavity])
    const left = core.subtract(all)
    // An inset foot has a gap all the way up its side as well, as in a three-part mould.
    // The gap round a key is its clearance over its cap, whose area is at most a tenth more than its base's here.
    const { radius, straight, clearance, centres } = s.keys!
    const gaps = count * centres.length * 1.3 * clearance * (Math.PI * radius ** 2 + 2 * radius * straight)
    expect(left.volume()).toBeLessThan((p.mould.footStyle === 'inset' ? 2000 : 100) + gaps)
    for (const m of [ringed, core, all, left, ...parts]) m.delete()
    deleteSolids(s)
  }, 60_000)

  it('casts each side in a kit that holds the plaster and comes apart', () => {
    for (const { p } of cases) {
      const s = buildMouldSolids(api, p)
      const side = s.pours[0]
      const kit = api.Manifold.union([side.board, ...side.walls])
      expect(overlap(side.poured, kit)).toBeLessThan(1)
      expect(overlap(side.board, side.walls[0]) + overlap(side.board, side.walls[1])).toBeLessThan(1)
      // Nothing under the plaster is left open: it only meets the board and the walls.
      for (const x of [0.15, 0.4, 0.7, 0.9].flatMap((k) => [-k, k]))
        for (const z of [side.foot.zMin + 9, (side.foot.zMin + side.foot.zMax) / 2, side.foot.zMax - 9]) {
          const at = x * side.foot.halfWidth
          const low = side.poured.rayCast([at, -300, z], [at, 300, z])[0]
          // The outline is bevelled away here.
          if (!low) continue
          const top = side.board.rayCast([at, low.position[1] + 0.02, z], [at, -300, z])[0]
          expect(low.position[1] - top.position[1], `x ${at.toFixed(1)}, z ${z.toFixed(1)}`).toBeLessThan(0.05)
        }
      // The walls slide off sideways, then the plaster lifts straight off its board.
      // Only their snap ribs rub along the board's edge.
      // The beads round the pot ride over its end, which the walls spring past.
      const within = side.board.trimByPlane([0, 0, 1], side.foot.zMin + SEAL.height + 0.02)
      const between = within.trimByPlane([0, 0, -1], SEAL.height + 0.02 - side.foot.zMax)
      expect(after(side.walls[0], [-3, 0, 0], between)).toBeLessThan(2 * (p.mould.snapHeight + 0.1) ** 2 * side.floorThickness)
      within.delete()
      between.delete()
      for (const up of [0.5, 5, 40]) expect(after(side.plaster, [0, up, 0], side.board)).toBeLessThan(1)
      kit.delete()
      deleteSolids(s)
    }
  }, 60_000)

  it('opens: each side pulls straight out past its neighbours and the pot, keys and all', () => {
    for (const mould of [{}, { keyDepth: 9 }]) {
      const s = buildMouldSolids(api, design(mouldType, {}, mould))
      const parts = inCup(s)
      for (let i = 0; i < count; i++) {
        const [x, y] = [Math.cos(sideAngle(i, count)), Math.sin(sideAngle(i, count))]
        for (const by of [0.5, 2, 20]) for (const other of [s.shape, ...parts.filter((_, j) => j !== i)]) expect(after(parts[i], [x * by, y * by, 0], other)).toBeLessThan(1)
        // Keyed: it can't slide along the pot.
        expect(after(parts[i], [0, 0, 1.5], parts[(i + 1) % count])).toBeGreaterThan(5)
      }
      parts.forEach((m) => m.delete())
      deleteSolids(s)
    }
  }, 60_000)

  it('prints side boards standing on their rims without supports', () => {
    const s = buildMouldSolids(api, design(mouldType))
    const { solid } = s.print[0]
    const mesh = solid.getMesh()
    const v = (i: number) => mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3)
    let hanging = 0
    for (let t = 0; t < mesh.triVerts.length; t += 3) {
      const [a, b, c] = [0, 1, 2].map((k) => v(mesh.triVerts[t + k]))
      const [u, w] = [b, c].map((q) => [q[0] - a[0], q[1] - a[1], q[2] - a[2]])
      const n = [u[1] * w[2] - u[2] * w[1], u[2] * w[0] - u[0] * w[2], u[0] * w[1] - u[1] * w[0]]
      const size = Math.hypot(...n)
      if (size > 0.02 && -n[2] / size > Math.sin((46 * Math.PI) / 180) && Math.min(a[2], b[2], c[2]) > 0.1) hanging += size / 2
    }
    // The ends of the plate's own relief cut are the only ceilings.
    expect(hanging).toBeLessThan(40)
    deleteSolids(s)
  }, 30_000)

  it('shares its walls and clips with a three-part mould in the same box', () => {
    const size = (t: MouldType) => {
      const r = buildMould(api, design(t, {}, { boxSize: 'medium' }))
      return r.pieces.filter((p) => p.name.startsWith('side-') && p.kind !== 'board').map((p) => p.size.map((n) => n.toFixed(2)).join('×'))
    }
    expect(size(mouldType)).toEqual(size('three-part'))
  }, 30_000)

  it('makes every side on one board while they match', () => {
    const boards = (p: Project) => buildMould(api, p, 0.5).pieces.filter((x) => x.kind === 'board').map((x) => `${x.name}×${x.count}`)
    expect(boards(design(mouldType))).toEqual([`side-board×${count}`, 'foot-board×1'])
    expect(boards(design(mouldType, waves({ count: 12 })))).toEqual([`side-board×${count}`, 'foot-board×1'])
    expect(boards(design(mouldType, waves({ attractors: [{ id: 'a', kind: 'point', distanceFromAxis: 33, height: 40, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 40, effect: 'fade', strength: 100 }] })))).toEqual([...['a', 'b', 'c', 'd'].slice(0, count).map((n) => `side-${n}-board×1`), 'foot-board×1'])
  }, 30_000)

  it('lets go of a texture that locks into two sides', () => {
    const locks = (t: MouldType) => buildMould(api, design(t, waves({ amplitude: 1 })), 0.5).locking !== null
    expect(locks('three-part')).toBe(true)
    expect(locks(mouldType)).toBe(false)
  }, 30_000)
})

it('measures from the nearest seam', () => {
  for (const sides of [2, 3, 4]) for (let i = 0; i < sides; i++) {
    expect(fromSeam(sideAngle(i, sides), sides)).toBeCloseTo(180 / sides, 9)
    expect(fromSeam(sideAngle(i, sides) + Math.PI / sides - 0.1, sides)).toBeCloseTo((0.1 * 180) / Math.PI, 6)
  }
})

describe('a texture right up to the rim', () => {
  const tumbler = PRESETS[1].points
  it('lets upright waves out of a one-piece mould', () => {
    for (const amplitude of [1, 2, 3]) {
      const p = design('one-piece', { points: tumbler, ...waves({ amplitude, footFadeHeight: 0 }) })
      const r = buildMould(api, p)
      expect(r.warnings).toEqual([])
      const s = buildMouldSolids(api, p)
      // The rim is one flat plane, and it still has its waves.
      const { min, max } = s.shape.boundingBox()
      const top = s.shape.slice(max[2] - 0.01)
      const radii = top.toPolygons().flat().map(([x, y]) => Math.hypot(x, y))
      expect(Math.max(...radii) - Math.min(...radii)).toBeGreaterThan(1.9 * amplitude)
      expect(min[2]).toBeCloseTo(0, 6)
      top.delete()
      // Pulling the pot out of the plaster never touches it.
      const [plaster] = inCup(s)
      for (const up of [0.5, 5, 40]) expect(after(s.cavity, [0, 0, up], plaster)).toBeLessThan(1)
      plaster.delete()
      deleteSolids(s)
    }
  }, 60_000)

  it('locks once it fades at either end, and says how to fix it', () => {
    for (const fade of [{ rimFadeHeight: 4 }, { footFadeHeight: 4 }]) {
      const r = buildMould(api, design('one-piece', { points: tumbler, ...waves({ footFadeHeight: 0, ...fade }) }))
      expect(r.warnings.join()).toContain('set the foot and rim fades to 0')
    }
  }, 30_000)

  it('starts with fades that suit the kind of mould, and keeps ones you set', () => {
    const s = useStore.getState
    s().newProject()
    const fades = () => [s().project.pot.texture.seamFadeAngle, s().project.pot.texture.footFadeHeight, s().project.pot.texture.rimFadeHeight]
    expect(fades()).toEqual([45, 4, 0])
    s().setMouldType('one-piece')
    expect(fades()).toEqual([45, 0, 0])
    s().setMouldType('five-part')
    expect(fades()).toEqual([0, 4, 0])
    s().setTexture({ seamFadeAngle: 20, footFadeHeight: 7 })
    s().setMouldType('three-part')
    expect(fades()).toEqual([20, 7, 0])
    s().newProject()
  })
})

describe('the foot ring curve', () => {
  const table = buildProfile(PRESETS[0].points)
  it('is on for a new design, and hollows the foot of every kind of mould', () => {
    expect(defaultProject().pot.footRing.enabled).toBe(true)
    for (const mouldType of ['one-piece', 'three-part', 'five-part'] as const)
      for (const enabled of [true, false]) {
        const p = design(mouldType, { points: PRESETS[1].points, footRing: { ...defaultFootRing(), enabled } })
        const s = buildMouldSolids(api, p)
        const under = s.shape.rayCast([0.3, 0.2, -5], [0.3, 0.2, 60])[0].position[2]
        expect(under).toBeCloseTo(enabled ? 3 / 0.88 : 0, 2)
        for (const m of [s.shape, ...s.print.map((x) => x.solid)]) expect(pieceCount(m)).toBe(1)
        expect(s.noRoomForAir).toBe(false)
        const parts = inCup(s)
        for (const part of parts) expect(overlap(part, s.cavity)).toBeLessThan(1)
        // The part with the foot on it pulls straight away.
        const foot = parts[parts.length - 1]
        expect(after(foot, [0, 0, -2], s.shape)).toBeLessThan(1)
        parts.forEach((m) => m.delete())
        deleteSolids(s)
      }
  }, 60_000)

  it('follows the foot when the pot changes', () => {
    const width = (points: PotDesign['points']) => {
      const t = buildProfile(points)
      return t.curve[0][0] - fitFootRing({ ...defaultPot(), points } as PotDesign, t).curve[0][0]
    }
    for (const { points } of PRESETS) expect(width(points)).toBeCloseTo(6, 6)
  })

  it('is kept to what the foot has room for, and never widens on the way up', () => {
    const ring = (...points: { height: number; inset: number }[]) => ({ enabled: true, points: points.map((p) => ({ ...p, ...curveShape() })) })
    const fit = (points: { height: number; inset: number }[]) => fitFootRing({ ...defaultPot(), footRing: ring(...points) }, table)
    const plain = fitFootRing(defaultPot(), table)
    expect(plain).toMatchObject({ cut: false, straightened: false })
    expect(recessDepth(plain.curve)).toBeCloseTo(3, 6)
    const out = fit([{ height: 0, inset: 10 }, { height: 4, inset: 5 }, { height: 6, inset: 12 }])
    expect(out.straightened).toBe(true)
    out.curve.forEach(([r], i, all) => i > 0 && expect(r).toBeLessThanOrEqual(all[i - 1][0]))
    const deep = fit([{ height: 0, inset: 3 }, { height: 40, inset: 4 }])
    expect(deep.cut).toBe(true)
    expect(recessDepth(deep.curve)).toBeLessThanOrEqual(20)
    const warned = buildMould(api, design('three-part', { footRing: ring({ height: 0, inset: 10 }, { height: 4, inset: 5 }, { height: 6, inset: 12 }) }))
    expect(warned.warnings.join()).toContain('widens on the way up')
    expect(warned.locking).toBeNull()
  }, 30_000)

  it('opens designs saved before it had a curve, with the same ring', () => {
    const { footRing: _, ...pot } = defaultPot()
    const open = (old: object) => normalizeProject({ ...defaultProject(), pot: { ...pot, ...old } }).pot.footRing
    expect(open({ footRingDepth: 0, footRingWidth: 6 }).enabled).toBe(false)
    const ring = open({ footRingDepth: 5, footRingWidth: 8 })
    expect(ring.points[0]).toMatchObject({ height: 0, inset: 8 })
    expect(ring.points[1].height).toBe(5)
    const p = design('four-part', { footRing: { enabled: false, points: [{ height: 0, inset: 4, ...curveShape() }, { height: 2, inset: 9, ...curveShape('sharp') }] } })
    expect(normalizeProject(JSON.parse(JSON.stringify(p)))).toEqual(p)
  })

  it('is edited like the outline', () => {
    const s = useStore.getState
    s().newProject()
    const points = () => s().project.pot.footRing.points
    // It is moved from the axis, and kept from the edge of the foot.
    s().editCurve('ring', (n) => moveNodes(n, [1], -1, 2))
    expect(points()[1]).toMatchObject({ height: 5, inset: 8 })
    s().editCurve('ring', (n) => moveNodes(n, [0], 1, 5))
    expect(points()[0]).toMatchObject({ height: 0, inset: 5 })
    s().editCurve('ring', (n) => insertNode(n, 15.5, 4).nodes, [2])
    expect(points()).toHaveLength(4)
    expect(points()[2]).toMatchObject({ height: 4, inset: 9.5 })
    expect(s()).toMatchObject({ pickedCurve: 'ring', picked: [2] })
    s().deletePicked()
    expect(points()).toHaveLength(3)
    s().pick('ring', [1])
    s().pick('outline', [0])
    expect(s()).toMatchObject({ pickedCurve: 'outline', picked: [0] })
    s().newProject()
  })
})

it('casts a pot whose texture runs to the rim with the slip well outside it', () => {
  for (const galleryLedge of [0, 4]) {
    const p = design('three-part', { texture: { ...defaultTexture(), type: 'waves', amplitude: 3 } }, { galleryLedge })
    expect(castPot(p).wall.rim).toBeGreaterThan(30 / 0.88 + 3)
    const s = buildMouldSolids(api, p)
    expect(s.cavity.status()).toBe('NoError')
    expect(pieceCount(s.cavity)).toBe(1)
    expect(volume(s.shape.subtract(s.cavity))).toBeLessThan(1)
    deleteSolids(s)
  }
}, 30_000)

describe('small and awkward designs', () => {
  const thin = [0, 30, 60].map((height) => ({ height, radius: 14, ...curveShape() }))
  it.each(['three-part', 'four-part', 'five-part'] as const)('make a foot board in one piece: %s', (mouldType) => {
    for (const plasterThickness of [15, 17, 20, 25]) expect(buildMould(api, design(mouldType, { points: thin }, { footStyle: 'outside', plasterThickness }), 0.5).warnings.join()).not.toContain('more than one piece')
  })

  it('keep their raised keys, however big the clearance', () => {
    for (const mouldType of ['three-part', 'four-part', 'five-part'] as const) {
      const s = buildMouldSolids(api, normalizeProject(design(mouldType, {}, { keyRadius: 4, keyClearance: 1.4 })))
      expect(s.keys!.depth - s.keys!.clearance).toBeGreaterThanOrEqual(s.keys!.depth / 2 - 1e-9)
      expect(s.keys!.clearance).toBeGreaterThan(0)
      deleteSolids(s)
    }
  })
})
