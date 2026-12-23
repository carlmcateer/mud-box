import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, toArrays, type ManifoldApi } from '../geom/manifold'
import { defaultProject, normalizeProject } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, type MouldSolids } from './mould'
import type { MeshArrays } from './types'

let api: ManifoldApi
let solids: MouldSolids
const project = defaultProject()
const { plasterThickness: t, boxWallThickness: w, boxFloorThickness: f, keyClearance: c } = project.mould
const h = project.shape.height

beforeAll(async () => {
  api = await loadManifold()
  solids = buildMouldSolids(api, project)
})
afterAll(() => deleteSolids(solids))

const [partA, partB] = [0, 1].map((i) => () => solids.parts[i])
const blockVolume = () => {
  const { min, max } = solids.block
  return (max[0] - min[0]) * (max[1] - min[1]) * (max[2] - min[2])
}
const using = <T>(m: Manifold, fn: (m: Manifold) => T): T => {
  try {
    return fn(m)
  } finally {
    m.delete()
  }
}

/** Largest angle (degrees past vertical) of any downward-facing triangle that is not on the bed. */
function worstOverhang({ positions: p, indices: ix }: MeshArrays): number {
  let worst = 0
  for (let i = 0; i < ix.length; i += 3) {
    const [a, b, cc] = [ix[i] * 3, ix[i + 1] * 3, ix[i + 2] * 3]
    if (Math.max(p[a + 2], p[b + 2], p[cc + 2]) < 0.01) continue // on the bed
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

describe('mould solids', () => {
  it('every plaster part and box is one valid solid with no holes through it', () => {
    for (const p of solids.parts) {
      for (const s of [p.plaster, p.box, p.boxPrint]) {
        expect(s.status()).toBe('NoError')
        expect(s.genus()).toBe(0)
        expect(pieceCount(s)).toBe(1)
      }
    }
  })

  it('the two plaster parts do not overlap', () => {
    const overlap = using(partA().plaster.intersect(partB().plaster), (m) => m.volume())
    expect(overlap).toBeLessThan(1)
  })

  it('plaster plus piece fills the block, less only the key clearance', () => {
    const filled = using(api.Manifold.union([partA().plaster, partB().plaster, solids.shape]), (m) => m.volume())
    expect(Math.abs(filled - blockVolume()) / blockVolume()).toBeLessThan(0.005)
    expect(filled).toBeLessThan(blockVolume())
  })

  it('the cavity matches the piece', () => {
    const block = api.Manifold.cube(
      solids.block.max.map((v, i) => v - solids.block.min[i]) as [number, number, number],
    ).translate(solids.block.min)
    const plaster = api.Manifold.union(partA().plaster, partB().plaster)
    const cavity = block.subtract(plaster)
    // The cavity is the piece plus the thin key clearance shells.
    const keys = solids.keys
    const clearance = keys.centres.length * capVolumeDifference(keys.sphereRadius, c, project.mould.keyDepth)
    expect(cavity.volume()).toBeCloseTo(solids.shape.volume() + clearance, -1)
    const piece = using(cavity.intersect(solids.shape), (m) => m.volume())
    expect(piece / solids.shape.volume()).toBeGreaterThan(0.999)
    for (const m of [block, plaster, cavity]) m.delete()
  })

  it('each key bump sits in its hollow with the set clearance all round', () => {
    const slab = api.Manifold.cube([1000, 50, 1000]).translate([-500, 0.001, -500])
    const bumps = partB().plaster.intersect(slab)
    expect(pieceCount(bumps)).toBe(4)
    const gap = bumps.minGap(partA().plaster, 2)
    expect(gap).toBeGreaterThan(c - 0.05)
    expect(gap).toBeLessThan(c + 0.05)
    slab.delete()
    bumps.delete()
  })

  it('box walls and floor have the set thickness', () => {
    const { min, max } = solids.block
    for (const p of solids.parts) {
      const bb = p.box.boundingBox()
      expect(bb.max[0] - bb.min[0]).toBeCloseTo(max[0] - min[0] + 2 * w, 3)
      expect(bb.max[2] - bb.min[2]).toBeCloseTo(h + t + 2 * w, 3)
      expect(bb.max[1] - bb.min[1]).toBeCloseTo(max[1] + p.floorThickness, 3)
    }
    expect(partA().floorThickness).toBe(f)
  })

  it("side B's key dips leave floor under them", () => {
    const b = partB()
    // Probe straight down through each key centre from above the box floor (cup space: from +y towards -y).
    for (const [x, z] of solids.keys.centres) {
      const hits = b.box.rayCast([x, b.floorThickness + 1, z], [x, -1, z]).map((hit) => hit.position[1])
      // Entering at the bed side, then leaving at the bottom of the dip: material between them.
      const top = Math.max(...hits)
      const dipBottom = Math.min(...hits)
      expect(top).toBeCloseTo(b.floorThickness, 3)
      expect(top - (project.mould.keyDepth - c)).toBeGreaterThanOrEqual(1.2 - 1e-6)
      expect(dipBottom).toBeCloseTo(project.mould.keyDepth - c, 1)
    }
  })

  it('boxes lie flat and print without supports', () => {
    for (const p of solids.parts) {
      const bb = p.boxPrint.boundingBox()
      expect(bb.min[2]).toBeCloseTo(0, 6)
      expect(worstOverhang(toArrays(p.boxPrint))).toBeLessThanOrEqual(45)
    }
  })
})

/** Volume of the clearance between a key hollow (sphere radius r) and its bump (r - c), both cut at y = 0. */
function capVolumeDifference(r: number, c: number, depth: number): number {
  const cap = (radius: number, height: number) => (Math.PI * height * height * (3 * radius - height)) / 3
  return cap(r, depth) - cap(r - c, depth - c)
}

describe('buildMould', () => {
  it('returns meshes for the piece and both parts, with no warnings', () => {
    const r = buildMould(api, project)
    expect(r.warnings).toEqual([])
    expect(r.parts.map((p) => p.name)).toEqual(['side-a', 'side-b'])
    for (const p of r.parts) {
      expect(p.boxPrint.indices.length).toBeGreaterThan(0)
      expect(p.plasterVolume).toBeGreaterThan(0)
    }
  })

  it('still builds at the clamped extremes', () => {
    for (const raw of [
      { mould: { plasterThickness: 15, keyRadius: 99, keyDepth: 0, keyInset: 0 } },
      { shape: { height: 20, footDiameter: 10, bellyDiameter: 10, rimDiameter: 10 }, mould: { boxWallThickness: 0.6 } },
      { shape: { height: 300, footDiameter: 250, bellyDiameter: 120, rimDiameter: 250 } },
    ]) {
      expect(buildMould(api, normalizeProject(raw)).warnings).toEqual([])
    }
  })
})

describe('normalizeProject', () => {
  it('fills missing fields and clamps bad ones', () => {
    const p = normalizeProject({ shape: { height: -5, rimDiameter: 'x' }, mould: { keyRadius: 1000, keyClearance: NaN } })
    expect(p.shape.height).toBe(20)
    expect(p.shape.rimDiameter).toBe(defaultProject().shape.rimDiameter)
    expect(p.mould.keyRadius).toBeLessThanOrEqual((p.mould.plasterThickness - 4) / 2)
    expect(p.mould.keyClearance).toBe(0.3)
    expect(p.mould.keyInset).toBeGreaterThanOrEqual(p.mould.keyRadius + 2)
    expect(normalizeProject(null)).toEqual(defaultProject())
  })
})
