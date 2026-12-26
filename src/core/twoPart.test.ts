import type { Manifold } from 'manifold-3d'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { BOX_SIZES, defaultProject, normalizeProject, PRESETS, WELL_PLUG } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, placeInCup, type MouldSolids } from './mould'
import { curveShape } from './curve'
import { packPlates } from './plates'
import type { MeshArrays, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

const base = normalizeProject({ ...defaultProject(), mouldType: 'two-part', mould: { ...defaultProject().mould, airRelease: true, reliefCutCount: 0, amountsOnWalls: false } })
const make = (patch: Partial<Project> = {}, mould: Partial<Project['mould']> = {}) => normalizeProject({ ...base, ...patch, mould: { ...base.mould, ...mould } })
const drawn = (at: [height: number, radius: number][]) => ({ pot: { ...base.pot, points: at.map(([height, radius]) => ({ height, radius, ...curveShape() })) } })
const BALL = drawn(Array.from({ length: 9 }, (_, i): [number, number] => { const q = ((-60 + 15 * i) * Math.PI) / 180; return [50 * (Math.sin(q) + Math.sin(Math.PI / 3)), 50 * Math.cos(q)] }))
const CASES: [string, Project][] = [
  ['the default cup', make()],
  ['a ball', make(BALL)],
  ['a closed bowl', make(drawn([[0, 25], [25, 55], [45, 60], [65, 52]]))],
  ['a straight mug', make(drawn([[0, 36], [8, 40], [92, 40], [96, 40]]))],
  ['a cone', make(drawn([[0, 45], [40, 35], [90, 22]]))],
  ['a bowl that only widens', make({ pot: { ...base.pot, points: PRESETS[2].points } })],
  ['a narrow bottle', make({ pot: { ...base.pot, points: PRESETS[4].points } })],
  ['a low seam', make({ seamHeight: 12 })],
  ['a high seam', make({ seamHeight: 68 })],
  ['an octagon', make({}, { blockShape: 'octagon' })],
  ['a round block', make({}, { blockShape: 'round' })],
  ['relief cuts', make({}, { reliefCutCount: 3 })],
  ['thin plaster', make({}, { plasterThickness: 15 })],
  ['no ledge', make({}, { galleryLedge: 0 })],
  ['a shallow well', make({}, { galleryHeight: 5, sandingAllowance: 1 })],
  ['a small box', make(drawn([[0, 18], [25, 24], [50, 18]]), { boxSize: 'small' })],
  ['a medium round box', make({}, { boxSize: 'medium', blockShape: 'round' })],
  ['upright flutes', make({ pot: { ...base.pot, texture: { ...base.pot.texture, type: 'flutes', footFadeHeight: 0, rimFadeHeight: 0 } } })],
  ['a built-in cup', make({ potSource: 'test-cup' })],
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
    // On the bed, or the roof of a brim ear's recess.
    if (Math.max(p[a + 2], p[b + 2], p[c + 2]) < from) continue
    const u = [0, 1, 2].map((k) => p[b + k] - p[a + k])
    const v = [0, 1, 2].map((k) => p[c + k] - p[a + k])
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const length = Math.hypot(n[0], n[1], n[2])
    if (length > 0.02 && n[2] < 0) worst = Math.max(worst, (Math.asin(-n[2] / length) * 180) / Math.PI)
  }
  return worst
}

