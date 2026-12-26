import { beforeAll, describe, expect, it } from 'vitest'
import type { Manifold } from 'manifold-3d'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { checkHandle, cupHandleNodes, cupHandlePoints, fitSection, halfHandle, handleSolid, sweepHandle } from './cupHandle'
import { curveShape } from './curve'
import { CUP_HANDLE, defaultPot, HANDLE_SECTIONS, handlePointsFor, PRESETS, sanitizePot } from './defaults'
import { pieceCount } from './mould'
import { nodesOf, withNodes } from './pot'
import { buildProfile, radiusAt } from './profile'
import type { CupHandle, PotDesign } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})

const pot = (patch: Partial<CupHandle> = {}, preset = 0): PotDesign => {
  const { points } = PRESETS[preset]
  const d = defaultPot()
  return sanitizePot({ ...d, points, handle: { ...d.handle, enabled: true, points: handlePointsFor(points[points.length - 1].height), ...patch } })
}
const point = (height: number, out: number, kind: 'smooth' | 'sharp' = 'smooth') => ({ height, out, ...curveShape(kind) })
const using = <T>(m: Manifold, fn: (m: Manifold) => T): T => {
  try {
    return fn(m)
  } finally {
    m.delete()
  }
}

const DESIGNS: [string, () => PotDesign][] = [
  ...HANDLE_SECTIONS.map(({ name, section }): [string, () => PotDesign] => [`${name} section`, () => pot({ section })]),
  ['no flares', () => pot({ topFlare: 0, bottomFlare: 0 })],
  ['big flares', () => pot({ topFlare: 12, bottomFlare: 10 })],
  ['thick', () => pot({ top: { width: 24, thickness: 18 }, middle: { width: 20, thickness: 14 }, bottom: { width: 16, thickness: 10 } })],
  ['sharp corners', () => pot({ points: [point(20, 0), point(22, 28, 'sharp'), point(62, 30, 'sharp'), point(64, 0)] })],
  ['tight bend', () => pot({ points: [point(30, 0), point(28, 30), point(34, 33), point(38, 28), point(64, 0)] })],
  ['at the rim', () => pot({ points: [point(30, 0), point(50, 30), point(80, 0)] })],
  ['along the wall', () => pot({ points: [point(15, 0), point(40, 6), point(65, 0)] })],
  ...PRESETS.slice(1).map(({ name }, i): [string, () => PotDesign] => [name, () => pot({}, i + 1)]),
]

describe.each(DESIGNS)('handle: %s', (_, design) => {
  it('is one valid solid, the same on both sides of the seam', () => {
    using(handleSolid(api, sweepHandle(design(), 1.136))!, (m) => {
      expect(m.status()).toBe('NoError')
      expect(pieceCount(m)).toBe(1)
      expect(m.volume()).toBeGreaterThan(2000)
      using(m.mirror([0, 1, 0]), (other) => using(m.subtract(other), (x) => expect(x.volume()).toBeLessThan(m.volume() * 1e-4)))
    })
  })

  it('pulls straight off the seam', () => {
    using(handleSolid(api, sweepHandle(design(), 1.136))!, (m) => {
      // Plaster on one side, moved away: it must never run into the handle.
      const { min, max } = m.boundingBox()
      const block = api.Manifold.cube([max[0] - min[0] + 20, max[1] + 10, max[2] - min[2] + 20]).translate([min[0] - 10, 0, min[2] - 10])
      const side = block.subtract(m)
      for (const d of [0.2, 1, 4, 12]) using(side.translate([0, d, 0]), (moved) => using(moved.intersect(m), (x) => expect(x.volume()).toBeLessThan(1)))
      block.delete()
      side.delete()
    })
  })
})

