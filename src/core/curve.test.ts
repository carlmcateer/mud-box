import { describe, expect, it } from 'vitest'
import { clearHandles, curveShape, fromControlPoints, handleOf, headingOn, insertNode, isStraight, nearestOn, pointOn, pullStretch, sampleCurve, scaleHandles, scaleNodes, setHandle, setKind, setStraight, spaceEvenly, splitStretch, stretches, type CurveNode } from './curve'
import { normalizeProject, PRESETS } from './defaults'
import { sampleNurbs } from './nurbs'
import { nodesOf, withNodes } from './pot'
import { outlineNodes } from './profile'
import type { PointKind } from './types'

const nodes = (...at: [x: number, y: number, kind?: PointKind, radius?: number][]): CurveNode[] => at.map(([x, y, kind, cornerRadius]) => ({ x, y, ...curveShape(kind, cornerRadius === undefined ? {} : { cornerRadius }) }))
type XY = [number, number]
/** How far a place is from a run of points joined by lines. */
const off = ([x, y]: XY, line: XY[]) =>
  line.slice(1).reduce((least, [bx, by], i) => {
    const [ax, ay] = line[i]
    const [dx, dy] = [bx - ax, by - ay]
    const t = Math.min(Math.max(((x - ax) * dx + (y - ay) * dy) / Math.max(dx * dx + dy * dy, 1e-12), 0), 1)
    return Math.min(least, Math.hypot(ax + t * dx - x, ay + t * dy - y))
  }, Infinity)
const furthest = (a: XY[], b: XY[]) => Math.max(...a.map((p) => off(p, b)))
const rises = (n: CurveNode[]) => sampleCurve(n).points.every(([, y], i, all) => i === 0 || y >= all[i - 1][1] - 1e-9)

describe('the curve', () => {
  it('goes through every point that is not a rounded corner', () => {
    for (const { points } of PRESETS) {
      const curve = sampleCurve(outlineNodes(points)).points
      for (const p of points) expect(off([p.radius, p.height], curve)).toBeLessThan(1e-6)
    }
  })

  it('is exactly as wide as its widest point, and keeps rising, however the points lie', () => {
    let seed = 7
    const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647
    for (let round = 0; round < 400; round++) {
      let y = 0
      const n = nodes(...Array.from({ length: 2 + Math.floor(random() * 7) }, (_, i): [number, number, PointKind] => [5 + random() * 60, (y += i === 0 ? 0 : random() < 0.2 ? 0 : random() * 40), (['smooth', 'sharp', 'rounded'] as const)[Math.floor(random() * 3)]]))
      expect(rises(n), JSON.stringify(n.map((p) => [p.x, p.y, p.kind]))).toBe(true)
    }
    const belly = nodes([20, 0], [35, 30], [33, 50], [25, 80])
    expect(Math.max(...sampleCurve(belly).points.map(([x]) => x))).toBeCloseTo(35, 9)
  })

  it('has no kink at a smooth point, and one at a sharp one', () => {
    const turn = (n: CurveNode[]) => {
      const s = stretches(n)
      const [a, b] = [headingOn(s[0], 1), headingOn(s[1], 0)]
      return Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))
    }
    expect(turn(nodes([20, 0], [35, 30], [30, 80]))).toBeLessThan(1e-9)
    expect(turn(nodes([20, 0], [35, 30, 'sharp'], [30, 80]))).toBeGreaterThan(0.4)
    // A ledge into an upright wall, and a line into a curve.
    expect(turn(nodes([20, 0], [35, 0], [35, 40]))).toBeLessThan(1e-9)
    const line = setStraight(nodes([20, 0], [30, 30], [30, 80]), 0, true)
    expect(turn(line)).toBeLessThan(1e-9)
    expect(isStraight(line, 0)).toBe(true)
    expect(sampleCurve(nodes([20, 0], [35, 30, 'sharp'], [35, 60, 'sharp'], [20, 80])).points.filter(([, y]) => y >= 30 && y <= 60).every(([x]) => x === 35)).toBe(true)
  })

  it('cuts a rounded corner with a true arc of the radius set', () => {
    // A right angle, corner at (40, 30).
    const { points, corners } = sampleCurve(nodes([20, 30], [40, 30, 'rounded', 8], [40, 80]))
    const arc = points.filter(([x, y]) => x > 32 + 1e-6 && y < 38 - 1e-6)
    expect(arc.length).toBeGreaterThan(8)
    for (const [x, y] of arc) expect(Math.hypot(x - 32, y - 38)).toBeCloseTo(8, 2)
    expect(corners.get(1)).toMatchObject({ radius: 8 })
    expect(corners.get(1)!.reach).toBeCloseTo(8, 6)
    // With no room it is as big as fits, and neighbours share.
    const tight = sampleCurve(nodes([20, 0], [40, 0, 'rounded', 30], [40, 10, 'rounded', 30], [60, 10])).corners
    expect(tight.get(1)!.radius).toBeCloseTo(5, 6)
    expect(tight.get(2)!.radius).toBeCloseTo(5, 6)
    // 0 is a sharp corner.
    expect(off([40, 0], sampleCurve(nodes([20, 0], [40, 0, 'rounded', 0], [40, 40])).points)).toBeLessThan(1e-9)
  })
})

