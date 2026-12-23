import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { defaultProject, MIN_DRAFT, normalizeProject, RAIL } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, type MouldSolids } from './mould'
import { blockOutline } from './casting'
import { minDraft, taperedProfile } from './shape'
import type { MeshArrays } from './types'

let api: ManifoldApi
let solids: MouldSolids
let onePiece: MouldSolids
const project = defaultProject()
const { plasterThickness: t, boxWallThickness: w, boxFloorThickness: f, keyClearance: c, clipClearance: k, reliefSkin, edgeChamfer, sandingAllowance } = project.mould
const h = project.shape.height

beforeAll(async () => {
  api = await loadManifold()
  solids = buildMouldSolids(api, project)
  onePiece = buildMouldSolids(api, { ...project, mouldType: 'one-piece' })
})
afterAll(() => {
  deleteSolids(solids)
  deleteSolids(onePiece)
})

const A = () => solids.sides[0]
const B = () => solids.sides[1]
/** Area of the bevelled block's outline, `inset` in from its sides, by the shoelace formula. */
const outlineArea = (b: MouldSolids['block'], y0: number, inset: number, squareHigh: boolean) => {
  const foot = { halfWidth: b.max[0], zMin: b.min[2], zMax: b.max[2], depth: b.max[1] - y0, squareRimEdge: squareHigh }
  const q = blockOutline(foot, edgeChamfer, inset, squareHigh)
  return Math.abs(q.reduce((sum, [x, z], i) => sum + x * q[(i + 1) % q.length][1] - q[(i + 1) % q.length][0] * z, 0)) / 2
}
/** Volume of one finished pour, piece included. The area is quadratic in height across a bevel, so Simpson is exact. */
const bevelledVolume = (b: MouldSolids['block'], squareHigh: boolean) => {
  const e = edgeChamfer
  const bevel = (sq: boolean) => {
    // With a square rim edge the section between isn't an offset outline, so take the mean of its ends (close enough).
    const mid = sq ? null : outlineArea(b, 0, e / 2, false)
    const [a0, a1] = [outlineArea(b, 0, 0, false), outlineArea(b, 0, e, sq)]
    return mid === null ? (e * (a0 + a1)) / 2 : (e / 6) * (a0 + 4 * mid + a1)
  }
  return outlineArea(b, 0, 0, false) * (b.max[1] - 2 * e) + bevel(squareHigh) + bevel(false)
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

/** Volume of the clearance between a key hollow (sphere radius r) and its bump (r - c), both cut at y = 0. */
function capVolumeDifference(r: number, cl: number, depth: number): number {
  const cap = (radius: number, height: number) => (Math.PI * height * height * (3 * radius - height)) / 3
  return cap(r, depth) - cap(r - cl, depth - cl)
}

describe('plaster parts', () => {
  it('are each one valid solid with no holes through it', () => {
    for (const s of solids.sides) {
      expect(s.plaster.status()).toBe('NoError')
      expect(s.plaster.genus()).toBe(0)
      expect(pieceCount(s.plaster)).toBe(1)
    }
  })

  it('do not overlap', () => {
    expect(overlap(A().plaster, B().plaster)).toBeLessThan(1)
  })

  it('fill the block with the piece, less only the key clearance', () => {
    const filled = using(api.Manifold.union([A().plaster, B().plaster, solids.shape]), (m) => m.volume())
    const whole = 2 * bevelledVolume(solids.block, true)
    expect(Math.abs(filled - whole) / whole).toBeLessThan(0.005)
    expect(filled).toBeLessThan(whole)
  })

  it('leave a cavity that matches the piece', () => {
    const block = api.Manifold.cube(solids.block.max.map((v, i) => v - solids.block.min[i]) as [number, number, number]).translate(solids.block.min)
    const plaster = api.Manifold.union(A().plaster, B().plaster)
    // Everything the plaster leaves empty, short of the bevels.
    const { min, max } = solids.block
    const y = max[1] - edgeChamfer - 1
    const outline = blockOutline({ halfWidth: max[0], zMin: min[2], zMax: max[2], depth: max[1], squareRimEdge: true }, edgeChamfer, edgeChamfer + 0.5, true)
    const core = api.Manifold.hull(outline.flatMap(([x, z]): [number, number, number][] => [[x, -y, z], [x, y, z]]))
    const cavity = using(block.subtract(plaster), (m) => m.intersect(core))
    core.delete()
    const clearance = solids.keys!.centres.length * capVolumeDifference(solids.keys!.sphereRadius, c, project.mould.keyDepth)
    expect(cavity.volume()).toBeCloseTo(solids.shape.volume() + clearance, -1)
    expect(overlap(cavity, solids.shape) / solids.shape.volume()).toBeGreaterThan(0.999)
    for (const m of [block, plaster, cavity]) m.delete()
  })

  it('register: each key bump sits in its hollow with the set clearance all round', () => {
    const slab = api.Manifold.cube([1000, 50, 1000]).translate([-500, 0.001, -500])
    const bumps = B().plaster.intersect(slab)
    expect(pieceCount(bumps)).toBe(4)
    const gap = bumps.minGap(A().plaster, 2)
    expect(gap).toBeGreaterThan(c - 0.05)
    expect(gap).toBeLessThan(c + 0.05)
    slab.delete()
    bumps.delete()
  })
})

describe.each([
  ['two-part', () => solids],
  ['one-piece', () => onePiece],
] as const)('PLA pieces, %s mould', (type, get) => {
  it('are each one valid solid', () => {
    const mould = get()
    // In the two-part mould the axis relief cut runs out through the half-piece's rim end (which a wall covers), so
    // those boards have one tunnel. A clip jaw has one for its handle. Nothing else has a hole through it.
    const boardGenus = type === 'two-part' ? 1 : 0
    const all: [Manifold, number][] = [
      ...mould.sides.flatMap((s): [Manifold, number][] => [[s.board, boardGenus], ...[...s.walls, ...s.handles, s.plaster, s.poured].map((x): [Manifold, number] => [x, 0]), ...s.clips.map((x): [Manifold, number] => [x, 1])]),
      ...mould.print.map((p): [Manifold, number] => [p.solid, p.kind === 'board' ? boardGenus : p.kind === 'clip' ? 1 : 0]),
    ]
    for (const [x, genus] of all) {
      expect(x.status()).toBe('NoError')
      expect(pieceCount(x)).toBe(1)
      expect(x.genus()).toBe(genus)
    }
  })

  it('fit together with no clashes, and leave the plaster clear', () => {
    for (const s of get().sides) {
      const all = [s.board, ...s.walls, ...s.clips, ...s.handles, s.poured]
      all.forEach((a, i) => all.slice(i + 1).forEach((b) => expect(overlap(a, b)).toBeLessThan(0.01)))
    }
  })

  it('close every side of the poured plaster except the open top', () => {
    for (const s of get().sides) {
      // Nudge the plaster each way: it must run into PLA across most of that face. Upwards it is free to rise only
      // once the walls are off, because they hook over the chamfer.
      const pla = api.Manifold.union([s.board, ...s.walls])
      const bb = s.poured.boundingBox()
      const [sx, sy, sz] = bb.max.map((v, i) => v - bb.min[i])
      for (const d of [-0.1, 0.1]) {
        expect(moved(s.poured, [d, 0, 0], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sy * sz * 0.8)
        expect(moved(s.poured, [0, 0, d], (m) => overlap(m, pla))).toBeGreaterThan(0.1 * sx * sy * (type === 'two-part' ? 0.6 : 0.8))
      }
      pla.delete()
    }
  })

  it('bevel every outside edge of the plaster, bar the seam across the rim', () => {
    const mould = get()
    const { min, max } = mould.block
    const zMid = (min[2] + max[2]) / 2
    const e = edgeChamfer
    for (const s of mould.sides) {
      const solid = (x: number, y: number, z: number) => {
        const probe = api.Manifold.cube([0.1, 0.1, 0.1], true).translate([x, s.side * y, z])
        const v = overlap(probe, s.plaster) / 0.001
        probe.delete()
        return v
      }
      // Points just outside and just inside the middle of each bevel, whose face crosses both sides e/2 in.
      const [out, inn] = [e / 2 - 0.3, e / 2 + 0.3]
      const yMid = max[1] / 2
      const edges: ((d: number) => [number, number, number])[] = [-1, 1].flatMap((sx) => {
        const x = (d: number) => sx * (max[0] - d)
        return [
          (d: number): [number, number, number] => [x(d), yMid, min[2] + d],
          (d: number): [number, number, number] => [x(d), yMid, max[2] - d],
          (d: number): [number, number, number] => [x(d), d, zMid],
          (d: number): [number, number, number] => [x(d), max[1] - d, zMid],
        ]
      })
      edges.push((d) => [0, d, min[2] + d], (d) => [0, max[1] - d, min[2] + d], (d) => [0, max[1] - d, max[2] - d])
      if (type === 'one-piece') edges.push((d) => [0, d, max[2] - d])
      // The seam's rim edge stays square beside the cup.
      else expect(solid(project.shape.rimDiameter / 2 + 3, 0.1, max[2] - 0.1)).toBeGreaterThan(0.99)
      for (const at of edges) {
        expect(solid(...at(out))).toBeLessThan(0.01)
        expect(solid(...at(inn))).toBeGreaterThan(0.99)
      }
    }
  })

  it('chamfer the plaster at 45° and add a straight collar to sand off', () => {
    const mould = get()
    const { min, max } = mould.block
    for (const s of mould.sides) {
      const at = (y: number, m: Manifold) => {
        const slab = api.Manifold.cube([1000, 0.002, 1000]).translate([-500, s.side * y - 0.001, -500])
        const cut = m.intersect(slab)
        const bb = cut.boundingBox()
        slab.delete()
        cut.delete()
        return [bb.max[0] - bb.min[0], bb.max[2] - bb.min[2]]
      }
      const [a, b] = [max[0] - min[0], max[2] - min[2]]
      const depth = max[1]
      for (const [y, inset] of [[depth - edgeChamfer - 1, 0], [depth - edgeChamfer / 2, edgeChamfer / 2], [depth + 1, edgeChamfer], [depth + sandingAllowance - 0.01, edgeChamfer]]) {
        const [x, z] = at(y, s.poured)
        expect(x).toBeCloseTo(a - 2 * inset, 1)
        expect(z).toBeCloseTo(b - 2 * inset, 1)
      }
      // Sanded back, the part ends exactly at the chamfer's top edge.
      const bb = s.plaster.boundingBox()
      expect(s.side > 0 ? bb.max[1] : -bb.min[1]).toBeCloseTo(depth, 3)
    }
  })

  it('walls have the set thickness all the way up, and stand as high as the poured plaster', () => {
    const mould = get()
    const { min, max } = mould.block
    const wall = mould.sides[0].walls[0]
    const bb = wall.boundingBox()
    expect(bb.max[1] - bb.min[1]).toBeCloseTo(max[1] + sandingAllowance, 3)
    expect(bb.max[2] - bb.min[2]).toBeCloseTo(max[2] - min[2] + 2 * w + 2 * RAIL.length, 3)
    const zMid = (min[2] + max[2]) / 2
    const across = (y: number) => {
      const xs = wall.rayCast([min[0] - 20, y, zMid], [0, y, zMid]).map((hit) => hit.position[0])
      return Math.max(...xs) - Math.min(...xs)
    }
    expect(across(10)).toBeCloseTo(w, 3)
    expect(across(max[1] + sandingAllowance - 0.5)).toBeCloseTo(w, 3)
    // On the 45° lean the horizontal width is √2 times the thickness.
    expect(across(max[1] - edgeChamfer / 2) / Math.SQRT2).toBeCloseTo(w, 2)
  })

  it('clips hold the rails with the set clearance, slide off along them, and cannot come off sideways', () => {
    for (const s of get().sides) {
      const rails = api.Manifold.union(s.walls[0], s.walls[1])
      const top = get().block.max[1] + sandingAllowance
      const below = api.Manifold.cube([1000, top - 0.5, 1000]).translate([-500, s.side > 0 ? 0 : -top + 0.5, -500])
      for (const [i, clip] of s.clips.entries()) {
        // The cap rests on the rail ends; everywhere else the clip clears the rails by the set gap.
        const gap = using(clip.intersect(below), (m) => m.minGap(rails, 1))
        expect(gap).toBeGreaterThan(k - 0.02)
        expect(gap).toBeLessThan(k + 0.02)
        for (const d of [5, 40, top + 1]) expect(moved(clip, [0, s.side * d, 0], (m) => overlap(m, rails))).toBeLessThan(0.01)
        expect(moved(clip, [0, 0, i === 0 ? -1 : 1], (m) => overlap(m, rails))).toBeGreaterThan(1)
        expect(moved(clip, [1, 0, 0], (m) => overlap(m, rails))).toBeGreaterThan(1)
        expect(moved(clip, [0, -s.side * 0.5, 0], (m) => overlap(m, rails))).toBeGreaterThan(1)
      }
      below.delete()
      rails.delete()
    }
  })

  it('clip handles are locked in their jaws, and slide off the rails with them', () => {
    for (const s of get().sides) {
      const rails = api.Manifold.union(s.walls[0], s.walls[1])
      s.clips.forEach((jaw, i) => {
        const handle = s.handles[i]
        // Pulling up bears on the barbs, pushing down on the grip; it can't tip out of the tunnel either.
        for (const v of [[0, s.side, 0], [0, -s.side, 0], [1, 0, 0], [0, 0, 1], [0, 0, -1]] as [number, number, number][])
          expect(moved(handle, v, (m) => overlap(m, jaw))).toBeGreaterThan(5)
        for (const d of [5, 40, 200]) expect(moved(handle, [0, s.side * d, 0], (m) => overlap(m, rails))).toBeLessThan(0.01)
      })
      rails.delete()
    }
  })

  it('pegs stop a closed ring of walls shifting', () => {
    for (const s of get().sides) {
      const ring = api.Manifold.union(s.walls[0], s.walls[1])
      for (const v of [[0.6, 0, 0], [-0.6, 0, 0], [0, 0, 0.6], [0, 0, -0.6]] as [number, number, number][])
        expect(moved(ring, v, (m) => overlap(m, s.board))).toBeGreaterThan(0.1)
      ring.delete()
    }
  })

  it('come apart after the pour: walls slide off sideways, then the plaster lifts off the board', () => {
    for (const s of get().sides) {
      const rest = api.Manifold.union([s.board, s.poured])
      for (const [i, wall] of s.walls.entries())
        for (const d of [0.1, 1, 3, 10, 30, 80]) expect(moved(wall, [(i === 0 ? -1 : 1) * d, 0, 0], (m) => overlap(m, rest))).toBeLessThan(0.01)
      rest.delete()
      for (const d of [0.1, 1, 5, 20, 60]) expect(moved(s.poured, [0, s.side * d, 0], (m) => overlap(m, s.board))).toBeLessThan(0.01)
    }
  })

  it('relief cuts run the length of the board and leave the set skin under the plaster', () => {
    const mould = get()
    expect(mould.reliefCuts).toHaveLength(3)
    for (const s of mould.sides) {
      const { min, max } = s.board.boundingBox()
      const [below, above] = s.side > 0 ? [min[1] - 1, max[1] + 1] : [max[1] + 1, min[1] - 1]
      for (const x of mould.reliefCuts) {
        const yCut = -s.side * (reliefSkin + 0.3)
        expect(s.board.rayCast([x, yCut, min[2] - 1], [x, yCut, max[2] + 1])).toHaveLength(0)
        // Beside the piece at each end of the plaster, and through the middle of it.
        const zs = type === 'two-part' ? [-t / 2, project.shape.bellyHeight, -t + 0.5, h - 0.5] : [mould.block.min[2] + 2, 0, mould.block.max[2] - 2]
        for (const z of zs) {
          const ys = s.board.rayCast([x, below, z], [x, above, z]).map((hit) => hit.position[1])
          expect(ys).toHaveLength(2)
          expect(Math.abs(ys[1] - ys[0])).toBeCloseTo(reliefSkin, 2)
        }
      }
    }
  })

  it('lie flat and print without supports', () => {
    const mould = get()
    const cut = (x: number) => mould.reliefCuts.some((u) => Math.abs(x - u) <= project.mould.reliefCutWidth / 2 + 0.01)
    for (const { name, kind, solid } of mould.print) {
      expect(solid.boundingBox().min[2], name).toBeCloseTo(0, 6)
      // Relief-cut ceilings are 1 mm bridges, which print fine.
      expect(worstOverhang(toArrays(solid), kind === 'board' ? cut : undefined), name).toBeLessThanOrEqual(45.01)
    }
  })
})

describe('two-part boards', () => {
  it('have the set thickness, and side B has floor under its key dips', () => {
    expect(A().floorThickness).toBe(f)
    for (const [x, z] of solids.keys!.centres) {
      const ys = B().board.rayCast([x, B().floorThickness + 1, z], [x, -1, z]).map((hit) => hit.position[1])
      expect(Math.max(...ys)).toBeCloseTo(B().floorThickness, 3)
      expect(Math.min(...ys)).toBeCloseTo(project.mould.keyDepth - c, 1)
      expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThanOrEqual(1.2 - 1e-6)
    }
  })
})

describe('one-piece mould', () => {
  it('has a cavity that matches the cup, which pulls straight out of it', () => {
    const [s] = onePiece.sides
    expect(overlap(s.plaster, onePiece.shape)).toBeLessThan(0.01)
    // Out of the mould is -y in cast space (the opening faces the board).
    for (const d of [0.1, 1, 10, 40]) expect(moved(onePiece.shape, [0, -d, 0], (m) => overlap(m, s.plaster))).toBeLessThan(0.01)
    // Any other way it touches plaster at once.
    expect(moved(onePiece.shape, [0, 0.1, 0], (m) => overlap(m, s.plaster))).toBeGreaterThan(10)
    expect(s.plaster.volume()).toBeCloseTo(bevelledVolume(onePiece.block, false) - onePiece.shape.volume(), -1)
  })

  it('never lets the cup lose its draft', () => {
    expect(onePiece.draftAngle).toBeCloseTo((Math.atan(10 / 80) * 180) / Math.PI, 3)
    for (const taperedCup of [{ footDiameter: 500 }, { height: 200, rimDiameter: 20, footDiameter: 90 }, { height: 20, rimDiameter: 250, footDiameter: 15, footRadius: 99 }]) {
      const p = normalizeProject({ taperedCup })
      expect(minDraft(taperedProfile(p.taperedCup))).toBeGreaterThanOrEqual(MIN_DRAFT - 1e-6)
    }
  })
})

describe('buildMould', () => {
  it('returns the piece, both plaster parts and every PLA piece, with no warnings', () => {
    const r = buildMould(api, project)
    expect(r.warnings).toEqual([])
    expect(r.parts.map((p) => p.name)).toEqual(['side-a', 'side-b'])
    expect(r.pieces.map((p) => `${p.name}×${p.count}`)).toEqual(['board-side-a×1', 'board-side-b×1', 'wall-left×2', 'wall-right×2', 'clip-jaw×4', 'clip-handle×4'])
    expect(r.assembly).toHaveLength(14)
    const one = buildMould(api, { ...project, mouldType: 'one-piece' })
    expect(one.warnings).toEqual([])
    expect(one.pieces.map((p) => `${p.name}×${p.count}`)).toEqual(['one-piece-board×1', 'one-piece-wall×2', 'one-piece-clip-jaw×2', 'one-piece-clip-handle×2'])
    for (const p of r.pieces) expect(p.print.indices.length).toBeGreaterThan(0)
  })

  it('still builds at the clamped extremes', () => {
    for (const raw of [
      { mould: { plasterThickness: 15, keyRadius: 99, keyDepth: 0, keyInset: 0 } },
      { shape: { height: 20, footDiameter: 10, bellyDiameter: 10, rimDiameter: 10 }, mould: { boxWallThickness: 0.8 } },
      { shape: { height: 300, footDiameter: 250, bellyDiameter: 120, rimDiameter: 250 } },
      { mould: { edgeChamfer: 99, sandingAllowance: 99, boxWallThickness: 5 } },
      { mould: { edgeChamfer: 99, plasterThickness: 80, keyInset: 99, keyRadius: 3 } },
      { mould: { edgeChamfer: 0, sandingAllowance: 0 } },
      { taperedCup: { height: 20, rimDiameter: 1, footDiameter: 1 }, mould: { plasterThickness: 15, boxWallThickness: 5, edgeChamfer: 99 } },
      { taperedCup: { height: 200, rimDiameter: 250, footDiameter: 250, footRadius: 99 } },
      { mould: { boxFloorThickness: 1.5, reliefSkin: 9, reliefCutWidth: 3, clipClearance: 0.5 } },
    ]) {
      for (const mouldType of ['two-part', 'one-piece']) expect(buildMould(api, normalizeProject({ ...raw, mouldType })).warnings, JSON.stringify([mouldType, raw])).toEqual([])
    }
  })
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
  })
})
