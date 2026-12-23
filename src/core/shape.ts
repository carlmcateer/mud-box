import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import type { TaperedCupParams, TestCupParams } from './types'

/** Segments around a full circle for revolved shapes (a multiple of 4, so there are vertices on the parting plane). */
export const REVOLVE_SEGMENTS = 128
const PROFILE_SAMPLES = 48

/**
 * The cup's outer profile as (radius, z) points from the foot to the rim: a Catmull-Rom curve through the foot,
 * the belly and the rim, so the wall stays smooth however the three are set.
 */
export function cupProfile(p: TestCupParams): [number, number][] {
  const knots: [number, number][] = [
    [p.footDiameter / 2, 0],
    [p.bellyDiameter / 2, p.bellyHeight],
    [p.rimDiameter / 2, p.height],
  ]
  const ext = [knots[0], ...knots, knots[knots.length - 1]]
  const out: [number, number][] = []
  const perSpan = PROFILE_SAMPLES / (knots.length - 1)
  for (let s = 0; s < knots.length - 1; s++) {
    const [p0, p1, p2, p3] = [ext[s], ext[s + 1], ext[s + 2], ext[s + 3]]
    for (let i = 0; i < perSpan; i++) {
      const t = i / perSpan
      const t2 = t * t
      const t3 = t2 * t
      const cr = (a: number, b: number, c: number, d: number) =>
        0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t2 + (-a + 3 * b - 3 * c + d) * t3)
      // Catmull-Rom keeps z monotonic here because the knots rise; clamp z to the span so it never folds back.
      const z = Math.min(Math.max(cr(p0[1], p1[1], p2[1], p3[1]), p1[1]), p2[1])
      out.push([Math.max(cr(p0[0], p1[0], p2[0], p3[0]), 1), z])
    }
  }
  out.push(knots[knots.length - 1])
  return out
}

/** The tapered cup's outer profile as (radius, z) points from the foot to the rim: flat foot, rounded edge, straight wall. */
export function taperedProfile(p: TaperedCupParams): [number, number][] {
  const rf = p.footDiameter / 2
  const rr = p.rimDiameter / 2
  /** Draft: how far the wall leans out from vertical. */
  const a = Math.atan2(rr - rf, p.height)
  const r = p.footRadius
  // An arc touching the foot plane and the wall line through (rf, 0) and (rr, height).
  const cx = rf + r * Math.tan(a) - r / Math.cos(a)
  const out: [number, number][] = []
  const steps = 12
  for (let i = 0; i <= steps; i++) {
    const q = -Math.PI / 2 + ((Math.PI / 2 - a) * i) / steps
    out.push([cx + r * Math.cos(q), r + r * Math.sin(q)])
  }
  out.push([rr, p.height])
  return out
}

/** Least angle (degrees) the profile leans out from vertical, foot to rim. Zero or less won't pull out in one piece. */
export function minDraft(profile: [number, number][]): number {
  let least = 90
  for (let i = 1; i < profile.length; i++) {
    const [dr, dz] = [profile[i][0] - profile[i - 1][0], profile[i][1] - profile[i - 1][1]]
    least = Math.min(least, (Math.atan2(dr, dz) * 180) / Math.PI)
  }
  return least
}

/** Widest radius of the profile, mm. */
export function maxRadius(profile: [number, number][]): number {
  return profile.reduce((m, [r]) => Math.max(m, r), 0)
}

/**
 * The solid piece: the profile revolved about Z. With `extendAboveRim`, a short collar rises above the rim so a
 * cut with it passes cleanly through the top face of the plaster (no coplanar faces).
 */
export function cupSolid(api: ManifoldApi, profile: [number, number][], extendAboveRim = 0): Manifold {
  const top = profile[profile.length - 1]
  const pts: [number, number][] = [[0, 0], ...profile]
  if (extendAboveRim > 0) pts.push([top[0], top[1] + extendAboveRim])
  pts.push([0, pts[pts.length - 1][1]])
  return api.Manifold.revolve(new api.CrossSection([pts]), REVOLVE_SEGMENTS)
}