describe('a flare', () => {
  it('runs out into the wall all round the handle, however wide that is', () => {
    const [scale, flare] = [1.136, 5]
    for (const preset of [0, 2]) {
      const size = { width: 30, thickness: 9 }
      const design = pot({ top: size, middle: size, bottom: size, topFlare: flare, bottomFlare: flare }, preset)
      const table = buildProfile(design.points)
      const wall = table.curve.map(([r, z]): [number, number] => [r * scale, z * scale])
      using(handleSolid(api, sweepHandle(design, scale))!, (m) => {
        for (const d of [0.3, 1, 2.5]) {
          const grown = new api.CrossSection([[[0, wall[0][1] - 1], ...wall.map(([r, z]): [number, number] => [r + d, z]), [0, wall[wall.length - 1][1] + 1]]]).revolve(96)
          using(m.subtract(grown), (out) => {
            const f = flare * scale
            // The wall is a touch nearer than its radius says where it slopes.
            expect(out.boundingBox().max[1]).toBeLessThan(15 * scale + f - Math.sqrt(f * f - (f - d * 0.6) ** 2) + 0.05)
          })
          grown.delete()
        }
      })
    }
  })
})

describe('the section', () => {
  it('only gets thinner away from the seam, whatever is drawn', () => {
    // A groove down the outside would lock.
    const p = (through: number, across: number) => ({ through, across, ...curveShape() })
    const { half, changed } = fitSection([p(-100, 0), p(-60, 60), p(0, 100), p(90, 60), p(40, 20), p(100, 0)])
    expect(changed).toBe(true)
    const widest = half.reduce((best, [x], i) => (x > half[best][0] ? i : best), 0)
    half.forEach(([x, y], i) => {
      if (i === 0) return
      expect(y).toBeGreaterThanOrEqual(half[i - 1][1] - 1e-9)
      expect(i <= widest ? x - half[i - 1][0] : half[i - 1][0] - x).toBeGreaterThanOrEqual(-1e-9)
    })
  })
  it('leaves the ready-made ones as they are', () => {
    for (const { section } of HANDLE_SECTIONS) expect(fitSection(section).changed).toBe(false)
  })
})

describe('the centre line', () => {
  it('has its ends on the wall, and comes back the same from the Profile view', () => {
    const p = pot()
    const nodes = cupHandleNodes(p)
    expect(nodes[0].x).toBeCloseTo(radiusAt(buildProfile(p.points), nodes[0].y), 6)
    expect(cupHandlePoints(p, nodes).map((q) => q.out)).toEqual(p.handle.points.map((q) => expect.closeTo(q.out, 6)))
    // An end can't be pulled off it.
    const pulled = withNodes(p, 'handle', nodes.map((n, i) => (i === 0 ? { ...n, x: 60 } : n)))
    expect(nodesOf(pulled, 'handle')[0].x).toBeCloseTo(nodes[0].x, 3)
  })
  it('follows a wider pot', () => {
    const p = pot()
    const wider = sanitizePot({ ...p, points: p.points.map((q) => ({ ...q, radius: q.radius + 10 })) })
    cupHandleNodes(wider).forEach((n, i) => expect(n.x).toBeCloseTo(cupHandleNodes(p)[i].x + 10, 1))
  })
  it('keeps its joins apart and the right way up', () => {
    const p = pot({ points: [point(70, 0), point(50, 30), point(40, 0)] })
    expect(p.handle.points[2].height - p.handle.points[0].height).toBeGreaterThanOrEqual(CUP_HANDLE.span)
  })
})

describe('the checks', () => {
  it('find nothing wrong with the starting handle', () => {
    for (let i = 0; i < 2; i++) {
      const c = checkHandle(pot({}, i))
      expect(c).toMatchObject({ trapsAir: false, cut: null, touches: false, creased: false, solidAt: 4.5 })
      expect(c.room).toBeGreaterThan(CUP_HANDLE.fingers + 3)
    }
  })
  it('find a handle that traps air', () => {
    expect(checkHandle(pot({ points: [point(20, 0), point(50, 30), point(72, 18), point(60, 0)] })).trapsAir).toBe(true)
  })
  it('find one that runs past the rim or the foot, into the pot, or round too tight a bend', () => {
    expect(checkHandle(pot({ points: [point(30, 0), point(50, 30), point(80, 0)] })).cut).toBe('rim')
    expect(checkHandle(pot({ points: [point(2, 0), point(30, 30), point(60, 0)] })).cut).toBe('foot')
    expect(checkHandle(pot({ points: [point(20, 0), point(42, 4), point(64, 0)] })).touches).toBe(true)
    expect(checkHandle(pot({ points: [point(20, 0), point(22, 30, 'sharp'), point(64, 0)] })).creased).toBe(true)
  })
})

