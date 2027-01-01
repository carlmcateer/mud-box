import { readFileSync } from 'node:fs'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { AIR, BOX_SIZES, CLIP, defaultProject, EARS, FOOT, MIN_DRAFT, normalizeProject, PRY, RAIL, SEAL, SEAM, SEAT } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, keyGeometry, pieceCount, placeInCup, reliefCutPositions, type MouldSolids } from './mould'
import { blockOutline, type Footprint } from './casting'
import { footDisc, minDraft, taperedProfile } from './shape'
import type { MeshArrays, Project } from './types'

let api: ManifoldApi
let solids: MouldSolids
let onePiece: MouldSolids
let insetFoot: MouldSolids
/** The other block shapes, by mould type and shape. */
const shaped = new Map<string, MouldSolids>()
const SHAPED = (['octagon', 'round'] as const).flatMap((shape) => (['three-part', 'one-piece'] as const).map((type) => ({ shape, type, key: `${type}, ${shape}` })))
/** A three-part mould's finished plaster, put together round the cup: side A, side B, foot. */
const plaster = new Map<MouldSolids, Manifold[]>()
/** The built-in cups at the size they are cast, so the numbers below are the mould's own. */
const base = defaultProject()
/** With an air valve on the foot, which a mould with sides doesn't start with, and bare walls (amounts.test.ts covers the letters). */
const project = { ...base, potSource: 'test-cup' as const, shrinkagePercent: 0, mould: { ...base.mould, airRelease: true, footStyle: 'outside' as const, amountsOnWalls: false } }
const { boxWallThickness: w, boxFloorThickness: f, keyClearance: c, clipClearance: k, reliefSkin, edgeChamfer, sandingAllowance } = project.mould
const h = project.shape.height

beforeAll(async () => {
  api = await loadManifold()
  solids = buildMouldSolids(api, project)
  onePiece = buildMouldSolids(api, { ...project, mouldType: 'one-piece' })
  insetFoot = buildMouldSolids(api, { ...project, mould: { ...project.mould, footStyle: 'inset' } })
  for (const { shape, type, key } of SHAPED) shaped.set(key, buildMouldSolids(api, { ...project, mouldType: type, mould: { ...project.mould, blockShape: shape } }))
  for (const s of [solids, insetFoot]) plaster.set(s, s.pours.map((p) => placeInCup(p.plaster, p.toCup)))
})
afterAll(() => {
  deleteSolids(solids)
  deleteSolids(onePiece)
  deleteSolids(insetFoot)
  for (const s of shaped.values()) deleteSolids(s)
  for (const parts of plaster.values()) for (const m of parts) m.delete()
})

/** Something the walls slide past, less what their ends spring clear of: the beads round the pot ride over it. */
const sprung = (s: MouldSolids['pours'][number], m: Manifold) => {
  const by = s.foot.seals && !s.foot.shared ? SEAL.height + 0.02 : 0
  return using(m.trimByPlane([0, 0, 1], s.foot.zMin + by), (x) => x.trimByPlane([0, 0, -1], by - s.foot.zMax))
}

/** Area of the bevelled block's outline, `inset` in from its sides, by the shoelace formula. */
const outlineArea = (foot: Footprint, inset: number, square: boolean) => {
  const q = blockOutline(foot, edgeChamfer, inset, square)
  return Math.abs(q.reduce((sum, [x, z], i) => sum + x * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * z, 0)) / 2
}
/** Volume of one finished pour's block, piece included. The area is quadratic in height across a bevel, so Simpson is exact. */
const bevelledVolume = (foot: Footprint) => {
  const e = edgeChamfer
  const bevel = (square: boolean) => {
    // With square ends the section between isn't an offset outline, so take the mean of its ends (close enough).
    const [a0, a1] = [outlineArea(foot, 0, false), outlineArea(foot, e, square)]
    return square ? (e * (a0 + a1)) / 2 : (e / 6) * (a0 + 4 * outlineArea(foot, e / 2, false) + a1)
  }
  return outlineArea(foot, 0, false) * (foot.depth - 2 * e) + bevel(foot.squareEnds) + bevel(false)
}
/** Runs fn on a temporary manifold and frees it. */
const using = <T>(m: Manifold, fn: (m: Manifold) => T): T => {
  try {
    return fn(m)
  } finally {
    m.delete()
  }
}
const overlap = (a: Manifold, b: Manifold) => using(a.intersect(b), (m) => m.volume())
const moved = (m: Manifold, v: [number, number, number], fn: (m: Manifold) => number) => using(m.translate(v), fn)

/** Largest angle (degrees past vertical) of any downward-facing triangle that is not on the bed or skipped. */
function worstOverhang({ positions: p, indices: ix }: MeshArrays, skip: (x: number) => boolean = () => false): number {
  let worst = 0
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, cc] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
    if (Math.max(p[a + 2], p[b + 2], p[cc + 2]) < 0.01) continue // on the bed
    if ([a, b, cc].every((q) => Math.abs(p[q + 2] - EARS.recess.height) < 1e-3)) continue // the roof of a brim ear's recess, a ledge 0.6 mm deep
    if (skip((p[a] + p[b] + p[cc]) / 3)) continue
    const u = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]]
    const v = [p[cc] - p[a], p[cc + 1] - p[a + 1], p[cc + 2] - p[a + 2]]
    const n = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]]
    const len = Math.hypot(n[0], n[1], n[2])
    if (len < 1e-9) continue
    const nz = n[2] / len
    if (nz < 0) worst = Math.max(worst, (Math.asin(-nz) * 180) / Math.PI)
  }
  return worst
}

describe.each([
  ['outside', () => solids],
  ['inset', () => insetFoot],
] as const)('three-part plaster, %s foot', (style, get) => {
  const parts = () => plaster.get(get())!

  it('is three valid solids with no holes through them', () => {
    expect(get().pours.map((p) => p.name)).toEqual(['side-a', 'side-b', 'foot'])
    for (const m of parts()) {
      expect(m.status()).toBe('NoError')
      expect(m.genus()).toBe(0)
      expect(pieceCount(m)).toBe(1)
    }
  })

  it('goes together without overlaps', () => {
    parts().forEach((a, i) => parts().slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(1)))
    for (const m of parts()) expect(overlap(m, get().cavity)).toBeLessThan(1)
  })

  it('fills the block with the cavity, less only the clearances', () => {
    const filled = using(api.Manifold.union([...parts(), get().cavity]), (m) => m.volume())
    // An inset foot is inside the sides' own block.
    const whole = get().pours.slice(0, style === 'inset' ? 2 : 3).reduce((sum, p) => sum + bevelledVolume(p.foot), 0)
    expect(Math.abs(filled - whole) / whole).toBeLessThan(0.005)
  })

  it('leaves a cavity that matches the cup, its foot ring and the slip well', () => {
    // The middle of the mould: clear of the keys and the bevels, with the disc and the well inside it.
    const r = get().pours[0].foot.halfWidth - project.mould.keyInset - project.mould.keyRadius - 0.1
    const top = get().pours[0].foot.zMax
    const middle = api.Manifold.cube([2 * r, 2 * r, top + 10]).translate([-r, -r, -10])
    const empty = api.Manifold.difference([middle, ...parts()])
    // Besides the cavity, only the clearance round the foot part's disc is empty.
    const frustum = ([[r0, z0], [r1, z1]]: [number, number][]) => (Math.PI / 3) * (z1 - z0) * (r0 * r0 + r0 * r1 + r1 * r1)
    const side = (gap: number): [number, number][] => (style === 'outside' ? footDisc(project.shape, gap) : [[project.shape.footDiameter / 2 - gap, -10], [project.shape.footDiameter / 2 - gap, 0]])
    const clearance = frustum(side(0)) - frustum(side(FOOT.discGap))
    // And the line the walls' beads leave across one end of each side.
    const lines = get().pours.slice(0, 2).reduce((sum, s) => sum + (Math.PI * Math.max(...s.foot.seals!) * SEAL.height ** 2), 0)
    expect(Math.abs(empty.volume() - get().cavity.volume() - clearance)).toBeLessThan(lines + 5)
    expect(overlap(empty, get().cavity) / get().cavity.volume()).toBeGreaterThan(0.9999)
    middle.delete()
    empty.delete()
  })

  it('registers: each key bump sits in its hollow with the set clearance all round', () => {
    // Side B's keys reach into side A at y > 0, and side A's into side B at y < 0.
    for (const [mine, other, from] of [[1, 0, 0.001], [0, 1, -50.001]]) {
      const slab = api.Manifold.cube([1000, 50, 1000]).translate([-500, from, -500])
      const bumps = parts()[mine].intersect(slab)
      expect(pieceCount(bumps)).toBe(2)
      const gap = bumps.minGap(parts()[other], 2)
      expect(gap).toBeGreaterThan(c - 0.05)
      expect(gap).toBeLessThan(c + 0.05)
      // Seen face on, they are on the right of the side they belong to.
      const bb = bumps.boundingBox()
      expect(mine === 0 ? bb.min[0] : -bb.max[0]).toBeGreaterThan(0)
      slab.delete()
      bumps.delete()
    }
  })

  it('has two sides that are the same piece, turned half round', () => {
    const [a, b] = parts()
    const turned = a.rotate([0, 0, 180])
    expect(using(turned.subtract(b), (m) => m.volume())).toBeLessThan(0.1)
    expect(using(b.subtract(turned), (m) => m.volume())).toBeLessThan(0.1)
    turned.delete()
  })

  it('forms a foot ring, with the foot part centred in the sides by its disc', () => {
    const { footDiameter, footRingDepth, footRingWidth } = project.shape
    const under = (x: number) => get().shape.rayCast([x, 0.01, -1], [x, 0.01, 200])[0].position[2]
    expect(under(0)).toBeCloseTo(footRingDepth, 3)
    expect(under(footDiameter / 2 - footRingWidth + 0.3)).toBeCloseTo(0, 3)
    expect(under(footDiameter / 2 - 0.3)).toBeCloseTo(0, 3)
    const sides = api.Manifold.union(parts()[0], parts()[1])
    const d = FOOT.discGap + 0.1
    for (const v of [[d, 0, 0], [-d, 0, 0], [0, d, 0], [0, -d, 0]] as [number, number, number][])
      expect(moved(parts()[2], v, (m) => overlap(m, sides))).toBeGreaterThan(1)
    sides.delete()
  })

  it('opens without dragging on the cast', () => {
    const [a, b, foot] = parts()
    const stays = api.Manifold.union([a, b, get().cavity])
    for (const d of [0.1, 1, 5, 20, 60]) {
      // Outside: the foot comes straight down, then the sides part. Inset: the sides part round it, then it comes down.
      if (style === 'outside') expect(moved(foot, [0, 0, -d], (m) => overlap(m, stays))).toBeLessThan(1)
      else {
        expect(moved(a, [0, d, 0], (m) => overlap(m, foot))).toBeLessThan(1)
        expect(moved(b, [0, -d, 0], (m) => overlap(m, foot))).toBeLessThan(1)
        expect(moved(foot, [0, 0, -d], (m) => overlap(m, get().cavity))).toBeLessThan(1)
      }
      expect(moved(a, [0, d, 0], (m) => overlap(m, get().cavity) + overlap(m, b))).toBeLessThan(1)
      expect(moved(b, [0, -d, 0], (m) => overlap(m, get().cavity) + overlap(m, a))).toBeLessThan(1)
    }
    // Closed sides hold an inset foot up and down, and it ends level with them.
    if (style === 'inset') {
      for (const d of [-0.5, 0.5]) expect(moved(foot, [0, 0, d], (m) => overlap(m, stays))).toBeGreaterThan(10)
      expect(foot.boundingBox().min[2]).toBeCloseTo(a.boundingBox().min[2], 3)
    }
    stays.delete()
  })

  it('has a slip well with a flat ledge round the rim, open at the top', () => {
    const { galleryHeight, galleryLedge } = project.mould
    const rim = project.shape.rimDiameter / 2
    expect(get().cavity.boundingBox().max[2]).toBeCloseTo(h + galleryHeight, 3)
    // Down onto the ledge, just inside its outer edge; and nothing above the cup.
    const down = (x: number) => parts()[0].rayCast([x, 0.01, h + galleryHeight + 1], [x, 0.01, -50])[0].position[2]
    expect(down(rim + 0.3)).toBeCloseTo(h, 3)
    expect(down(rim + galleryLedge - 0.3)).toBeCloseTo(h, 3)
    expect(get().shape.boundingBox().max[2]).toBeCloseTo(h, 3)
  })
})

