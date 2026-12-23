import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { FOOT, GALLERY_FLARE, WELL_EXTENSION_FLARE } from './defaults'
import type { MouldSettings, TaperedCupParams, TestCupParams } from './types'

/** A revolved form's outline as (radius, z) points, bottom to top. */
export type Profile = [number, number][]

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
      // Likewise the radius, so the belly is the widest point set and the form never folds back over the rim or foot.
      const r = Math.min(Math.max(cr(p0[0], p1[0], p2[0], p3[0]), Math.min(p1[0], p2[0])), Math.max(p1[0], p2[0]))
      const last = out[out.length - 1]
      if (!last || (z - last[1] > 0.01 && p2[1] - z > 0.01)) out.push([r, z])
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

/** Steepest overhang (degrees past vertical) when the form is printed upside down, standing on its rim. */
export function steepest(profile: Profile): number {
  let worst = 0
  for (let i = 1; i < profile.length; i++) {
    const [spread, dz] = [profile[i - 1][0] - profile[i][0], profile[i][1] - profile[i - 1][1]]
    worst = Math.max(worst, (Math.atan2(spread, dz) * 180) / Math.PI)
  }
  return worst
}

/** Widest radius of the profile, mm. */
export function maxRadius(profile: [number, number][]): number {
  return profile.reduce((m, [r]) => Math.max(m, r), 0)
}

/** The profile carried on above the rim as the slip well: a flat ledge, then sides that lean out. `r` is the rim's widest radius, texture included. */
export function withGallery(profile: Profile, m: Pick<MouldSettings, 'galleryHeight' | 'galleryLedge'>, r = profile[profile.length - 1][0]): Profile {
  const z = profile[profile.length - 1][1]
  const ledge = r + m.galleryLedge
  const well: Profile = [[ledge + m.galleryHeight * Math.tan(GALLERY_FLARE), z + m.galleryHeight]]
  return [...profile, ...(m.galleryLedge > 0 ? ([[ledge, z]] as Profile) : []), ...well]
}

/** The slip well carried on up to `top`, nearly straight, to fill a fixed box taller than the cup needs. */
export function extendWell(profile: Profile, top: number): Profile {
  const [r, z] = profile[profile.length - 1]
  return top - z < 0.01 ? profile : [...profile, [r + (top - z) * Math.tan(WELL_EXTENSION_FLARE), top]]
}

/** The hollow inside the foot ring, from its middle down to the ring: put in front of a cup's profile. */
export function footRecess(p: Pick<TestCupParams, 'footDiameter' | 'footRingDepth' | 'footRingWidth'>): Profile {
  if (p.footRingDepth === 0) return []
  const r = p.footDiameter / 2 - p.footRingWidth
  return [[r - p.footRingDepth * Math.tan(FOOT.recessDraft), p.footRingDepth], [r, 0]]
}

/** Side of the disc that centres the foot part, bottom to top, smaller by `gap`. Its top is level with the foot. */
export function footDisc(p: Pick<TestCupParams, 'footDiameter'>, gap = 0): Profile {
  const r = p.footDiameter / 2 - gap
  return [[r + FOOT.discHeight * Math.tan(FOOT.discDraft), -FOOT.discHeight], [r, 0]]
}

/** Side of an inset foot `depth` deep, bottom to top, smaller by `gap`: straight, with the locking groove half way. */
export function footPlug(p: Pick<TestCupParams, 'footDiameter'>, depth: number, gap = 0): Profile {
  const r = p.footDiameter / 2 - gap
  const g = FOOT.lock
  return [[r, -depth], [r, -depth / 2 - g], [r - g, -depth / 2], [r, -depth / 2 + g], [r, 0]]
}

/** Carries a profile straight on past its ends, for tools that must cut cleanly through the faces there. */
export function extend(profile: Profile, below: number, above: number): Profile {
  const [first, last] = [profile[0], profile[profile.length - 1]]
  return [...(below > 0 ? ([[first[0], first[1] - below]] as Profile) : []), ...profile, ...(above > 0 ? ([[last[0], last[1] + above]] as Profile) : [])]
}

/** A profile revolved about Z into a solid, closed flat at both ends. */
export function revolve(api: ManifoldApi, profile: Profile): Manifold {
  const section = new api.CrossSection([[[0, profile[0][1]], ...profile, [0, profile[profile.length - 1][1]]]])
  const solid = api.Manifold.revolve(section, REVOLVE_SEGMENTS)
  section.delete()
  return solid
}
