import { sampleCurve, type Corner, type CurveNode } from './curve'
import type { Profile } from './shape'
import type { ControlPoint } from './types'

/** The outline curve sampled into a radius-by-height table, in the points' own mm (fired sizes). */
export interface ProfileTable {
  /** Curve samples as (radius, height), foot to rim. */
  curve: Profile
  height: number
  maxRadius: number
  /** False if the curve comes back down on itself, so it has no single radius at some heights. */
  rises: boolean
  /** How each rounded corner came out, by point. */
  corners?: Map<number, Corner>
}

export const outlineNodes = (points: ControlPoint[]): CurveNode[] => points.map(({ radius, height, ...shape }) => ({ x: radius, y: height, ...shape }))
export const outlinePoints = (nodes: CurveNode[]): ControlPoint[] => nodes.map(({ x, y, ...shape }) => ({ height: y, radius: x, ...shape }))

export function buildProfile(points: ControlPoint[]): ProfileTable {
  const { points: curve, corners } = sampleCurve(outlineNodes(points))
  let rises = true
  for (let i = 1; i < curve.length; i++) if (curve[i][1] - curve[i - 1][1] < -1e-6) rises = false
  return {
    curve,
    height: curve.reduce((m, [, z]) => Math.max(m, z), 0),
    maxRadius: curve.reduce((m, [r]) => Math.max(m, r), 0),
    rises,
    corners,
  }
}

/** Radius at a height, held at the ends. Only meaningful when the profile rises. */
export function radiusAt({ curve }: Pick<ProfileTable, 'curve'>, height: number): number {
  const last = curve.length - 1
  if (height <= curve[0][1]) return curve[0][0]
  if (height >= curve[last][1]) return curve[last][0]
  let [lo, hi] = [0, last]
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (curve[mid][1] <= height) lo = mid
    else hi = mid
  }
  const [[r0, z0], [r1, z1]] = [curve[lo], curve[hi]]
  return z1 > z0 ? r0 + ((r1 - r0) * (height - z0)) / (z1 - z0) : r0
}

/** Fewer points for the same outline, none of it more than `tolerance` away (Douglas-Peucker). Keeps both ends. */
export function thin(profile: Profile, tolerance: number): Profile {
  const keep = new Uint8Array(profile.length)
  keep[0] = keep[profile.length - 1] = 1
  const spans: [number, number][] = [[0, profile.length - 1]]
  for (let span = spans.pop(); span; span = spans.pop()) {
    const [a, b] = span
    const [[ax, ay], [bx, by]] = [profile[a], profile[b]]
    const [dx, dy] = [bx - ax, by - ay]
    const length = Math.hypot(dx, dy)
    let [worst, at] = [tolerance, -1]
    for (let i = a + 1; i < b; i++) {
      const [px, py] = [profile[i][0] - ax, profile[i][1] - ay]
      const off = length > 0 ? Math.abs(px * dy - py * dx) / length : Math.hypot(px, py)
      if (off > worst) [worst, at] = [off, i]
    }
    if (at < 0) continue
    keep[at] = 1
    spans.push([a, at], [at, b])
  }
  return profile.filter((_, i) => keep[i])
}