describe.each([
  ['three-part', () => solids],
  ['three-part, inset foot', () => insetFoot],
  ['one-piece', () => onePiece],
  ...SHAPED.map(({ key }) => [key, () => shaped.get(key)!] as const),
] as const)('PLA pieces, %s mould', (type, get) => {
  /** Checks that measure the box's own faces; 'block shapes' covers the others. */
  const boxIt = it.skipIf(shaped.has(type) || SHAPED.some((s) => s.key === type))
  it('are each one valid solid', () => {
    const mould = get()
    // A clip jaw has a tunnel for its handle, a board with an air valve has its bore, and a hollow one its two finger holes.
    // Nothing else has a hole. Those between the tabs of brim ears don't count, so a printed piece is cut just above them.
    const all: [Manifold, number][] = [
      ...mould.pours.flatMap((s): [Manifold, number][] => [[s.board, s.plug ? 1 : s.grips ? 2 : 0], ...[...(s.plug ? [s.plug] : []), ...s.walls, ...s.handles, s.plaster, s.poured].map((x): [Manifold, number] => [x, 0]), ...s.clips.map((x): [Manifold, number] => [x, 1])]),
      ...mould.print.map((p): [Manifold, number] => [p.solid, p.kind === 'clip' || (p.kind === 'board' && !p.name.startsWith('side')) ? 1 : p.kind === 'board' ? 2 : 0]),
    ]
    const eared = new Set(mould.print.map((p) => p.solid))
    for (const [x, genus] of all) {
      expect(x.status()).toBe('NoError')
      expect(pieceCount(x)).toBe(1)
      const bare = eared.has(x) ? x.trimByPlane([0, 0, 1], EARS.thickness + 0.01) : x
      expect(bare.genus()).toBe(genus)
      if (bare !== x) bare.delete()
    }
  })

  it('fit together with no clashes, and leave the plaster clear', () => {
    for (const s of get().pours) {
      const all = [s.board, ...(s.plug ? [s.plug] : []), ...s.walls, ...s.clips, ...s.handles, s.poured]
      // The plug's pips press lightly into its channel.
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(a === s.board && b === s.plug ? 1 : 0.01)))
    }
  })

  boxIt('close every side of the poured plaster except the open top', () => {
    for (const s of get().pours) {
      // Nudge the plaster each way: it must run into PLA across most of that face. Upwards it is free to rise only
      // once the walls are off, because they hook over the chamfer.
      const pla = api.Manifold.union([s.board, ...s.walls])
      const bb = s.poured.boundingBox()
      const [sx, sy, sz] = bb.max.map((v, i) => v - bb.min[i])
      for (const d of [-0.1, 0.1]) {
        expect(moved(s.poured, [d, 0, 0], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sy * sz * 0.8)
        expect(moved(s.poured, [0, 0, d], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sx * sy * (s.foot.squareEnds ? 0.5 : 0.8))
      }
      pla.delete()
    }
  })

  boxIt('bevel every outside edge of the plaster, bar the ends of the seam', () => {
    const mould = get()
    const e = edgeChamfer
    for (const s of mould.pours) {
      const { halfWidth, zMin, zMax, depth, squareEnds } = s.foot
      const zMid = (zMin + zMax) / 2
      const solid = (x: number, y: number, z: number) => {
        const probe = api.Manifold.cube([0.1, 0.1, 0.1], true).translate([x, y, z])
        const v = overlap(probe, s.plaster) / 0.001
        probe.delete()
        return v
      }
      // Points just outside and just inside the middle of each bevel, whose face crosses both sides e/2 in.
      const [out, inn] = [e / 2 - 0.3, e / 2 + 0.3]
      const yMid = depth / 2
      let edges: ((d: number) => [number, number, number])[] = [-1, 1].flatMap((sx) => {
        const x = (d: number) => sx * (halfWidth - d)
        return [
          (d: number): [number, number, number] => [x(d), yMid, zMin + d],
          (d: number): [number, number, number] => [x(d), yMid, zMax - d],
          (d: number): [number, number, number] => [x(d), d, zMid],
          (d: number): [number, number, number] => [x(d), depth - d, zMid],
        ]
      })
      // Clear of the well and the socket, which run out at a side's ends.
      const xEnd = halfWidth - 12
      edges.push((d) => [0, depth - d, zMin + d], (d) => [0, depth - d, zMax - d])
      // A round foot has no corners, and stays square where it meets the pot.
      if (s.foot.round) edges = [(d) => [halfWidth - d, depth - d, 0], (d) => [0, depth - d, zMin + d]]
      else if (!squareEnds) edges.push((d) => [0, d, zMin + d], (d) => [0, d, zMax - d])
      else for (const z of [zMin + 0.1, zMax - 0.1]) expect(solid(xEnd - 5, 0.1, z)).toBeGreaterThan(0.99)
      for (const at of edges) {
        expect(solid(...at(out))).toBeLessThan(0.01)
        expect(solid(...at(inn))).toBeGreaterThan(0.99)
      }
    }
  })

  boxIt('chamfer the plaster at 45° and add a straight collar to sand off', () => {
    const mould = get()
    for (const s of mould.pours) {
      const { halfWidth, zMin, zMax, depth } = s.foot
      const at = (y: number, m: Manifold) => {
        const slab = api.Manifold.cube([1000, 0.002, 1000]).translate([-500, y - 0.001, -500])
        const cut = m.intersect(slab)
        const bb = cut.boundingBox()
        slab.delete()
        cut.delete()
        return [bb.max[0] - bb.min[0], bb.max[2] - bb.min[2]]
      }
      const [a, b] = [2 * halfWidth, zMax - zMin]
      for (const [y, inset] of [[depth - edgeChamfer - 1, 0], [depth - edgeChamfer / 2, edgeChamfer / 2], [depth + 1, edgeChamfer], [depth + sandingAllowance - 0.01, edgeChamfer]]) {
        const [x, z] = at(y, s.poured)
        expect(x).toBeCloseTo(a - 2 * inset, 1)
        expect(z).toBeCloseTo(b - 2 * inset, 1)
      }
      // Sanded back, the part ends exactly at the chamfer's top edge.
      expect(s.plaster.boundingBox().max[1]).toBeCloseTo(depth, 3)
    }
  })

  boxIt('walls have the set thickness all the way up, and stand from the plate to the top of the poured plaster', () => {
    for (const s of get().pours) {
      const { halfWidth, zMin, zMax, depth } = s.foot
      const wall = s.walls[0]
      const bb = wall.boundingBox()
      expect(bb.min[1]).toBeCloseTo(-s.floorThickness, 3)
      expect(bb.max[1]).toBeCloseTo(depth + sandingAllowance, 3)
      // Without a bevel at the board, the wall is thicker there to hold the groove, and the rails stand clear of that.
      const stout = s.foot.round ? SEAT.bead + SEAT.behind - w : 0
      expect(bb.max[2] - bb.min[2]).toBeCloseTo(zMax - zMin + 2 * (w + stout) + 2 * RAIL.length, 3)
      const zMid = (zMin + zMax) / 2
      const across = (y: number) => {
        const xs = wall.rayCast([-halfWidth - 20, y, zMid], [0, y, zMid]).map((hit) => hit.position[0])
        return Math.max(...xs) - Math.min(...xs)
      }
      expect(across(10)).toBeCloseTo(w, 3)
      expect(across(depth + sandingAllowance - 0.5)).toBeCloseTo(w, 3)
      // On the 45° lean the horizontal width is √2 times the thickness.
      expect(across(depth - edgeChamfer / 2) / Math.SQRT2).toBeCloseTo(w, 2)
    }
  })

  it('both walls are one piece: the right wall is the left one turned round', () => {
    for (const s of get().pours) {
      const zc = s.foot.zMin + s.foot.zMax
      const turned = using(s.walls[0].rotate([0, 180, 0]), (m) => m.translate([0, 0, zc]))
      expect(overlap(turned, s.walls[1]) / s.walls[1].volume()).toBeGreaterThan(0.9999)
      turned.delete()
    }
  })

  it('clips hold the rails with the set clearance, slide off along them, and cannot come off sideways', () => {
    for (const s of get().pours) {
      const rails = api.Manifold.union(s.walls[0], s.walls[1])
      const top = s.foot.depth + sandingAllowance
      const below = api.Manifold.cube([1000, top + 9.5, 1000]).translate([-500, -10, -500])
      for (const [i, clip] of s.clips.entries()) {
        // The cap rests on the rail ends; everywhere else the clip clears the rails by the set gap.
        const gap = using(clip.intersect(below), (m) => m.minGap(rails, 1))
        expect(gap).toBeGreaterThan(k - 0.02)
        expect(gap).toBeLessThan(k + 0.02)
        for (const d of [5, 40, top + 1]) expect(moved(clip, [0, d, 0], (m) => overlap(m, rails))).toBeLessThan(0.01)
        expect(moved(clip, [0, 0, i === 0 ? -1 : 1], (m) => overlap(m, rails))).toBeGreaterThan(1)
        expect(moved(clip, [1, 0, 0], (m) => overlap(m, rails))).toBeGreaterThan(1)
        expect(moved(clip, [0, -0.5, 0], (m) => overlap(m, rails))).toBeGreaterThan(1)
      }
      below.delete()
      rails.delete()
    }
  })

  it('clip handles are locked in their jaws, and slide off the rails with them', () => {
    for (const s of get().pours) {
      const rails = api.Manifold.union(s.walls[0], s.walls[1])
      s.clips.forEach((jaw, i) => {
        const handle = s.handles[i]
        // Pulling up bears on the barbs, pushing down on the grip; it can't tip out of the tunnel either.
        for (const v of [[0, 1, 0], [0, -1, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]] as [number, number, number][])
          expect(moved(handle, v, (m) => overlap(m, jaw))).toBeGreaterThan(5)
        for (const d of [5, 40, 200]) expect(moved(handle, [0, d, 0], (m) => overlap(m, rails))).toBeLessThan(0.01)
      })
      rails.delete()
    }
  })

  it('handles have a finger groove each side of the stem, on the side you pull against', () => {
    for (const { solid } of get().print.filter((p) => p.kind === 'handle')) {
      const { max } = solid.boundingBox()
      const under = (x: number) => Math.min(...solid.rayCast([x, max[1] - 40, 4], [x, max[1] + 1, 4]).map((hit) => hit.position[1]))
      // The key adds its length to one end, so the stem is that much off the middle of the print.
      const stem = max[0] - PRY.keyLength - CLIP.gripWidth / 2
      const flat = max[1] - CLIP.gripHeight
      for (const side of [-1, 1]) {
        expect(under(stem + side * CLIP.grooveAt)).toBeCloseTo(flat + CLIP.grooveDepth, 1)
        expect(under(stem + side * 11.3)).toBeCloseTo(flat, 1)
      }
    }
  })

  it('the key on a handle fits the pry slots at both seams, and turning it spreads the walls', () => {
    const mould = get()
    for (const s of mould.pours) {
      const handle = mould.print.find((p) => p.kind === 'handle' && p.name.startsWith(s.name.startsWith('side') ? 'side' : s.name))!.solid
      const { max } = handle.boundingBox()
      const top = s.foot.depth + sandingAllowance
      const rails = s.walls[0].boundingBox()
      const centres = [top - PRY.height / 2, -s.floorThickness + PRY.lowFrom + PRY.height / 2].slice(0, top + s.floorThickness > 45 ? 2 : 1)
      const lean = (Math.atan((PRY.keyRoot - PRY.keyTip) / PRY.keyLength) * 90) / Math.PI
      for (const y of centres)
        for (const end of [-1, 1]) {
          // The key's tip at the origin and pointing in, then turned by `turn` and put in the slot.
          const inSlot = (turn: number) => {
            const steps: ((m: Manifold) => Manifold)[] = [
              (m) => m.translate([-max[0], -(max[1] - 12), -PRY.keyTip / 2]),
              (m) => m.rotate([0, 90 - lean, 0]),
              (m) => m.rotate([0, end === 1 ? 0 : 180, 0]),
              (m) => m.rotate([0, 0, turn]),
              (m) => m.translate([0, y, end === 1 ? rails.max[2] - RAIL.length + PRY.from + 0.6 : rails.min[2] + RAIL.length - PRY.from - 0.6]),
            ]
            return steps.reduce((m, step, i) => { const next = step(m); if (i > 0) m.delete(); return next }, handle)
          }
          const apart = (key: Manifold, gap: number) => s.walls.reduce((sum, wall, i) => sum + moved(wall, [(i === 0 ? -1 : 1) * gap, 0, 0], (m) => overlap(m, key)), 0)
          using(inSlot(0), (key) => expect(apart(key, 0)).toBeLessThan(0.01))
          using(inSlot(35), (key) => {
            expect(apart(key, 0)).toBeGreaterThan(5)
            expect(apart(key, 1.5)).toBeGreaterThan(0.5)
            // It only ever meets the walls, never the plaster.
            expect(overlap(key, s.poured)).toBeLessThan(0.01)
          })
        }
    }
  })

  it('the board is held in the ring of walls: it cannot shift, lift or drop out', () => {
    for (const s of get().pours) {
      const ring = api.Manifold.union(s.walls[0], s.walls[1])
      for (const v of [[0.6, 0, 0], [-0.6, 0, 0], [0, 0, 0.6], [0, 0, -0.6], [0, 0.6, 0], [0, -0.6, 0]] as [number, number, number][])
        expect(moved(ring, v, (m) => overlap(m, s.board))).toBeGreaterThan(0.1)
      // The bead's 45° faces sit a little closer than the straight edges.
      const gap = s.board.minGap(ring, 1)
      expect(gap).toBeGreaterThan(project.mould.boardClearance * 0.7)
      expect(gap).toBeLessThan(project.mould.boardClearance + 0.01)
      ring.delete()
    }
  })

  it.each([0.05, 0.2, 0.4])('the board clearance only changes the boards, so printed walls and clips still fit: %s mm', (boardClearance) => {
    for (const change of [{}, { footStyle: 'outside' as const }, { blockShape: 'round' as const, hollowBoards: false }]) {
      const mould = { ...project.mould, ...change }
      const [was, now] = [mould, { ...mould, boardClearance }].map((m) => buildMouldSolids(api, { ...project, mould: m }))
      now.pours.forEach((s, i) => {
        const before = was.pours[i]
        for (const part of ['walls', 'clips'] as const) s[part].forEach((x, j) => expect(x.volume()).toBeCloseTo(before[part][j].volume(), 3))
        expect(s.plaster.volume()).toBeCloseTo(before.plaster.volume(), 3)
        const ring = api.Manifold.union(before.walls[0], before.walls[1])
        expect(overlap(ring, s.board)).toBeLessThan(0.001)
        const gap = s.board.minGap(ring, 1)
        // Least at the snaps, whose flanks lean both ways where they cross the V.
        expect(gap).toBeGreaterThan(Math.min(boardClearance * 0.7, 0.24))
        expect(gap).toBeLessThan(boardClearance + 0.01)
        ring.delete()
      })
      for (const s of [was, now]) deleteSolids(s)
    }
  })

  it('the V round the board is as deep on every board, with enough wall behind it', () => {
    for (const s of get().pours) {
      const [zMid, mid] = [(s.foot.zMin + s.foot.zMax) / 2, -s.floorThickness / 2]
      /** Where a level line through the middle of a solid's left side goes in and out of it. */
      const hits = (m: Manifold, y: number) => m.rayCast([-s.foot.halfWidth - 20, y, zMid], [-s.foot.halfWidth + 20, y, zMid]).map((hit) => hit.position[0]).sort((a, b) => a - b)
      const straight = mid + SEAT.bead + 0.1
      expect(hits(s.board, straight)[0] - hits(s.board, mid)[0]).toBeCloseTo(SEAT.bead, 2)
      expect(hits(s.walls[0], straight)[1] - hits(s.walls[0], mid)[1]).toBeCloseTo(SEAT.bead, 2)
      const [outside, groove] = hits(s.walls[0], mid)
      expect(groove - outside).toBeGreaterThan(SEAT.behind - 0.01)
    }
  })

  it('the walls have a ridge in a groove across both square ends of a side board, so every edge of it is sealed', () => {
    for (const s of get().pours) {
      const { halfWidth, zMin, zMax } = s.foot
      const ring = api.Manifold.union(s.walls[0], s.walls[1])
      const mid = -s.floorThickness / 2
      if (s.foot.squareEnds) {
        const depth = Math.min(SEAT.bead, s.floorThickness / 2 - SEAT.endLand)
        // Clear of the corners, the clips, the snaps and the relief cuts.
        for (const x of [-halfWidth + 22, -16, 16, halfWidth - 22]) {
          const zs = (m: Manifold, y: number) => m.rayCast([x, y, zMin - 20], [x, y, zMax + 20]).map((hit) => hit.position[2]).sort((a, b) => a - b)
          const [flat, deep] = [zs(ring, -0.3), zs(ring, mid)]
          expect(deep[1] - flat[1], `ridge at ${x}`).toBeCloseTo(depth, 2)
          expect(flat[2] - deep[2], `ridge at ${x}`).toBeCloseTo(depth, 2)
          const [edge, groove] = [zs(s.board, -0.3), zs(s.board, mid)]
          expect(groove[0] - edge[0], `groove at ${x}`).toBeCloseTo(depth, 2)
          expect(edge[edge.length - 1] - groove[groove.length - 1], `groove at ${x}`).toBeCloseTo(depth, 2)
        }
      }
      ring.delete()
    }
  })

  it('each wall clicks onto the board: ribs that sit free in their notches and must spring to leave them', () => {
    for (const s of get().pours)
      for (const [i, wall] of s.walls.entries()) {
        expect(overlap(wall, s.board)).toBeLessThan(0.001)
        expect(moved(wall, [(i === 0 ? -1 : 1) * 1, 0, 0], (m) => overlap(m, s.board))).toBeGreaterThan(0.2)
        // No plaster gets into a notch: the board's top edge is whole.
        const top = using(s.board.trimByPlane([0, 1, 0], -0.05), (m) => m.boundingBox())
        const below = using(s.board.trimByPlane([0, -1, 0], 0.05), (m) => m.boundingBox())
        expect(top.max[2]).toBeLessThanOrEqual(below.max[2] + 1e-6)
      }
  })

  it('the ribs that click the walls on stand out as far as set', () => {
    for (const snapHeight of [0.5, 2.5]) {
      const s = buildMouldSolids(api, { ...project, mould: { ...project.mould, snapHeight } })
      const { zMax } = s.pours[0].foot
      // Low on the board, clear of the ridge, where the wall's end is flat: from the wall to the rib's tip.
      const at = (x: number) => Math.max(...s.pours[0].walls[0].rayCast([x, -s.pours[0].floorThickness + 0.3, 40], [x, -s.pours[0].floorThickness + 0.3, zMax + 0.5]).map((hit) => hit.position[2]).slice(0, 1))
      expect(at(-15) - at(-10)).toBeCloseTo(snapHeight, 1)
      expect(overlap(s.pours[0].walls[0], s.pours[0].board)).toBeLessThan(0.001)
      deleteSolids(s)
    }
  })

  it('the walls key into each other along the seam: a tongue in a groove, all the way up', () => {
    for (const s of get().pours) {
      const [a, b] = s.walls
      expect(a.boundingBox().max[0]).toBeCloseTo(SEAM.height, 3)
      expect(b.boundingBox().min[0]).toBeCloseTo(-SEAM.height, 3)
      for (const d of [-0.5, 0.5]) expect(moved(a, [0, 0, d], (m) => overlap(m, b))).toBeGreaterThan(1)
      // Teeth across it stop one wall sliding up past the other, with no more play than their gap.
      expect(overlap(a, b)).toBeLessThan(0.001)
      for (const d of [-0.5, 0.5]) expect(moved(a, [0, d, 0], (m) => overlap(m, b)), s.name).toBeGreaterThan(1)
      for (const d of [-SEAM.gap + 0.02, SEAM.gap - 0.02]) expect(moved(a, [0, d, 0], (m) => overlap(m, b))).toBeLessThan(0.01)
      // They don't stop the walls coming apart sideways.
      for (const d of [0.1, 1, 5]) expect(moved(a, [-d, 0, 0], (m) => overlap(m, b))).toBeLessThan(0.01)
    }
  })

  it('come apart after the pour: walls slide off sideways, then the plaster lifts off the board', () => {
    for (const s of get().pours) {
      // Two ribs on each wall, a triangle in section.
      const ribs = 2 * (project.mould.snapHeight + 0.1) ** 2
      const [pastPlaster, pastBoard] = [sprung(s, s.poured), sprung(s, s.board)]
      for (const [i, wall] of s.walls.entries())
        for (const d of [0.1, 1, 3, 10, 30, 80]) {
          const by = (from: Manifold) => moved(wall, [(i === 0 ? -1 : 1) * d, 0, 0], (m) => overlap(m, from))
          expect(by(pastPlaster)).toBeLessThan(0.01)
          // The snap ribs rub along the edge until they are past it.
          expect(by(pastBoard)).toBeLessThan(d === 80 ? 0.01 : ribs * s.floorThickness)
        }
      pastPlaster.delete()
      pastBoard.delete()
      for (const d of [0.1, 1, 5, 20, 60]) expect(moved(s.poured, [0, d, 0], (m) => overlap(m, s.board))).toBeLessThan(0.01)
    }
  })

  it('relief cuts run the length of the board and leave the set skin under the plaster', () => {
    for (const s of get().pours) {
      // A side board is hollow instead.
      expect(s.reliefCuts).toHaveLength(s.name === 'one-piece' ? 3 : 0)
      if (s.reliefCuts.length > 0) skinOver(s)
      const { min, max } = s.board.boundingBox()
      for (const x of s.reliefCuts) {
        const yCut = -reliefSkin - 0.3
        // The cut on the axis stops either side of an air valve, leaving its channel in solid PLA.
        const hits = s.board.rayCast([x, yCut, min[2] - 1], [x, yCut, max[2] + 1]).map((hit) => hit.position[2])
        if (x === 0 && s.plug) {
          expect(Math.min(...hits)).toBeCloseTo(-AIR.radius - AIR.surround, 1)
          expect(Math.max(...hits)).toBeCloseTo(AIR.radius + AIR.surround, 1)
        } else expect(hits).toHaveLength(0)
        // Beside the axis the piece leans, so the skin isn't measured straight up there (see skinOver).
        if (x !== 0) continue
        const zs = s.foot.squareEnds ? [-5.5, project.shape.bellyHeight, h + 14] : [s.foot.zMin + 7, 20, s.foot.zMax - 7]
        for (const z of zs) {
          const ys = s.board.rayCast([x, min[1] - 1, z], [x, max[1] + 1, z]).map((hit) => hit.position[1])
          expect(ys).toHaveLength(2)
          // Measured straight up, so a little more where the surface leans.
          expect(Math.abs(ys[1] - ys[0])).toBeGreaterThan(reliefSkin - 0.01)
          expect(Math.abs(ys[1] - ys[0])).toBeLessThan(reliefSkin * 1.05)
        }
      }
    }
  })

  it('lie flat and print without supports', () => {
    const mould = get()
    const cut = (x: number) => mould.pours[0].reliefCuts.some((u) => Math.abs(x - u) <= project.mould.reliefCutWidth / 2 + 0.01)
    for (const { name, kind, solid } of mould.print) {
      expect(solid.boundingBox().min[2], name).toBeCloseTo(0, 6)
      // Relief-cut ceilings are 1 mm bridges, which print fine.
      expect(worstOverhang(toArrays(solid), kind === 'board' && name !== 'foot-board' ? cut : undefined), name).toBeLessThanOrEqual(45.05)
    }
  })
})

