import type { Manifold } from 'manifold-3d'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { BOX_SIZES, defaultProject, EARS, normalizeProject, PRESETS, SEAL, sideCount } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from './mould'
import { curveShape } from './curve'
import { handleFoot } from './cupHandle'
import { castPot, hasBase, restOf, seamOf } from './pot'
import { packPlates } from './plates'
import { catches, freeTo, restingBase, straightIn } from './seam'
import { sideAngle } from './textures'
import type { MeshArrays, MouldType, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

const base = normalizeProject({ ...defaultProject(), mould: { ...defaultProject().mould, footStyle: 'seam', airRelease: true, amountsOnWalls: false } })
const make = (mouldType: MouldType, patch: Partial<Project> = {}, mould: Partial<Project['mould']> = {}) => normalizeProject({ ...base, mouldType, ...patch, mould: { ...base.mould, ...mould } })
const drawn = (at: [height: number, radius: number][]) => ({ pot: { ...base.pot, points: at.map(([height, radius]) => ({ height, radius, ...curveShape() })) } })
const texture = (patch: object) => ({ pot: { ...base.pot, texture: { ...base.pot.texture, footFadeHeight: 0, ...patch } } })
const spot = { id: 'a', kind: 'point', distanceFromAxis: 33, height: 60, secondDistanceFromAxis: 0, secondHeight: 0, angle: 0, reach: 40, effect: 'fade', strength: 100 }
const handled = { pot: { ...base.pot, handle: { ...base.pot.handle, enabled: true } } }

const CASES: [string, Project][] = [
  ['three-part', make('three-part')],
  ['four-part', make('four-part')],
  ['five-part', make('five-part')],
  ['a low seam', make('three-part', { seamHeight: 10 })],
  ['a seam at the widest place', make('three-part', { seamHeight: 45 })],
  ['a bowl, five-part', make('five-part', { pot: { ...base.pot, points: PRESETS[2].points } })],
  ['a bottle', make('three-part', { pot: { ...base.pot, points: PRESETS[4].points } })],
  ['a waist above the seam', make('four-part', drawn([[0, 25], [25, 40], [55, 28], [80, 36]]))],
  ['an octagon', make('three-part', {}, { blockShape: 'octagon' })],
  ['a round block, four-part', make('four-part', {}, { blockShape: 'round' })],
  ['a round block, five-part', make('five-part', {}, { blockShape: 'round' })],
  ['relief cuts', make('three-part', {}, { hollowBoards: false, reliefCutCount: 3 })],
  ['relief cuts, five-part', make('five-part', {}, { hollowBoards: false, reliefCutCount: 3 })],
  ['end plugs', make('three-part', {}, { endPlugs: true })],
  ['thin plaster', make('three-part', {}, { plasterThickness: 15 })],
  ['a medium box', make('three-part', {}, { boxSize: 'medium' })],
  ['a large box, five-part', make('five-part', {}, { boxSize: 'large' })],
  ['upright flutes', make('three-part', texture({ type: 'flutes' }))],
  ['sides that differ', make('three-part', texture({ type: 'flutes', attractors: [spot] }))],
  ['a handle', make('three-part', handled)],
  ['a handle in a large box', make('three-part', handled, { boxSize: 'large' })],
  ['a built-in cup', make('three-part', { potSource: 'test-cup' })],
]

const using = <T>(m: Manifold, fn: (m: Manifold) => T): T => {
  try {
    return fn(m)
  } finally {
    m.delete()
  }
}
const overlap = (a: Manifold, b: Manifold) => using(a.intersect(b), (m) => m.volume())
const moved = (m: Manifold, by: [number, number, number], against: Manifold) => using(m.translate(by), (x) => overlap(x, against))

/** Steepest downward face that isn't on the bed, degrees past upright. */
function worstOverhang({ positions: p, indices: ix }: MeshArrays, from = 0.7): number {
  let worst = 0
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, c] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < from) continue
    const u = [0, 1, 2].map((k) => p[b + k] - p[a + k])
    const v = [0, 1, 2].map((k) => p[c + k] - p[a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(n[0], n[1], n[2])
    if (length > 0.02 && n[2] < 0) worst = Math.max(worst, (Math.asin(-n[2] / length) * 180) / Math.PI)
  }
  return worst
}