describe('half a handle', () => {
  const gap = 0.1
  const floor = 6
  it.each(DESIGNS)('fits its seat in the board and prints without supports: %s', (_, design) => {
    const p = design()
    const sweep = sweepHandle(p, 1.136)
    const whole = handleSolid(api, sweep)!
    const table = cupHandleNodes(p)
    expect(table.length).toBeGreaterThan(2)
    const round = (by: number) => {
      const wall = p.points.map((q): [number, number] => [q.radius * 1.136 + by, q.height * 1.136])
      return api.Manifold.revolve(new api.CrossSection([[[0, 0], ...wall, [0, wall[wall.length - 1][1]]]]), 128)
    }
    const [plain, clear] = [round(0), round(gap)]
    const { piece, seat, pegs } = halfHandle(api, whole, sweep, { pot: plain, clear, gap, floor, skin: 1.2 })
    expect(piece.status()).toBe('NoError')
    expect(pieceCount(piece)).toBe(1)
    const box = piece.boundingBox()
    expect(-box.min[1]).toBeGreaterThanOrEqual(0.8)
    expect(floor + box.min[1]).toBeGreaterThanOrEqual(CUP_HANDLE.floor - 1e-6)
    // Clear of the board it stands in, but for the pips on the pegs.
    const block = api.Manifold.cube([400, floor, 400]).translate([-200, -floor, -100])
    const board = block.subtract(seat)
    using(piece.intersect(board), (x) => expect(x.volume()).toBeLessThan(0.05))
    expect(pegs).not.toBeNull()
    using(piece.intersect(pegs!), (x) => {
      expect(x.volume()).toBeGreaterThan(0)
      expect(x.volume()).toBeLessThan(0.2)
    })
    // Straight up out of the board, and off the pegs.
    const held = board.add(pegs!)
    for (const d of [0.5, 2, 5]) using(piece.translate([0, d, 0]), (m) => using(m.intersect(held), (x) => expect(x.volume()).toBeLessThan(0.3)))
    expect(steepest(piece, [0, 1, 0], -(-box.min[1]))).toBeLessThan(45.6)
    // The seat, in a board that prints standing on its rim end. The pips on the pegs are a little steeper.
    expect(steepest(board, [0, 0, -1])).toBeLessThan(45.6)
    expect(steepest(held, [0, 0, -1])).toBeLessThan(49)
    for (const m of [whole, plain, clear, piece, seat, block, board, held, pegs!]) m.delete()
  }, 20000)
})

/** The steepest overhang of a piece that prints with `up` up, leaving out what is on the bed and slivers, degrees. */
function steepest(m: Manifold, up: [number, number, number], bed?: number): number {
  const mesh = m.getMesh()
  const { vertProperties: v, triVerts: t, numProp: n } = mesh
  const low = bed ?? Math.min(...Array.from({ length: v.length / n }, (_, i) => up.reduce((sum, u, k) => sum + u * v[i * n + k], 0)))
  let worst = 0
  for (let i = 0; i < t.length; i += 3) {
    const [a, b, c] = [t[i], t[i + 1], t[i + 2]].map((q) => [v[q * n], v[q * n + 1], v[q * n + 2]])
    const height = (q: number[]) => up.reduce((sum, u, k) => sum + u * q[k], 0)
    if (Math.max(height(a), height(b), height(c)) < low + 0.01) continue
    const [p, q] = [b.map((x, k) => x - a[k]), c.map((x, k) => x - a[k])]
    const normal = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]
    const l = Math.hypot(...normal)
    // Bits too small to print.
    if (l / 2 < 0.05) continue
    worst = Math.max(worst, (Math.asin(Math.max(-1, Math.min(1, -height(normal) / l))) * 180) / Math.PI)
  }
  return worst
}