/** The relief cuts themselves come exactly the skin's thickness from the plaster at their closest, keys and all. */
function skinOver(s: MouldSolids['pours'][number], skin = reliefSkin) {
  const { min, max } = s.board.boundingBox()
  let closest = Infinity
  for (const x of s.reliefCuts) {
    // The board just outside the cut, clear of its edges, where the walls are.
    const beside = s.board.rayCast([x + Math.sign(x || 1) * 2, min[1] + 0.3, min[2] - 1], [x + Math.sign(x || 1) * 2, min[1] + 0.3, max[2] + 1]).map((hit) => hit.position[2])
    const [from, to] = [Math.min(...beside) + 5, Math.max(...beside) - 5]
    const slab = using(api.Manifold.cube([0.4, 400, to - from]), (m) => m.translate([x - 0.2, min[1], from]))
    const empty = api.Manifold.difference([slab, s.board, s.poured])
    // Of everything empty there, the cut is what opens at the underside. So does the air valve, in the middle.
    const parts = empty.decompose()
    const cuts = parts.filter((p) => p.boundingBox().min[1] < min[1] + 0.01 && !(s.plug && x === 0 && Math.max(...[p.boundingBox()].flatMap((b) => [-b.min[2], b.max[2]])) < AIR.radius + AIR.surround))
    expect(cuts.length).toBeGreaterThan(0)
    const gap = Math.min(...cuts.map((p) => p.minGap(s.poured, 8)))
    expect(gap).toBeGreaterThan(skin - 0.03)
    closest = Math.min(closest, gap)
    for (const m of [slab, empty, ...parts]) m.delete()
  }
  expect(closest).toBeLessThan(skin + 0.05)
}