describe('changes to it', () => {
  const curved = nodes([20, 0], [35, 30], [28, 55], [30, 80])
  it('turn both handles of a smooth point together, and one of a sharp point', () => {
    const before = Math.hypot(...handleOf(curved, 1, 'in')!)
    const turned = setHandle(curved, 1, 'out', [6, 8])
    expect(turned[1].handleOut).toEqual({ across: 6, up: 8 })
    expect(turned[1].handleIn!.across / turned[1].handleIn!.up).toBeCloseTo(0.75, 9)
    expect(Math.hypot(...handleOf(turned, 1, 'in')!)).toBeCloseTo(before, 9)
    expect(setHandle(setKind(curved, [1], 'sharp'), 1, 'out', [6, 8])[1].handleIn).toBeNull()
    // Beside a line, it can only slide along it.
    const line = setHandle(setStraight(curved, 0, true), 1, 'out', [10, 10])[1].handleOut!
    expect(line.across / line.up).toBeCloseTo(15 / 30, 9)
    expect(clearHandles(turned, [1])).toEqual(curved)
    const fuller = scaleHandles(curved, 1, 1.5)
    expect(Math.hypot(...handleOf(fuller, 1, 'in')!)).toBeCloseTo(before * 1.5, 9)
  })

  it('leave the shape alone when a point is added to a curve set by hand, or to a line', () => {
    const set = setHandle(curved, 1, 'out', [2, 12])
    for (const t of [0.2, 0.5, 0.9]) {
      const more = splitStretch(set, 1, t)
      expect(more).toHaveLength(5)
      expect(furthest(sampleCurve(more).points, sampleCurve(set).points)).toBeLessThan(0.002)
    }
    const line = splitStretch(nodes([20, 0], [30, 80]), 0, 0.25)
    expect(line[1]).toMatchObject({ x: 22.5, y: 20, kind: 'rounded' })
    expect(furthest(sampleCurve(line).points, [[20, 0], [30, 80]])).toBeLessThan(1e-9)
    const place = nearestOn(curved, 40, 31)
    expect(place.stretch).toBe(1)
    expect(insertNode(curved, 50, 40)).toMatchObject({ at: 2 })
  })

  it('pull a stretch to exactly where it is dragged, and make lines and curves', () => {
    const at = pointOn(stretches(curved)[1], 0.4)
    const pulled = pointOn(stretches(pullStretch(curved, 1, 0.4, 3, -1))[1], 0.4)
    expect(pulled[0]).toBeCloseTo(at[0] + 3, 9)
    expect(pulled[1]).toBeCloseTo(at[1] - 1, 9)
    const box = nodes([20, 0], [40, 0, 'sharp'], [40, 80])
    expect(isStraight(box, 1)).toBe(true)
    const bowed = setStraight(box, 1, false)
    expect(isStraight(bowed, 1)).toBe(false)
    expect(isStraight(setStraight(bowed, 1, true), 1)).toBe(true)
  })

  it('space points evenly, and scale their handles with them', () => {
    expect(spaceEvenly(curved, [3, 0, 1]).map((n) => n.y)).toEqual([0, 40, 55, 80])
    const set = setHandle(curved, 1, 'out', [2, 12])
    expect(scaleNodes(set, [1], 2, 0.5, [35, 30])[1]).toMatchObject({ x: 35, y: 30, handleOut: { across: 4, up: 6 } })
  })

  it('see the foot ring from the axis, and keep it from the foot', () => {
    const { pot } = normalizeProject(null)
    const ring = nodesOf(pot, 'ring')
    expect(ring[0]).toMatchObject({ x: pot.points[0].radius - 6, y: 0 })
    expect(withNodes(pot, 'ring', ring)).toEqual(pot)
    expect(withNodes(pot, 'ring', setHandle(ring, 0, 'out', [-1, 2])).footRing.points[0].handleOut).toEqual({ across: 1, up: 2 })
  })
})

describe('designs drawn before points sat on the curve', () => {
  const old: [string, [number, number, number?][]][] = [
    ['the old Cup', [[0, 25], [25, 35], [55, 33], [80, 30]]],
    ['the old Bowl', [[0, 25], [10, 42], [35, 56], [60, 62]]],
    ['the old Vase', [[0, 28], [25, 40], [60, 39], [85, 23], [105, 21], [120, 29]]],
    ['three points', [[0, 30], [40, 35], [80, 40]]],
    ['two points', [[0, 30], [80, 40]]],
    ['stacked points, for a corner', [[0, 20], [0, 30], [0, 30], [0, 30], [40, 34], [80, 38]]],
    ['weights', [[0, 25], [20, 45, 4], [50, 20, 0.3], [80, 30], [100, 34, 2]]],
  ]
  it.each(old)('keep their shape: %s', (_, points) => {
    const was = sampleNurbs(points.map(([y, x, w = 1]) => ({ x, y, w })), 3000)
    const made = fromControlPoints(points.map(([y, x, w = 1]) => ({ x, y, w })))
    expect(made.length).toBeGreaterThanOrEqual(points.length)
    expect(furthest(sampleCurve(made).points, was)).toBeLessThan(0.012)
    expect(furthest(was, sampleCurve(made).points)).toBeLessThan(0.012)
    // And opened from a file, then saved and opened again.
    const open = normalizeProject({ potSource: 'profile', pot: { points: points.map(([height, radius, weight = 1]) => ({ height, radius, weight })) } })
    expect(furthest(sampleCurve(outlineNodes(open.pot.points)).points, was)).toBeLessThan(0.015)
    expect(normalizeProject(JSON.parse(JSON.stringify(open)))).toEqual(open)
  })
})
