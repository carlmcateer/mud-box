import type { Manifold } from 'manifold-3d'
import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { defaultProject, HOLLOW, normalizeProject, SEAL } from './defaults'
import { buildMould, buildMouldSolids, deleteSolids, pieceCount, type MouldSolids } from './mould'
import type { MouldType, Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const design = (mouldType: MouldType, mould: object = {}, rest: Partial<Project> = {}) => {
  const d = defaultProject()
  return normalizeProject({ ...d, mouldType, ...rest, mould: { ...d.mould, ...mould } })
}
const volume = (m: Manifold) => {
  const v = m.volume()
  m.delete()
  return v
}
const overlap = (a: Manifold, b: Manifold) => volume(a.intersect(b))
const moved = (a: Manifold, by: [number, number, number], b: Manifold) => {
  const m = a.translate(by)
  const v = overlap(m, b)
  m.delete()
  return v
}
const floor = (s: MouldSolids) => s.pours[0].floorThickness
const withMould = (p: Project, check: (s: MouldSolids) => void) => {
  const s = buildMouldSolids(api, p)
  check(s)
  deleteSolids(s)
}

describe.each(['three-part', 'four-part', 'five-part'] as const)('a hollow side board: %s', (mouldType) => {
  it('is a shell, as thick as set, with thinner lines where it bends', () => {
    for (const shellThickness of [HOLLOW.shell.min, 3, 5])
      withMould(design(mouldType, { shellThickness }), (s) => {
        const { board, foot } = s.pours[0]
        // Out from the axis, clear of the bars and the plate.
        const shellAt = (degrees: number, z: number) => {
          const [x, y] = [Math.sin((degrees * Math.PI) / 180), Math.cos((degrees * Math.PI) / 180)]
          const r = board.rayCast([x * 9, y * 9, z], [x * 300, y * 300, z]).map((hit) => Math.hypot(hit.position[0], hit.position[1])).sort((a, b) => a - b)
          return r[1] - r[0]
        }
        for (const z of [20, 45, 70]) {
          // Straight across, so a little more than the thickness where the pot leans.
          expect(shellAt(10, z)).toBeGreaterThan(shellThickness - 0.05)
          expect(shellAt(10, z)).toBeLessThan(shellThickness * 1.2)
          expect(shellAt(0.3, z)).toBeGreaterThan(HOLLOW.notch.leaves - 0.05)
          expect(shellAt(0.3, z)).toBeLessThan(shellAt(10, z) - 0.8)
        }
        // Open from end to end, or the two halves couldn't be squeezed together.
        for (let z = foot.zMin + 0.25; z < foot.zMax; z += 1) expect(board.rayCast([0.3, 9, z], [0.3, 300, z]).length % 2, `z ${z.toFixed(1)}`).toBe(0)
        // The notches stop short of both ends, so they never reach the bead's groove.
        for (const z of [foot.zMin + 2.5, foot.zMax - 2.5]) expect(Math.abs(shellAt(0.3, z) - shellAt(10, z))).toBeLessThan(0.1)
      })
  })

  it('has a bead on the walls in a groove round the pot, at both ends, that clears as they spring', () => {
    withMould(design(mouldType), (s) => {
      const { board, walls, poured, foot } = s.pours[0]
      const ring = api.Manifold.union(walls[0], walls[1])
      expect(overlap(ring, board)).toBeLessThan(0.01)
      expect(overlap(ring, poured)).toBeLessThan(0.01)
      foot.seals!.forEach((r, i) => {
        // Look along the pot at the middle of the bead: it stands in from the wall by its height, and the board gives way.
        for (const degrees of [15, 40]) {
          const [x, y] = [r * Math.sin((degrees * Math.PI) / 180), r * Math.cos((degrees * Math.PI) / 180)]
          const near = (m: Manifold) => {
            const zs = m.rayCast([x, y, foot.zMin - 20], [x, y, foot.zMax + 20]).map((hit) => hit.position[2])
            const end = i === 0 ? foot.zMin : foot.zMax
            return Math.min(...zs.filter((z) => (i === 0 ? z > end - 0.5 : z < end + 0.5)).map((z) => Math.abs(z - end)))
          }
          expect(near(ring)).toBeCloseTo(SEAL.height, 1)
          expect(near(board)).toBeCloseTo(SEAL.height + defaultProject().mould.boardClearance, 1)
        }
      })
      // It is one bead with the ridge along the board: what stands in from each end of a wall is a single piece.
      for (const plane of [walls[0].trimByPlane([0, 0, 1], foot.zMin + 0.05), walls[0].trimByPlane([0, 0, -1], 0.05 - foot.zMax)]) {
        const round = Math.max(...foot.seals!)
        const near = Math.abs(plane.boundingBox().min[2] - foot.zMin) < 0.1 ? 1 : -1
        const end = near > 0 ? foot.zMin : foot.zMax
        const slab = api.Manifold.cube([2 * foot.halfWidth - 16, round + 2 + floor(s), 0.5]).translate([8 - foot.halfWidth, -floor(s) - 1, near > 0 ? end + 0.05 : end - 0.55])
        const inner = plane.intersect(slab)
        const parts = inner.decompose()
        expect(parts).toHaveLength(1)
        expect(parts[0].boundingBox().max[1]).toBeGreaterThan(round)
        expect(parts[0].boundingBox().min[1]).toBeLessThan(-floor(s) / 2)
        for (const m of [plane, slab, inner, ...parts]) m.delete()
      }
      ring.delete()
      // The plaster still lifts straight off.
      for (const up of [0.5, 5, 40]) expect(moved(poured, [0, up, 0], board)).toBeLessThan(0.01)
    })
  })

  it('has two bars to squeeze, with room for fingers behind them', () => {
    withMould(design(mouldType), (s) => {
      const { board, foot, grips, floorThickness } = s.pours[0]
      expect(grips).toBeTruthy()
      const { gap, hole, along } = grips!
      expect(hole[1] - hole[0]).toBeGreaterThanOrEqual(15)
      expect(along[1] - along[0]).toBeGreaterThanOrEqual(HOLLOW.finger.shortest)
      const mid = (along[0] + along[1]) / 2
      const up = (x: number) => board.rayCast([x, -floorThickness - 5, mid], [x, 300, mid]).map((hit) => hit.position[1] + floorThickness)
      // Open right through to the inside of the shell, at the gap and both holes, deep enough for a fingertip.
      for (const x of [0, (hole[0] + hole[1]) / 2, -(hole[0] + hole[1]) / 2]) expect(Math.min(...up(x))).toBeGreaterThan(18)
      for (const x of [1, -1].map((side) => side * (gap / 2 + 3.5))) expect(Math.min(...up(x))).toBeLessThan(0.01)
      // Straight across the back at both ends, but for the gap.
      for (const z of [foot.zMin + 8, foot.zMax - 8]) expect(board.rayCast([(hole[0] + hole[1]) / 2, -50, z], [(hole[0] + hole[1]) / 2, 0.5, z]).length).toBeGreaterThan(0)
    })
  })
})

describe('hollow boards', () => {
  it('leave the walls of a fixed box as they are, so they still suit every design', () => {
    const wall = (p: Project) => {
      let v = 0
      withMould(p, (s) => (v = s.print.find((x) => x.name === 'side-wall')!.solid.volume()))
      return v
    }
    expect(wall(design('three-part', { boxSize: 'medium' }))).toBeCloseTo(wall(design('three-part', { boxSize: 'medium', hollowBoards: false })), 3)
  })
  it('stay whole on small, tall and textured pots, with or without finger holes', () => {
    const d = defaultProject()
    const scaled = (k: number, tall = 1) => ({ ...d.pot, points: d.pot.points.map((q) => ({ ...q, radius: q.radius * k, height: q.height * tall })) })
    const designs = [design('three-part', {}, { pot: scaled(0.5) }), design('four-part', {}, { pot: scaled(0.35, 0.5) }), design('five-part', { footStyle: 'outside' }, { pot: scaled(1.6, 1.5) }), design('three-part', { shellThickness: 6, blockShape: 'round' }, { pot: { ...d.pot, texture: { ...d.pot.texture, type: 'waves', amplitude: 2.5 } } })]
    const holes: boolean[] = []
    for (const p of designs)
      withMould(p, (s) => {
        holes.push(!!s.pours[0].grips)
        for (const { name, solid } of s.print) {
          expect(solid.status(), name).toBe('NoError')
          expect(pieceCount(solid), name).toBe(1)
        }
        expect(overlap(s.pours[0].board, s.pours[0].poured)).toBeLessThan(0.01)
        for (const { board, walls } of s.pours) expect(overlap(walls[0], board) + overlap(walls[0], walls[1])).toBeLessThan(0.01)
      })
    expect(holes[0]).toBe(false)
    expect(holes[2]).toBe(true)
  }, 60_000)
  it('are on unless turned off, and never on a one-piece mould', () => {
    expect(normalizeProject({ mould: {} }).mould).toMatchObject({ hollowBoards: true, shellThickness: 3 })
    expect(normalizeProject({ mould: { hollowBoards: false, shellThickness: 99 } }).mould).toMatchObject({ hollowBoards: false, shellThickness: HOLLOW.shell.max })
    expect(buildMould(api, design('three-part')).parts.map((p) => p.hollow)).toEqual([true, true, false])
    expect(buildMould(api, design('one-piece')).parts.map((p) => p.hollow)).toEqual([false])
  })
})