describe('the number of relief cuts', () => {
  it('spaces them evenly, and leaves some out of a board too narrow for them', () => {
    const at = (reliefCutCount: number, half = 60) => reliefCutPositions(half, { reliefCutCount, reliefCutWidth: 1 }).map((x) => Math.round(x * 100) / 100)
    expect(at(1)).toEqual([0])
    // Each a third of the width in from its edge.
    expect(at(2)).toEqual([-20, 20])
    expect(at(3)).toEqual([-30, 0, 30])
    expect(at(5)).toEqual([-40, -20, 0, 20, 40])
    expect(at(9, 12)).toEqual([-8, -4, 0, 4, 8])
    expect(normalizeProject({ mould: { reliefCutCount: 99 } }).mould.reliefCutCount).toBe(9)
    expect(normalizeProject({ mould: { reliefCutCount: 2.4 } }).mould.reliefCutCount).toBe(2)
    expect(normalizeProject({ mould: {} }).mould.reliefCutCount).toBe(3)
    expect(normalizeProject({ mouldType: 'one-piece', mould: {} }).mould.reliefCutCount).toBe(0)
    expect(at(0)).toEqual([])
  })
  it.each([
    ['one-piece', 1], ['one-piece', 2], ['one-piece', 9], ['three-part', 2], ['three-part', 4], ['three-part', 9], ['four-part', 2], ['four-part', 6], ['five-part', 3], ['five-part', 9],
  ] as const)('keeps the skin and a sound board: %s with %i', (mouldType, reliefCutCount) => {
    for (const blockShape of ['box', 'round'] as const) {
      const p = { ...base, mouldType, mould: { ...base.mould, hollowBoards: false, reliefCutCount, blockShape, airRelease: mouldType === 'one-piece' } }
      const s = buildMouldSolids(api, p)
      const [pour] = s.pours
      expect(pour.reliefCuts).toHaveLength(reliefCutCount)
      skinOver(pour)
      for (const { name, solid } of s.print) {
        expect(solid.status(), name).toBe('NoError')
        expect(pieceCount(solid), name).toBe(1)
      }
      deleteSolids(s)
    }
    expect(buildMould(api, { ...base, mouldType, mould: { ...base.mould, hollowBoards: false, reliefCutCount } }).warnings.filter((x) => !/taper|release|narrower/.test(x))).toEqual([])
  }, 60_000)
})

