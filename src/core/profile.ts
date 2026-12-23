import { sampleNurbs, clampedKnots, evalNurbs } from './nurbs'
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
}

export const PROFILE_SAMPLES = 800

export function buildProfile(points: ControlPoint[], samples = PROFILE_SAMPLES): ProfileTable {
  const curve = sampleNurbs(points.map((p) => ({ x: p.radius, y: p.height, w: p.weight })), samples)
  let rises = true
  for (let i = 1; i < curve.length; i++) if (curve[i][1] - curve[i - 1][1] < -1e-6) rises = false
  return {
    curve,
    height: curve.reduce((m, [, z]) => Math.max(m, z), 0),
    maxRadius: curve.reduce((m, [r]) => Math.max(m, r), 0),
    rises,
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

/** Where a new point goes in the list: before the first one higher than it, but never before the foot. */
export function insertAt(points: ControlPoint[], height: number): number {
  const i = points.findIndex((p, at) => at > 0 && p.height > height)
  return i < 0 ? points.length : i
}

/** Half way along the longest gap between two neighbouring points. */
export function longestGap(points: ControlPoint[]): { height: number; radius: number } {
  let [best, at] = [-1, 1]
  for (let i = 1; i < points.length; i++) {
    const d = Math.hypot(points[i].height - points[i - 1].height, points[i].radius - points[i - 1].radius)
    if (d > best) [best, at] = [d, i]
  }
  const [a, b] = [points[at - 1], points[at]]
  return { height: (a.height + b.height) / 2, radius: (a.radius + b.radius) / 2 }
}

/**
 * Control points whose curve follows an outline closely: `count` places along it are matched, by moving each point by
 * how far the curve misses its place, over and over.
 */
export function fitPoints(outline: Profile, count: number): ControlPoint[] {
  const along = [0]
  for (let i = 1; i < outline.length; i++) along.push(along[i - 1] + Math.hypot(outline[i][0] - outline[i - 1][0], outline[i][1] - outline[i - 1][1]))
  const total = along[along.length - 1]
  const at = (share: number): [number, number] => {
    const d = share * total
    const i = Math.max(1, along.findIndex((x) => x >= d - 1e-9))
    const t = (d - along[i - 1]) / Math.max(along[i] - along[i - 1], 1e-9)
    return [outline[i - 1][0] + t * (outline[i][0] - outline[i - 1][0]), outline[i - 1][1] + t * (outline[i][1] - outline[i - 1][1])]
  }
  const degree = Math.min(3, count - 1)
  const knots = clampedKnots(count, degree)
  // The place along the curve that each control point pulls on most.
  const shares = Array.from({ length: count }, (_, i) => knots.slice(i + 1, i + degree + 1).reduce((a, b) => a + b, 0) / degree)
  const goals = shares.map(at)
  const p = goals.map(([x, y]) => ({ x, y, w: 1 }))
  for (let pass = 0; pass < 60; pass++) {
    const now = shares.map((u) => evalNurbs(p, degree, knots, u))
    p.forEach((q, i) => {
      q.x += goals[i][0] - now[i][0]
      q.y += goals[i][1] - now[i][1]
    })
  }
  return p.map((q) => ({ height: q.y, radius: q.x, weight: 1 }))
}