describe.each(CASES)('two halves: %s', (name, project) => {
  let s: MouldSolids
  /** The finished plaster, in cup space. */
  let low: Manifold
  let high: Manifold
  const holds = ['a cone', 'a bowl that only widens', 'a narrow bottle', 'a low seam', 'a high seam'].includes(name)
  beforeAll(() => {
    s = buildMouldSolids(api, project)
    ;[low, high] = s.pours.map((p) => placeInCup(p.plaster, p.toCup))
  })
  afterAll(() => {
    low.delete()
    high.delete()
    deleteSolids(s)
  })
  const seam = () => s.seam!

  it('is one valid solid for every piece and part', () => {
    expect(s.pours.map((p) => p.name)).toEqual(['bottom-half', 'top-half'])
    expect([low.genus(), high.genus()]).toEqual([0, 1])
    for (const x of [low, high, ...s.print.map((p) => p.solid), ...s.pours.flatMap((p) => [p.board, ...p.walls])]) {
      expect(x.status()).toBe('NoError')
      expect(pieceCount(x)).toBe(1)
    }
  })

  it('closes without overlaps, round a cavity that is the pot and its slip well', () => {
    expect(overlap(low, high)).toBeLessThan(0.5)
    expect(overlap(low, s.cavity) + overlap(high, s.cavity)).toBeLessThan(1)
    // A core inside the keys, from the foot to the top of the well.
    const reach = Math.max(...(['shape', 'cavity'] as const).map((k) => s[k].boundingBox().max[0]))
    using(api.Manifold.cylinder(s.cavity.boundingBox().max[2], reach + 0.5, reach + 0.5, 96), (core) =>
      using(api.Manifold.difference([core, low, high]), (empty) => expect(Math.abs(empty.volume() - s.cavity.volume()) / s.cavity.volume()).toBeLessThan(0.0005)),
    )
  })

  it('has keys that fit with their gap, and only one way round', () => {
    // Three of the bottom half's stand up and one is hollow, so nothing fits a quarter or half turn on.
    for (const turn of [90, 180, 270]) expect(using(high.rotate([0, 0, turn]), (x) => overlap(x, low))).toBeGreaterThan(20)
    // Raised by more than the gap, and clear of touching: a shift of less than the gap doesn't bind.
    const [above, below] = [low.boundingBox().max[2] - seam(), seam() - high.boundingBox().min[2]]
    expect(above).toBeGreaterThan(0.2)
    expect(Math.abs(above - below)).toBeLessThan(0.01)
    const gap = Math.min(project.mould.keyClearance, 0.2) * 0.6
    for (const by of [[gap, 0], [-gap, 0], [0, gap], [0, -gap]]) expect(moved(high, [by[0], by[1], 0.001], low)).toBeLessThan(0.5)
  })

  it('casts each half on its board, with the plug where the well will be', () => {
    for (const p of s.pours) {
      expect(overlap(p.board, p.poured)).toBeLessThan(0.1)
      for (const w of p.walls) {
        expect(overlap(w, p.board)).toBeLessThan(0.1)
        expect(overlap(w, p.poured)).toBeLessThan(0.1)
      }
    }
    const [, top] = s.pours
    const plug = top.wellPlug!
    expect(overlap(plug, top.poured)).toBeLessThan(0.1)
    // It only touches the socket with its ribs, and stands above the poured plaster so none runs over it.
    const grip = overlap(plug, top.board)
    expect(grip).toBeGreaterThan(0.1)
    expect(grip).toBeLessThan(6)
    expect(plug.boundingBox().max[1] - top.poured.boundingBox().max[1]).toBeGreaterThan(WELL_PLUG.above - 0.01)
    // It sits down on the rim: from there up, only the plug fills the well.
    const rim = s.shape.boundingBox().max[2] - seam()
    expect(Math.abs(top.board.boundingBox().max[1] - rim)).toBeLessThan(0.001)
  })

  it('comes apart after the pour: plug, walls, then plaster off the board', () => {
    const [bottom, top] = s.pours
    for (const by of [1, 5, 30, 80]) expect(moved(top.wellPlug!, [0, by, 0], top.poured)).toBeLessThan(0.1)
    for (const p of [bottom, top]) {
      for (const by of [0.5, 3, 20]) {
        expect(moved(p.walls[0], [-by, 0, 0], p.poured)).toBeLessThan(0.1)
        expect(moved(p.walls[1], [by, 0, 0], p.poured)).toBeLessThan(0.1)
      }
      if (!holds) for (const by of [0.3, 2, 10, 40]) expect(moved(p.poured, [0, by, 0], p.board)).toBeLessThan(2)
    }
  })

  it.runIf(!holds)('lets the pot go once the well is trimmed out: the top lifts off, then the pot lifts out', () => {
    expect(s.release.locking).toBeNull()
    for (const by of [0.3, 2, 10, 40, 150]) {
      expect(moved(high, [0, 0, by], s.shape)).toBeLessThan(2)
      expect(moved(high, [0, 0, by], low)).toBeLessThan(0.5)
      expect(moved(s.shape, [0, 0, by], low)).toBeLessThan(2)
    }
    // Before that the clay in the well holds it.
    if (project.mould.galleryLedge > 0) expect(moved(high, [0, 0, 2], s.cavity)).toBeGreaterThan(20)
  })
  it.runIf(holds)('says which half holds on', () => {
    expect(s.release.locking).not.toBeNull()
  })

  it.runIf(!holds)('prints without supports', () => {
    // A relief cut's roof is a short bridge.
    for (const p of s.print) if (p.kind === 'board' || p.kind === 'well-plug') if (project.mould.reliefCutCount === 0) expect(worstOverhang(toArrays(p.solid)), p.name).toBeLessThan(45.6)
  })
})