describe.each(SHAPED)('block shapes: $type $shape', ({ type, shape, key }) => {
  const box = () => (type === 'one-piece' ? onePiece : solids)
  const get = () => shaped.get(key)!

  it('saves plaster without changing the cavity', () => {
    expect(get().cavity.volume()).toBeCloseTo(box().cavity.volume(), 3)
    get().pours.forEach((p, i) => expect(p.poured.volume()).toBeLessThan(box().pours[i].poured.volume() * 0.87))
    if (shape === 'round') get().pours.forEach((p, i) => expect(p.poured.volume()).toBeLessThan(shaped.get(`${type}, octagon`)!.pours[i].poured.volume()))
  })

  it('has flats the set distance from the middle, behind walls of the set thickness, bevelled at both ends', () => {
    for (const { foot, plaster: part, walls } of get().pours) {
      const { halfWidth: r, zMin, zMax, depth } = foot
      const zc = (zMin + zMax) / 2
      // Directions square to flats on the left wall, and the point each is measured through. The seam is at x = 0.
      const lines = foot.back
        ? // Above the bevel along the seam, which trims the first few flats of a curve.
          foot.back.filter((q) => r * Math.sin(q) > edgeChamfer + 1).map((q) => ({ n: [-Math.cos(q), Math.sin(q), 0], o: [0, 0, zc], end: [0, 0, 1], ends: (zMax - zMin) / 2 }))
        : foot.outline!.filter((q) => Math.cos(q) < -0.3).map((q) => ({ n: [Math.cos(q), 0, Math.sin(q)], o: [0, depth / 2, zc], end: [0, 1, 0], ends: depth / 2 }))
      expect(lines.length).toBeGreaterThan(0)
      for (const { n, o, end, ends } of lines) {
        const at = (d: number, up = 0) => n.map((v, i) => o[i] + v * d + end[i] * up) as [number, number, number]
        const reach = (m: Manifold, up = 0) => m.rayCast(at(r + 30, up), at(r - 10, up)).map((hit) => hit.position.reduce((sum, v, i) => sum + (v - o[i]) * n[i], 0))
        expect(Math.max(...reach(part))).toBeCloseTo(r, 2)
        const wall = reach(walls[0])
        expect(Math.min(...wall)).toBeCloseTo(r, 2)
        expect(Math.max(...wall)).toBeCloseTo(r + w, 2)
        for (const s of [-1, 1]) expect(Math.max(...reach(part, s * (ends - edgeChamfer / 2)))).toBeCloseTo(r - edgeChamfer / 2, 2)
      }
    }
  })

  it('is closed on every side but the open top', () => {
    for (const s of get().pours) {
      const pla = api.Manifold.union([s.board, ...s.walls])
      for (const v of [[0.1, 0, 0], [-0.1, 0, 0], [0, 0, 0.1], [0, 0, -0.1], [0, -0.1, 0], [0, 0.1, 0]] as [number, number, number][])
        expect(moved(s.poured, v, (m) => overlap(m, pla))).toBeGreaterThan(20)
      pla.delete()
    }
  })

  it.runIf(type === 'three-part')('goes together round the cup without overlaps', () => {
    const parts = get().pours.map((p) => placeInCup(p.plaster, p.toCup))
    parts.forEach((a, i) => parts.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(1)))
    for (const m of parts) expect(overlap(m, get().cavity)).toBeLessThan(1)
    // The foot's outline is the sides' own, but for the bevel along their seam.
    const above = (m: Manifold, z: number) => using(m.trimByPlane([0, 0, 1], z), (t) => t.boundingBox())
    const [a, b, foot] = parts
    const both = api.Manifold.union(a, b)
    const [s, f0] = [above(both, 20), foot.boundingBox()]
    for (const i of [0, 1]) expect(Math.abs(s.max[i] - s.min[i] - f0.max[i] + f0.min[i])).toBeLessThan(0.5)
    both.delete()
    parts.forEach((m) => m.delete())
  })
})

describe('fixed box sizes', () => {
  /** Volume and size of every wall, jaw and handle, which must match for the pieces to swap. */
  const kit = (p: Parameters<typeof normalizeProject>[0]) => {
    const { print, ...rest } = buildMouldSolids(api, normalizeProject(p))
    const shared = print.filter((x) => ['wall', 'clip', 'handle'].includes(x.kind)).map((x) => {
      const bb = x.solid.boundingBox()
      return [x.name, x.solid.volume().toFixed(1), ...bb.max.map((v, i) => (v - bb.min[i]).toFixed(2))].join(' ')
    })
    const pours = rest.pours.map((q) => q.foot)
    const note = rest.boxNote
    deleteSolids({ print, ...rest })
    return { shared, pours, note }
  }

  it('give two different designs the same walls and clips', () => {
    for (const blockShape of ['box', 'octagon', 'round']) {
      const mould = { blockShape, boxSize: 'medium' }
      const one = kit({ mouldType: 'three-part', mould })
      const two = kit({ mouldType: 'three-part', mould, shape: { height: 105, footDiameter: 40, bellyDiameter: 85, bellyHeight: 60, rimDiameter: 74, footRingDepth: 1.5 } })
      expect(one.note).toBeNull()
      expect(two.note).toBeNull()
      expect(two.shared).toEqual(one.shared)
      expect(kit({ mouldType: 'one-piece', mould, taperedCup: { height: 60, rimDiameter: 70, footDiameter: 45 } }).shared).toEqual(kit({ mouldType: 'one-piece', mould }).shared)
    }
  }, 60_000)

  it('make the blocks the set size', () => {
    for (const { name, width, height, depth } of BOX_SIZES) {
      const small = { height: 40, footDiameter: 30, bellyDiameter: 45, bellyHeight: 15, rimDiameter: 40 }
      const [side] = kit({ mouldType: 'three-part', mould: { boxSize: name }, shape: small }).pours
      expect(2 * side.halfWidth).toBeCloseTo(width, 6)
      expect(side.zMax - side.zMin).toBeCloseTo(height, 6)
      const [one] = kit({ mouldType: 'one-piece', mould: { boxSize: name }, taperedCup: { height: 40, rimDiameter: 50, footDiameter: 35 } }).pours
      expect(2 * one.halfWidth).toBeCloseTo(width, 6)
      expect(one.depth).toBeCloseTo(depth, 6)
    }
  }, 60_000)

  it('move up a size, or to one that fits, when the design is too big, and say so', () => {
    const tall = { height: 120 }
    const up = kit({ mould: { boxSize: 'small' }, shape: tall })
    expect(up.note).toContain('medium')
    expect(2 * up.pours[0].halfWidth).toBe(160)
    expect(kit({ mould: { boxSize: 'small' }, shape: { height: 280 } }).note).toContain('sized to fit')
    expect(kit({ mould: { boxSize: 'fit' }, shape: tall }).note).toBeNull()
  }, 60_000)

  it('stay valid in every shape and size', () => {
    for (const blockShape of ['box', 'octagon', 'round'])
      for (const boxSize of ['small', 'medium', 'large'])
        for (const [mouldType, footStyle] of [['three-part', 'outside'], ['three-part', 'inset'], ['one-piece', 'outside']]) {
          const r = buildMould(api, normalizeProject({ mouldType, mould: { blockShape, boxSize, footStyle } }))
          expect(r.warnings.filter((x) => !x.includes('too big')), JSON.stringify([blockShape, boxSize, mouldType, footStyle])).toEqual([])
        }
  }, 90_000)
})

describe('side boards', () => {
  it('print standing on their rim ends, so every layer is a slice across the cup and the flank has no steps', () => {
    for (const name of ['side-board']) {
      const { solid } = solids.print.find((p) => p.name === name)!
      const bb = solid.boundingBox()
      expect(bb.max[2]).toBeCloseTo(h + project.mould.galleryHeight + FOOT.discHeight - 2 * project.mould.boardClearance, 3)
      // The whole of the slip well's end stands on the bed.
      const { bellyHeight, bellyDiameter, rimDiameter } = project.shape
      const up = (z: number) => h + project.mould.galleryHeight - project.mould.boardClearance - z
      for (const [z, radius] of [[h - 0.1, rimDiameter / 2], [bellyHeight, bellyDiameter / 2]]) {
        // How far the half-cup stands off the plate in that layer, and the plate's thickness.
        const slab = api.Manifold.cube([20, 1000, 0.02]).translate([-10, -500, up(z)])
        const layer = using(solid.intersect(slab), (m) => m.boundingBox())
        expect(layer.max[1] - layer.min[1]).toBeCloseTo(radius + solids.pours[0].floorThickness, 1)
        slab.delete()
      }
    }
  })
})

describe.each([
  ['outside', () => solids, FOOT.discHeight],
  ['inset', () => insetFoot, 0],
] as const)('three-part boards, %s foot', (_style, get, sunk) => {
  it('have the set thickness, and a floor under the key dips and the foot shape', () => {
    const [a, b, foot] = get().pours
    expect(a.floorThickness).toBe(f)
    const under = (board: Manifold, x: number, z: number) => {
      const ys = board.rayCast([x, -50, z], [x, 50, z]).map((hit) => hit.position[1])
      return [Math.min(...ys), Math.max(...ys)]
    }
    for (const [x, z] of get().keys!.centres) {
      const [low, high] = under(b.board, x, z)
      expect(low).toBeCloseTo(-b.floorThickness, 3)
      expect(high).toBeCloseTo(-(project.mould.keyDepth - c), 1)
      expect(high - low).toBeGreaterThanOrEqual(1.2 - 1e-6)
    }
    const [low, high] = under(foot.board, AIR.radius + 1, 0.1)
    expect(high).toBeCloseTo(-sunk - project.shape.footRingDepth, 3)
    expect(high - low).toBeGreaterThanOrEqual(FOOT.minFloor - 1e-6)
  })
})