describe.each(CASES)('on a base: %s', (name, project) => {
  const count = sideCount(project.mouldType)
  let s: MouldSolids
  /** The finished plaster, in cup space. */
  let parts: Manifold[]
  let low: Manifold
  beforeAll(() => {
    s = buildMouldSolids(api, project)
    parts = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
    low = parts[count]
  })
  afterAll(() => {
    parts.forEach((p) => p.delete())
    deleteSolids(s)
  })
  // Three sides' parting faces miss the 128 flats of a round pot by about 0.01 mm.
  const slight = count === 3 ? 60 : 1.5

  it('is one valid solid for every piece and part', () => {
    expect(s.pours).toHaveLength(count + 1)
    expect(s.pours[count].name).toBe('base')
    expect(low.genus()).toBe(0)
    for (const x of [...parts, s.cavity, ...s.print.map((p) => p.solid), ...s.pours.flatMap((p) => [p.poured, p.board, ...p.walls])]) {
      expect(x.status()).toBe('NoError')
      expect(pieceCount(x)).toBe(1)
    }
  })

  it('closes without overlaps, round a cavity that is the pot and its slip well', () => {
    parts.forEach((a, i) => {
      expect(overlap(a, s.cavity)).toBeLessThan(slight)
      parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(slight))
    })
    // A core inside every key, from under the foot to the top of the well.
    const pot = castPot(project)
    const box = s.cavity.boundingBox()
    const reach = project.pot.handle.enabled ? pot.wall.outer : Math.max(box.max[1], pot.wall.outer)
    using(api.Manifold.cylinder(box.max[2], reach + 0.5, reach + 0.5, 96), (core) =>
      using(core.intersect(s.cavity), (wanted) =>
        using(api.Manifold.difference([core, ...parts]), (empty) => expect(Math.abs(empty.volume() - wanted.volume()) / wanted.volume()).toBeLessThan(0.002)),
      ),
    )
  })

  it('has keys on the upright seams that hold the base in place, with their gap', () => {
    const up = low.boundingBox().max[2] - s.seam!
    expect(up).toBeGreaterThan(project.mould.plasterThickness < 20 ? 1.5 : 3)
    const gap = Math.min(project.mould.keyClearance, 0.6) * 0.6
    for (const by of [[gap, 0], [-gap, 0], [0, gap], [0, -gap]]) for (const side of parts.slice(0, count)) expect(moved(low, [by[0], by[1], -0.001], side)).toBeLessThan(slight)
    for (const by of [[3, 0], [-3, 0], [0, 3], [0, -3]]) expect(parts.slice(0, count).reduce((sum, side) => sum + moved(low, [by[0], by[1], 0], side), 0)).toBeGreaterThan(3)
    if (name === 'sides that differ') expect(using(low.rotate([0, 0, 180]), (x) => overlap(x, parts[0]) + overlap(x, parts[1]))).toBeGreaterThan(20)
  })

  it('casts each part on its board, inside its walls, and comes out of them', () => {
    for (const p of s.pours) {
      expect(overlap(p.board, p.poured)).toBeLessThan(0.1)
      for (const w of p.walls) {
        expect(overlap(w, p.board)).toBeLessThan(0.1)
        expect(overlap(w, p.poured)).toBeLessThan(0.1)
      }
      // The walls slide off sideways, past the plaster and the board, but for their snap ribs and the bead they spring over.
      expect(moved(p.walls[0], [-3, 0, 0], p.plaster)).toBeLessThan(p.name === 'base' ? 0.5 : 4 * SEAL.height ** 2 * 2 * s.pours[0].foot.halfWidth)
      if (p.cupHandle) continue
      if (p.name !== 'base' || catches(outline(), seamOf(project)).bottom.length === 0) for (const up of [0.5, 5, 40]) expect(moved(p.plaster, [0, up, 0], p.board), `${p.name} up ${up}`).toBeLessThan(2)
    }
  })
  const outline = () => castPot(project).wall.plain.map(([r, z]): [number, number] => [r * (1 - project.shrinkagePercent / 100), z * (1 - project.shrinkagePercent / 100)])

  it('opens: the base straight down, then each side straight out', () => {
    for (const by of [0.5, 3, 25]) for (const other of [s.shape, ...parts.slice(0, count)]) expect(moved(low, [0, 0, -by], other), `down ${by}`).toBeLessThan(slight)
    parts.slice(0, count).forEach((side, i) => {
      const [x, y] = [Math.cos(sideAngle(i, count)), Math.sin(sideAngle(i, count))]
      for (const by of [0.5, 3, 25]) for (const other of [s.shape, ...parts.filter((_, j) => j !== i && j < count)]) expect(moved(side, [x * by, y * by, 0], other), `out ${by}`).toBeLessThan(slight * 1.5)
    })
  })

  it('prints without supports', () => {
    for (const p of s.print) {
      if (!['board', 'wall', 'plug'].includes(p.kind)) continue
      // Relief cuts end in short bridges, a texture has ledges of its own, and the seat for a handle leans 48°, as it always has.
      if (p.name === 'side-board' && !project.mould.hollowBoards) continue
      if (p.kind === 'board' && p.name !== 'base-board' && s.textured) continue
      const most = s.handled && p.kind === 'board' ? 48.5 : 45.1
      // Up to there is the bed, or the roof of a brim ear's recess.
      expect(worstOverhang(toArrays(p.solid), EARS.recess.height + 0.05), p.name).toBeLessThan(most)
    }
  })
})