describe('two halves', () => {
  it('make the pieces of a kit, with no warnings', () => {
    const r = buildMould(api, make({}, { amountsOnWalls: true }))
    expect(r.warnings).toEqual([])
    expect(r.pieces.map((p) => `${p.name}×${p.count}`)).toEqual(['bottom-half-board×1', 'bottom-half-air-plug×1', 'top-half-board×1', 'top-half-well-plug×1', 'bottom-half-wall×2', 'bottom-half-clip-jaw×2', 'bottom-half-clip-handle×2', 'top-half-wall×2', 'top-half-clip-jaw×2', 'top-half-clip-handle×2'])
    expect(r.pieces.reduce((sum, p) => sum + p.count, 0)).toBe(16)
    expect(packPlates(r.pieces, 256).length).toBeLessThanOrEqual(3)
    expect(packPlates(r.pieces, 180).flatMap((p) => p.items)).toHaveLength(16)
  })
  it('share their walls and clips in a fixed box, whatever the design', () => {
    const kits = [make({}, { boxSize: 'medium' }), make(BALL, { boxSize: 'medium' })].map((p) => buildMouldSolids(api, p))
    for (const s of kits) {
      expect(s.print.filter((p) => p.kind === 'wall').map((p) => [p.name, p.count])).toEqual([['half-wall', 4]])
      const { width, depth } = BOX_SIZES[1]
      for (const p of s.pours) expect([2 * p.foot.halfWidth, p.foot.depth]).toEqual([width, depth])
    }
    const [a, b] = kits.map((s) => s.print.find((p) => p.kind === 'wall')!.solid)
    expect(using(a.subtract(b), (m) => m.volume()) + using(b.subtract(a), (m) => m.volume())).toBeLessThan(0.5)
    kits.forEach(deleteSolids)
  })
  it('say what stops them letting go, and what would help', () => {
    const says = (p: Project) => buildMould(api, p).warnings.join(' ')
    expect(says(make({ seamHeight: 15 }))).toMatch(/gets wider above the seam, so the top half holds on to it\. Move the seam to 45 mm/)
    expect(says(make({ seamHeight: 68 }))).toMatch(/gets narrower below the seam, so the bottom half holds on to it\. Move the seam/)
    expect(says(make({ pot: { ...base.pot, points: PRESETS[3].points } }))).toContain('No level seam will let this shape out')
    expect(says(make({ pot: { ...base.pot, points: PRESETS[2].points } }))).toContain('a one-piece mould suits it')
    expect(says(make(drawn([[0, 36], [8, 40], [92, 40], [96, 40]])))).toContain('nearly straight for')
    expect(says(make({ pot: { ...base.pot, texture: { ...base.pot.texture, type: 'bubbles' } } }))).toContain('The texture holds on to the mould')
    expect(says(make({ pot: { ...base.pot, handle: { ...base.pot.handle, enabled: true } } }))).toContain('A handle can only be cast')
  })
})