describe('one-piece mould', () => {
  it('has a cavity that matches the cup and its slip well, which pull straight out', () => {
    const [p] = onePiece.pours
    const plaster = placeInCup(p.plaster, p.toCup)
    expect(overlap(plaster, onePiece.cavity)).toBeLessThan(0.01)
    // Out of the mould is up.
    for (const d of [0.1, 1, 10, 40]) expect(moved(onePiece.cavity, [0, 0, d], (m) => overlap(m, plaster))).toBeLessThan(0.01)
    // The other way it touches plaster at once.
    expect(moved(onePiece.cavity, [0, 0, -0.1], (m) => overlap(m, plaster))).toBeGreaterThan(10)
    expect(plaster.volume()).toBeCloseTo(bevelledVolume(p.foot) - onePiece.cavity.volume(), -1)
    plaster.delete()
  })

  it('never lets the cup lose its draft', () => {
    expect(onePiece.draftAngle).toBeCloseTo((Math.atan(10 / 80) * 180) / Math.PI, 3)
    for (const taperedCup of [{ footDiameter: 500 }, { height: 200, rimDiameter: 20, footDiameter: 90 }, { height: 20, rimDiameter: 250, footDiameter: 15, footRadius: 99 }]) {
      const p = normalizeProject({ taperedCup })
      expect(minDraft(taperedProfile(p.taperedCup))).toBeGreaterThanOrEqual(MIN_DRAFT - 1e-6)
    }
  })
})

describe.each([
  ['one-piece', () => onePiece.pours[0]],
  ['outside foot', () => solids.pours[2]],
  ['inset foot', () => insetFoot.pours[2]],
] as const)('air release, %s', (_name, get) => {
  it('has a plug flush with the foot, held shut by the plaster and free to lift', () => {
    const p = get()
    const plug = p.plug!
    const face = plug.boundingBox().max[1]
    // Flush with the board's face beside it.
    const beside = p.board.rayCast([AIR.radius + 1, 200, 0], [AIR.radius + 1, -100, 0])[0].position[1]
    expect(face).toBeCloseTo(beside, 3)
    // Pressed down it meets its seat at once; sideways too; lifting it is free.
    expect(moved(plug, [0, -0.2, 0], (m) => overlap(m, p.board))).toBeGreaterThan(1)
    expect(moved(plug, [0.3, 0, 0], (m) => overlap(m, p.board))).toBeGreaterThan(0.1)
    // Its pips grip the channel, so it can't float, and that is all that holds it.
    expect(overlap(plug, p.board)).toBeGreaterThan(0.001)
    for (const d of [0, 0.1, 1, 3]) expect(moved(plug, [0, d, 0], (m) => overlap(m, p.board))).toBeLessThan(1)
    expect(moved(plug, [0, 20, 0], (m) => overlap(m, p.board))).toBeLessThan(0.01)
    // Plaster covers it all, so nothing but the plug is in the way of the air.
    expect(moved(plug, [0, 0.1, 0], (m) => overlap(m, p.poured))).toBeGreaterThan(0.1 * Math.PI * (AIR.radius - 1) ** 2)
  })

  it('leads from the socket to the plug and nowhere else', () => {
    const p = get()
    const bottom = p.board.boundingBox().min[1]
    // Fill the air passage: everything empty inside the valve's column, below the plug's face.
    const top = p.plug!.boundingBox().max[1]
    const r = AIR.radius + AIR.surround - 0.1
    const column = using(api.Manifold.cylinder(top - bottom, r, r, 64), (m) => m.rotate([-90, 0, 0]))
    const inPlace = using(column, (m) => m.translate([0, bottom, 0]))
    const air = api.Manifold.difference([inPlace, p.board])
    expect(pieceCount(air)).toBe(1)
    // It opens at the socket, the set width, and never reaches the column's side, where the relief cuts are.
    const bb = air.boundingBox()
    expect(bb.min[1]).toBeCloseTo(bottom, 3)
    expect(bb.max[0]).toBeCloseTo(Math.max(AIR.radius, project.mould.airSocketDiameter / 2), 2)
    inPlace.delete()
    air.delete()
  })
})

describe('brim ears', () => {
  const pair = (more: Partial<Project>, mould: Partial<Project['mould']> = {}) =>
    [true, false].map((brimEars) => buildMouldSolids(api, normalizeProject({ ...project, ...more, mould: { ...project.mould, ...mould, brimEars } })))
  const bedArea = (m: Manifold) => {
    const c = m.slice(0.01)
    const a = c.area()
    c.delete()
    return a
  }

  it('hold every piece that stands on little plastic, are thin, and can be left off', () => {
    for (const [more, mould] of [[{ mouldType: 'one-piece' }, {}], [{}, { footStyle: 'inset' }], [{}, { footStyle: 'outside', hollowBoards: false }], [{ mouldType: 'five-part' }, { blockShape: 'round' }], [{}, { boxSize: 'medium' }]] as [Partial<Project>, Partial<Project['mould']>][]) {
      const [on, off] = pair(more, mould)
      on.print.forEach((p, i) => {
        const plain = off.print[i].solid
        const j = plain.boundingBox()
        const steady = bedArea(plain) >= EARS.steady * j.max[2]
        if (steady) return expect(p.solid.volume(), p.name).toBeCloseTo(plain.volume(), 3)
        expect(pieceCount(p.solid), p.name).toBe(1)
        const ears = p.solid.subtract(plain)
        // They reach out past it, all on the bed, but no further than they need to.
        const e = ears.boundingBox()
        const reach = [j.min[0] - e.min[0], j.min[1] - e.min[1], e.max[0] - j.max[0], e.max[1] - j.max[1]]
        expect(Math.max(...reach), p.name).toBeGreaterThan(EARS.gap + 1)
        expect(Math.max(...reach), p.name).toBeLessThan(EARS.gap + EARS.width + 0.05)
        expect(e.min[2]).toBeCloseTo(0, 4)
        expect(e.max[2]).toBeCloseTo(EARS.thickness, 4)
        expect(ears.volume() / EARS.thickness, p.name).toBeGreaterThan(300)
        ears.delete()
      })
      for (const s of [on, off]) deleteSolids(s)
    }
  }, 60_000)

  it('are strips that only narrow tabs join to the piece, so each one snips off', () => {
    for (const blockShape of ['box', 'octagon', 'round'] as const) {
      const [on, off] = pair({}, { footStyle: 'inset', blockShape })
      on.print.forEach((p, i) => {
        const [eared, contact] = [p.solid.slice(0.2), off.print[i].solid.slice(0.2)]
        const flat = eared.subtract(contact)
        if (flat.area() > 1) {
          const [close, most] = [contact.offset(EARS.gap - 0.2, 'Round', 2, 64), contact.offset(EARS.gap - 0.1, 'Round', 2, 64)]
          const [inGap, clear] = [flat.intersect(close), flat.subtract(most)]
          const [tabs, strips] = [inGap, clear].map((c) => c.decompose().filter((x) => x.area() > 0.2))
          for (const tab of tabs) {
            expect(tab.area() / (EARS.gap - 0.2), p.name).toBeGreaterThan(EARS.tab * 0.8)
            expect(tab.area() / (EARS.gap - 0.2), p.name).toBeLessThan(EARS.tab * 1.35)
          }
          // Every strip is held in two places or more, and there aren't too many tabs to snip.
          for (const strip of strips) {
            const near = strip.offset(0.3, 'Round', 2, 64)
            expect(tabs.filter((tab) => {
              const both = tab.intersect(near)
              const touches = both.area() > 0.01
              both.delete()
              return touches
            }).length, p.name).toBeGreaterThanOrEqual(2)
            near.delete()
          }
          expect(tabs.length, p.name).toBeLessThanOrEqual(70)
          // With 8 mm in all a foot wall came off the bed, and with 30 mm a side wall did.
          const join = inGap.area() / (EARS.gap - 0.2)
          expect(join, p.name).toBeGreaterThan({ 'foot-wall': 35, 'side-wall': 80 }[p.name] ?? 12)
          for (const x of [close, most, inGap, clear, ...tabs, ...strips]) x.delete()
        }
        for (const x of [eared, contact, flat]) x.delete()
      })
      for (const s of [on, off]) deleteSolids(s)
    }
  })

  it('go on the wall of an inset foot, the hollow side board, the side walls and the jaws, but nothing that lies flat', () => {
    const [on, off] = pair({}, { footStyle: 'inset' })
    const eared = on.print.filter((p, i) => p.solid.volume() > off.print[i].solid.volume() + 1).map((p) => p.name)
    expect(eared).toEqual(['side-board', 'side-wall', 'side-clip-jaw', 'foot-wall', 'foot-clip-jaw'])
    for (const s of [on, off]) deleteSolids(s)
  })

  it('hold both walls right out to the seam, inside and out, with nothing left standing out inside', () => {
    for (const blockShape of ['box', 'octagon', 'round'] as const) {
      const [on, off] = pair({}, { footStyle: 'inset', blockShape })
      for (const name of ['side-wall', 'foot-wall']) {
        const [a, b] = [on, off].map((s) => s.print.find((p) => p.name === name)!.solid)
        const ears = a.subtract(b)
        const [e, j] = [ears.boundingBox(), b.boundingBox()]
        const seam = j.min[0] + SEAM.height
        expect(e.min[0]).toBeLessThan(seam + 1)
        // Inside, each tab starts in a recess, which goes no deeper than it should and leaves the ribs whole.
        const recesses = b.subtract(a)
        const contact = b.slice(0.01)
        const deep = contact.offset(-EARS.recess.depth - 0.05, 'Miter')
        const cut = recesses.slice(0.3)
        const each = recesses.decompose().filter((x) => x.volume() > 0.05)
        expect(each.length, name).toBeGreaterThan(8)
        expect(recesses.boundingBox().max[2]).toBeCloseTo(EARS.recess.height, 4)
        expect(cut.intersect(deep).area(), name).toBeLessThan(0.05)
        // One close to the seam at each end.
        const ends = each.map((x) => x.boundingBox()).filter((x) => x.min[0] < seam + 5)
        const middle = (j.min[1] + j.max[1]) / 2
        expect(ends.some((x) => x.max[1] < middle) && ends.some((x) => x.min[1] > middle), name).toBe(true)
        for (const x of [ears, recesses, contact, deep, cut, ...each]) x.delete()
      }
      for (const s of [on, off]) deleteSolids(s)
    }
  })

  it('keep off a wall\'s seam, its rails and the middle of its inside, and leave it small enough for a 180 mm bed', () => {
    const [on, off] = pair({}, { footStyle: 'inset' })
    for (const name of ['side-wall', 'foot-wall']) {
      const [a, b] = [on, off].map((s) => s.print.find((p) => p.name === name)!.solid)
      const ears = a.subtract(b)
      const [e, j] = [ears.boundingBox(), b.boundingBox()]
      expect(e.min[0]).toBeGreaterThan(j.min[0] + SEAM.height - 0.001)
      // Nor on the ends of its rails.
      expect(e.min[1]).toBeGreaterThan(j.min[1] - 0.001)
      expect(e.max[1]).toBeLessThan(j.max[1] + 0.001)
      expect(a.boundingBox().max[1] - a.boundingBox().min[1]).toBeLessThan(180)
      // Nothing in the middle, where the board goes, nor beside a rail under its bead, where the clip runs.
      const mid = (j.min[1] + j.max[1]) / 2
      for (const [x, y] of [[j.min[0] + 8, mid], [j.min[0] + 8, mid + (name === 'side-wall' ? 20 : 5)], [j.min[0] + SEAM.height + RAIL.flange + 1.5, j.max[1] - 4], [j.min[0] + SEAM.height + RAIL.flange + 1.5, j.min[1] + 4]])
        expect(ears.rayCast([x, y, -1], [x, y, 1]), `${name} ${x} ${y}`).toHaveLength(0)
      ears.delete()
    }
    for (const s of [on, off]) deleteSolids(s)
  })

  it.each(['three-part', 'four-part', 'five-part'] as const)('never touch the side of a side board that the plaster is cast on: %s', (mouldType) => {
    for (const hollowBoards of [true, false]) {
      // Tall enough for a solid board to need them too.
      const [on, off] = pair({ mouldType, shape: { ...project.shape, height: 150, bellyHeight: 60 } }, { footStyle: 'inset', hollowBoards })
      const [a, b] = [on, off].map((s) => s.print[0].solid)
      const ears = a.subtract(b)
      const face = b.boundingBox().max[1] - on.pours[0].floorThickness
      if (hollowBoards) expect(ears.volume() / EARS.thickness).toBeGreaterThan(400)
      // Past the plate there is only what is inside the shell: a line out from the axis meets the ear before the shell.
      const front = ears.trimByPlane([0, -1, 0], -face + 0.01)
      // The pot's axis is behind the face of a trimmed board.
      const lift = -(on.pours[0].foot.axisHeight ?? 0)
      const from = 10 + lift
      const hits = b.rayCast([from, face + lift - from, 0.01], [400, face + lift - 400, 0.01]).map((hit) => hit.position[0] * Math.SQRT2)
      const shell = api.Manifold.cylinder(3, Math.min(...hits) + 0.05, Math.min(...hits) + 0.05, 128)
      const placed = shell.translate([0, face + lift, -1])
      expect(front.volume() - overlap(front, placed)).toBeLessThan(0.05)
      if (hollowBoards) expect(front.volume() / EARS.thickness).toBeGreaterThan(150)
      else expect(front.volume()).toBeLessThan(0.05)
      for (const x of [ears, front, shell, placed]) x.delete()
      for (const s of [on, off]) deleteSolids(s)
    }
  })

  it('leave nothing in the grooves of a hollow board once they are cut off flush', () => {
    const [on, off] = pair({}, { footStyle: 'inset' })
    const [a, b] = [on, off].map((s) => s.print.find((p) => p.name === 'side-board')!.solid)
    const ears = a.subtract(b)
    const contact = b.slice(0.01)
    const outline = contact.hull()
    // But for the hollow itself, which two ears stand in.
    const grooves = outline.subtract(contact).offset(-0.1, 'Miter').offset(0.1, 'Miter')
    const face = b.boundingBox().max[1] - on.pours[0].floorThickness
    const inside = Math.min(...b.rayCast([10, face - 10, 0.01], [400, face - 400, 0.01]).map((hit) => hit.position[0] * Math.SQRT2))
    const hollow = api.CrossSection.circle(inside + 0.05, 128).translate([0, face]).intersect(api.CrossSection.square([400, 200]).translate([-200, face - 200]))
    const within = grooves.subtract(hollow).extrude(EARS.thickness)
    expect(within.volume()).toBeGreaterThan(100)
    expect(overlap(ears, within)).toBeLessThan(0.05)
    for (const x of [ears, contact, outline, grooves, hollow, within]) x.delete()
    for (const s of [on, off]) deleteSolids(s)
  })

  it('stay off for a design that had them off, when only the clips had them', () => {
    expect(normalizeProject({ mould: { clipBrimEars: false } }).mould.brimEars).toBe(false)
    expect(normalizeProject({ mould: { clipBrimEars: true } }).mould.brimEars).toBe(true)
    expect(normalizeProject({ mould: { clipBrimEars: false, brimEars: true } }).mould.brimEars).toBe(true)
    expect(normalizeProject({}).mould.brimEars).toBe(true)
  })
})