describe('where a base ends', () => {
  it('is a third of the way up, or lower where the pot would hold on to it or stick', () => {
    expect(restingBase([[25, 0], [40, 90]])).toBeCloseTo(30)
    expect(restingBase([[30, 0], [40, 16], [25, 90]])).toBeCloseTo(16)
    expect(freeTo([[30, 0], [40, 16], [25, 90]])).toBe(16)
    const mug: [number, number][] = [[30, 0], [40, 10], [40, 18], [40, 26], [40, 90]]
    expect(straightIn(mug, restingBase(mug)).bottom).toBeLessThan(15)
  })

  it('stays below the handle, and gives way to an inset foot if there is no room under it', () => {
    const p = make('three-part', { ...handled, seamHeight: 70 })
    expect(seamOf(p)).toBeLessThan(handleFoot(p.pot))
    expect(restOf(p)).toBeLessThanOrEqual(seamOf(p))
    const points = p.pot.handle.points.map((x, i) => (i === 0 ? { ...x, height: 4 } : x))
    const tight = { ...p, pot: { ...p.pot, handle: { ...p.pot.handle, points } } }
    expect(hasBase(tight)).toBe(false)
    const made = buildMould(api, tight, 0.5)
    expect(made.parts.map((x) => x.name)).toContain('foot')
    expect(made.warnings.join()).toContain('too close to the foot')
  })

  it('says so when the base would not come off', () => {
    const says = (p: Project) => buildMould(api, p, 0.5).warnings.join('|')
    expect(says(make('three-part'))).toBe('')
    expect(says(make('three-part', { seamHeight: 65 }))).toMatch(/base holds on to it\. Move the seam down to 4\d/)
    expect(says(make('four-part', drawn([[0, 40], [40, 30], [80, 36]])))).toContain('right from the foot')
    expect(says(make('three-part', { ...drawn([[0, 36], [8, 40], [92, 40], [96, 40]]), seamHeight: 60 }))).toContain('nearly straight for')
    expect(says(make('five-part', texture({ type: 'bubbles' })))).toContain('The texture holds on to the base')
    expect(says(make('three-part', texture({ type: 'flutes' })))).toBe('')
  })
})

/** A side board twice, its walls and clips four times over, and the base's own kit with its air plug. */
const BASE_COUNT = 2 + 4 + 4 + 4 + 1 + 1 + 2 + 2 + 2

describe('a base in a fixed box', () => {
  it('has walls and clips that fit any design in that size', () => {
    const wallsOf = (p: Project) => {
      const s = buildMouldSolids(api, p)
      const got = s.print.filter((x) => ['wall', 'clip', 'handle'].includes(x.kind)).map((x) => [x.name, ...x.solid.boundingBox().max.map((v) => v.toFixed(3)), x.solid.volume().toFixed(1)].join(' '))
      deleteSolids(s)
      return got
    }
    const a = make('three-part', {}, { boxSize: 'large' })
    expect(BOX_SIZES).toHaveLength(3)
    expect(wallsOf({ ...a, seamHeight: 38 })).toEqual(wallsOf({ ...a, ...drawn([[0, 30], [20, 40], [60, 36]]), seamHeight: 12 }))
  }, 30_000)

  it('packs the starting cup on the usual beds', () => {
    const r = buildMould(api, make('three-part'))
    expect(r.pieces.reduce((sum, p) => sum + p.count, 0)).toBe(BASE_COUNT)
    expect([256, 180].map((bed) => packPlates(r.pieces, bed as 256).length)).toEqual([3, 6])
  }, 30_000)
})