describe('the edge chamfer', () => {
  it('has no keys to keep clear of in a one-piece mould', () => {
    const at = (mouldType: 'one-piece' | 'three-part', plasterThickness: number) => normalizeProject({ mouldType, mould: { plasterThickness, keyRadius: 6, edgeChamfer: 99 } }).mould.edgeChamfer
    expect(at('one-piece', 18)).toBeCloseTo(7)
    expect(at('one-piece', 30)).toBeCloseTo(15)
    expect(at('three-part', 18)).toBeCloseTo(3)
  })
  it.each([['box', 18], ['octagon', 18], ['round', 18], ['round', 15], ['box', 30]] as const)('makes a sound one-piece mould at its largest: %s, %i mm of plaster', (blockShape, plasterThickness) => {
    const p = normalizeProject({ ...base, mouldType: 'one-piece', mould: { ...base.mould, blockShape, plasterThickness, edgeChamfer: 99, sandingAllowance: 14 } })
    const s = buildMouldSolids(api, p)
    const [{ board, poured, plaster: block, walls }] = s.pours
    for (const m of [board, poured, block, ...s.print.map((x) => x.solid)]) {
      expect(m.status()).toBe('NoError')
      expect(pieceCount(m)).toBe(1)
    }
    expect(overlap(board, poured)).toBeLessThan(0.01)
    for (const w of walls) expect(overlap(w, poured) + overlap(w, board)).toBeLessThan(0.01)
    for (const d of [0.5, 3, 20]) expect(moved(walls[0], [-d, 0, 0], (m) => overlap(m, poured))).toBeLessThan(0.01)
    skinOver(s.pours[0])
    deleteSolids(s)
  }, 30_000)
})

describe('the foot part', () => {
  it('starts inset, and a design saved before there was a choice keeps its outside foot', () => {
    expect(defaultProject().mould.footStyle).toBe('inset')
    expect(normalizeProject({ mould: {} }).mould.footStyle).toBe('outside')
    for (const mouldType of ['three-part', 'four-part', 'five-part'] as const) expect(buildMould(api, normalizeProject({ ...defaultProject(), mouldType })).warnings).toEqual([])
  }, 30_000)
})

describe('keys', () => {
  it('are long, with a base over three times that of the round ones that broke, and leave the box as it was', () => {
    const now = buildMouldSolids(api, defaultProject())
    const round = buildMouldSolids(api, normalizeProject({ ...defaultProject(), mould: { ...defaultProject().mould, keyRadius: 6, keyLength: 12, keyDepth: 2.4 } }))
    const base = ({ keys }: MouldSolids) => {
      const r = Math.sqrt((keys!.sphereRadius - keys!.clearance) ** 2 - keys!.sphereCentreY ** 2)
      return Math.PI * r * r + 2 * r * keys!.straight
    }
    expect(now.keys!.straight).toBe(13)
    expect(round.keys!.straight).toBe(0)
    expect(base(now) / base(round)).toBeGreaterThan(3.3)
    expect(now.pours[0].foot.halfWidth).toBe(round.pours[0].foot.halfWidth)
    // What it says is what stands up out of the plaster: its section just above the parting face.
    const [x, z] = now.keys!.centres[0]
    const plaster = now.pours[0].plaster.trimByPlane([0, -1, 0], 0.02)
    const { min, max } = plaster.boundingBox()
    expect(max[2] - min[2]).toBeGreaterThan(z + 20)
    expect(min[1]).toBeCloseTo(-(now.keys!.depth - now.keys!.clearance), 1)
    expect(max[0]).toBeLessThan(x + 7.6)
    plaster.delete()
    for (const s of [now, round]) deleteSolids(s)
  })
  it('get shorter, then round, on a small pot, and stay apart', () => {
    const { mould } = defaultProject()
    const at = (top: number) => keyGeometry({ mould }, 60, 0, top)
    for (const top of [200, 90, 70, 60, 50, 45, 40, 32, 28, 20]) {
      const { centres, straight, radius } = at(top)
      const half = straight / 2 + radius
      expect(centres[0][1] - half).toBeGreaterThanOrEqual(2.9)
      expect(centres[centres.length - 1][1] + half).toBeLessThanOrEqual(top - 2.9)
      if (centres.length > 1) expect(centres[1][1] - centres[0][1]).toBeGreaterThanOrEqual(2 * half + 3.99)
    }
    expect(at(200).straight).toBe(13)
    expect(at(32).centres).toHaveLength(1)
  })
  it('stay round in a design saved before they had a length', () => {
    const { keyLength, ...old } = { ...defaultProject().mould, keyRadius: 6, keyDepth: 2.4 }
    expect(keyLength).toBe(28)
    expect(normalizeProject({ mould: old }).mould).toMatchObject({ keyRadius: 6, keyLength: 12, keyDepth: 2.4 })
    expect(normalizeProject({}).mould.keyLength).toBe(28)
  })
})

describe('air release', () => {
  it('starts on for a one-piece mould only', () => {
    for (const mouldType of ['one-piece', 'three-part', 'four-part', 'five-part'] as const) expect(normalizeProject({ mouldType, mould: {} }).mould.airRelease).toBe(mouldType === 'one-piece')
    expect(normalizeProject({ mouldType: 'three-part', mould: { airRelease: true } }).mould.airRelease).toBe(true)
  })
  it('can be left out, and is when the foot is too small', () => {
    for (const mouldType of ['one-piece', 'three-part'] as const) {
      const off = buildMould(api, { ...project, mouldType, mould: { ...project.mould, airRelease: false } })
      expect(off.warnings).toEqual([])
      expect(off.pieces.some((p) => p.kind === 'plug')).toBe(false)
      const small = buildMould(api, normalizeProject({ mouldType, shape: { footDiameter: 20 }, taperedCup: { footDiameter: 15 }, mould: { airRelease: true } }))
      expect(small.warnings.some((x) => x.includes('air release'))).toBe(true)
      expect(small.pieces.some((p) => p.kind === 'plug')).toBe(false)
    }
  }, 30_000)
})

describe('buildMould', () => {
  it('returns the piece, the plaster parts and every PLA piece, with no warnings', () => {
    const r = buildMould(api, project)
    expect(r.warnings).toEqual([])
    expect(r.parts.map((p) => p.name)).toEqual(['side-a', 'side-b', 'foot'])
    expect(r.pieces.map((p) => `${p.name}×${p.count}`)).toEqual(['side-board×2', 'side-wall×4', 'side-clip-jaw×4', 'side-clip-handle×4', 'foot-board×1', 'foot-air-plug×1', 'foot-wall×2', 'foot-clip-jaw×2', 'foot-clip-handle×2'])
    expect(r.assembly).toHaveLength(22)
    const one = buildMould(api, { ...project, mouldType: 'one-piece' })
    expect(one.warnings).toEqual([])
    expect(one.pieces.map((p) => `${p.name}×${p.count}`)).toEqual(['one-piece-board×1', 'one-piece-air-plug×1', 'one-piece-wall×2', 'one-piece-clip-jaw×2', 'one-piece-clip-handle×2'])
    for (const p of r.pieces) expect(p.print.indices.length).toBeGreaterThan(0)
  })

  /** Settings far past their limits, which `normalizeProject` brings back to the edge of them. */
  const EXTREMES = [
    { mould: { plasterThickness: 15, keyRadius: 99, keyDepth: 0, keyInset: 0 } },
    { shape: { height: 20, footDiameter: 10, bellyDiameter: 10, rimDiameter: 10 }, mould: { boxWallThickness: 0.8 } },
    { shape: { height: 300, footDiameter: 250, bellyDiameter: 120, rimDiameter: 250 } },
    { mould: { edgeChamfer: 99, sandingAllowance: 99, boxWallThickness: 5 } },
    { mould: { edgeChamfer: 99, plasterThickness: 80, keyInset: 99, keyRadius: 3 } },
    { shape: { height: 20 }, mould: { plasterThickness: 80, keyRadius: 99, keyDepth: 99, edgeChamfer: 99, galleryHeight: 0 } },
    { shape: { footRingDepth: 99, footRingWidth: 0, footDiameter: 250 }, mould: { galleryHeight: 99, galleryLedge: 99, plasterThickness: 15, edgeChamfer: 99 } },
    { shape: { footRingDepth: 0, footRingWidth: 99, footDiameter: 10 }, mould: { galleryLedge: 0 } },
    { shape: { footRingDepth: 99, footRingWidth: 99, footDiameter: 10 } },
    { mould: { airSocketDiameter: 99 } },
    { mould: { edgeChamfer: 0, sandingAllowance: 0 } },
    { taperedCup: { height: 20, rimDiameter: 1, footDiameter: 1 }, mould: { plasterThickness: 15, boxWallThickness: 5, edgeChamfer: 99 } },
    { taperedCup: { height: 200, rimDiameter: 250, footDiameter: 250, footRadius: 99 } },
    { mould: { boxFloorThickness: 1.5, reliefSkin: 9, reliefCutWidth: 3, clipClearance: 0.5, boardClearance: 9 } },
    { mould: { boardClearance: 0 } },
  ]
  // One test for each kind of mould and block: together they take minutes, and GitHub's machines are slow.
  const KINDS = (['box', 'octagon', 'round'] as const).flatMap((blockShape) => ([['three-part', 'outside'], ['three-part', 'inset'], ['one-piece', 'outside']] as const).map(([mouldType, footStyle]) => ({ blockShape, mouldType, footStyle })))
  it.each(KINDS)('still builds at the clamped extremes: $blockShape, $mouldType, $footStyle foot', ({ blockShape, mouldType, footStyle }) => {
    for (const raw of EXTREMES) {
      // A wild shape may well need supports, and says so; everything must still come out valid.
      const { warnings } = buildMould(api, normalizeProject({ ...raw, mouldType, mould: { ...raw.mould, footStyle, blockShape } }))
      expect(warnings.filter((x) => !x.includes('supports') && !x.includes('air release') && !x.includes('plaster amounts')), JSON.stringify(raw)).toEqual([])
    }
  }, 120_000)
})

describe('shrinkage', () => {
  const old = JSON.parse(readFileSync(new URL('./fixtures/before-shrinkage.json', import.meta.url), 'utf8')) as { raw: object; built: { cavity: number; plaster: number; boards: number; foot: number[]; walls: number[] } }[]

  it('leaves designs saved before it was added as they were', () => {
    for (const { raw, built } of old) {
      // Every kind of mould started with an air valve then, and saved it.
      const p = normalizeProject({ ...raw, mould: { airRelease: true, boxFloorThickness: 4, clipClearance: 0.15, keyRadius: 6, keyDepth: 2.4, reliefCutCount: 3, hollowBoards: false, amountsOnWalls: false, ...(raw as { mould?: object }).mould } })
      expect(p.shrinkagePercent).toBe(0)
      const s = buildMouldSolids(api, p)
      // Recorded to 0.1 mm³. The keys have moved, so what carries them may differ by rounding: a few mm³ in a litre.
      const near = (is: number, was: number, within = 0.06) => expect(Math.abs(is - was), JSON.stringify(raw)).toBeLessThan(within)
      const sides = s.pours.filter((x) => x.name !== 'foot')
      near(s.cavity.volume(), built.cavity)
      // The keys have moved since, but each pair of sides still has as many bumps as hollows.
      near(sides.reduce((sum, x) => sum + x.plaster.volume(), 0), built.plaster, 10)
      // The relief cuts, the bead, the snaps and the seam have changed since, which the plaster never sees.
      near(sides.reduce((sum, x) => sum + x.board.volume(), 0) / built.boards, 1, 0.05)
      if (built.foot.length) [s.pours[2].plaster, s.pours[2].board].forEach((x, i) => near(x.volume() / built.foot[i], 1, i === 0 ? 0.0001 : 0.05))
      // An inset foot's walls are also thicker round the board, to hold the bead.
      s.print.filter((x) => x.kind !== 'board').forEach((x, i) => near(x.solid.volume() / built.walls[i], 1, x.name === 'foot-wall' && p.mould.footStyle === 'inset' ? 0.2 : 0.05))
      deleteSolids(s)
    }
  }, 30_000)

  it('makes the pot bigger by 1 / (1 - shrinkage), and nothing else', () => {
    for (const mouldType of ['three-part', 'one-piece'] as const) {
      const at = (shrinkagePercent: number) => buildMouldSolids(api, { ...project, mouldType, shrinkagePercent })
      const [plain, grown] = [at(0), at(12)]
      const [a, b] = [plain.shape.boundingBox(), grown.shape.boundingBox()]
      expect(b.max[2]).toBeCloseTo(80 / 0.88, 3)
      expect(b.max[0] / a.max[0]).toBeCloseTo(1 / 0.88, 5)
      expect(grown.shape.volume() / plain.shape.volume()).toBeCloseTo(0.88 ** -3, 4)
      // Plaster beside and under the pot, the slip well and the keys keep their size.
      const beside = (s: MouldSolids, x: number) => s.pours[0].foot.halfWidth - x
      if (mouldType === 'three-part') {
        expect(beside(grown, b.max[0])).toBeCloseTo(project.mould.plasterThickness, 3)
        expect(grown.pours[0].foot.zMax - b.max[2]).toBeCloseTo(project.mould.galleryHeight, 3)
        expect(grown.keys!.radius).toBe(plain.keys!.radius)
        expect(grown.keys!.depth).toBe(plain.keys!.depth)
        expect(grown.pours[2].foot.depth).toBe(project.mould.plasterThickness)
        // The foot ring is part of the pot.
        expect(grown.shape.rayCast([0, 0.01, -1], [0, 0.01, 200])[0].position[2]).toBeCloseTo(project.shape.footRingDepth / 0.88, 3)
      } else expect(grown.pours[0].foot.depth - b.max[2]).toBeCloseTo(project.mould.plasterThickness + project.mould.galleryHeight, 3)
      deleteSolids(plain)
      deleteSolids(grown)
    }
  })

  it('checks the box and builds cleanly at the size in the mould', () => {
    for (const mouldType of ['three-part', 'one-piece'] as const)
      for (const shrinkagePercent of [12, 40]) expect(buildMould(api, { ...project, mouldType, shrinkagePercent }).warnings).toEqual([])
    // 100 mm fired fits the small box as it is, but not once it is made bigger.
    const small = { mould: { boxSize: 'small' }, shape: { height: 100 } }
    const note = (shrinkagePercent: number) => buildMould(api, normalizeProject({ ...small, shrinkagePercent })).warnings.join()
    expect(note(0)).toBe('')
    expect(note(12)).toContain('too big for the small box')
  }, 30_000)
})

describe('normalizeProject', () => {
  it('fills missing fields and clamps bad ones', () => {
    const p = normalizeProject({ shape: { height: -5, rimDiameter: 'x' }, mould: { keyRadius: 1000, keyClearance: NaN, reliefSkin: 50 } })
    expect(p.shape.height).toBe(20)
    expect(p.shape.rimDiameter).toBe(defaultProject().shape.rimDiameter)
    expect(p.mould.keyRadius).toBeLessThanOrEqual((p.mould.plasterThickness - 4) / 2)
    expect(p.mould.keyClearance).toBe(0.3)
    expect(p.mould.keyInset).toBeGreaterThanOrEqual(p.mould.keyRadius + 2)
    expect(p.mould.reliefSkin).toBeLessThanOrEqual(p.mould.boxFloorThickness - 0.5)
    expect(normalizeProject(null)).toEqual(defaultProject())
    expect(normalizeProject(undefined).shrinkagePercent).toBe(12)
    expect(normalizeProject({}).shrinkagePercent).toBe(0)
    expect(normalizeProject({ shrinkagePercent: 90 }).shrinkagePercent).toBe(40)
  })
})
