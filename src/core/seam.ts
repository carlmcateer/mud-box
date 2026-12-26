import type { Profile } from './shape'

/**
 * The level seam of a two-part mould, or between the base of a mould with sides and the sides on it. Only what is below it
 * matters to a base: the sides pull straight out, so above the seam the pot may do as it likes.
 *
 * The seam of a two-part mould: level, at a height up the pot. The bottom half lets the pot out upwards and the top half
 * lifts off it, so the pot may only widen up to the seam, and only narrow above it. All of this works in the units of
 * the outline it is given.
 */

/** Least of the pot on each side of the seam, fired mm: less leaves a half with nothing to hold. */
export const SEAM_MARGIN = 10
/** A wall may lean this much the wrong way and still let go, as in `checkRelease`: rounding, not a hold. */
const HOLD = Math.tan((0.5 * Math.PI) / 180)
/** Less taper than this, over more than `STRAIGHT.most` mm of one half, may stick. The length is a guess, still to be tested. */
export const STRAIGHT = { taper: 3, most: 15 }

const heightOf = (curve: Profile) => curve[curve.length - 1][1]
/** Kept clear of the foot and the rim. */
export const clampSeam = (height: number, potHeight: number, most = Infinity) => {
  const margin = Math.min(SEAM_MARGIN, potHeight / 2)
  return Math.min(Math.max(height, margin), potHeight - margin, most)
}

/** How high the pot's widest place is: half way up it, if it is straight there. */
export function widestHeight(curve: Profile): number {
  const widest = curve.reduce((m, [r]) => Math.max(m, r), 0)
  const at = curve.flatMap(([r, z]) => (r > widest - 1e-3 ? [z] : []))
  // Only the first stretch that is this wide: a pot may be as wide again higher up.
  const from = at[0]
  let to = from
  for (const [r, z] of curve) if (z > to) {
    if (r <= widest - 1e-3) break
    to = z
  }
  return (from + to) / 2
}

/** Where the seam starts, and goes back to: the widest place, as near as the margins let it. */
export const restingSeam = (curve: Profile) => clampSeam(widestHeight(curve), heightOf(curve))

/** How high the seam is: where it was put (`Project.seamHeight`), or at the widest place. */
export const seamAt = (seamHeight: number | null, curve: Profile) => (seamHeight === null ? restingSeam(curve) : clampSeam(seamHeight, heightOf(curve)))

/** How far up from the foot a base lets go of the pot: to where it first gets narrower. */
export function freeTo(curve: Profile): number {
  const held = curve.findIndex(([r, z], i) => i > 0 && curve[i - 1][0] - r > Math.max((z - curve[i - 1][1]) * HOLD, 1e-6))
  return held < 0 ? heightOf(curve) : curve[held - 1][1]
}
/** Where a base ends until it is moved: a third of the way up, or lower if the pot would hold on to it or stick there. */
export function restingBase(curve: Profile): number {
  let [z, straight] = [0, 0]
  const slope = Math.tan((STRAIGHT.taper * Math.PI) / 180)
  for (const [[r0, z0], [r1, z1]] of pieces(curve)) {
    if (Math.abs(r1 - r0) < (z1 - z0) * slope) straight += z1 - z0
    // Fired mm here, and the mould is a little bigger.
    if (straight > STRAIGHT.most * 0.75) break
    z = z1
  }
  return clampSeam(Math.min(heightOf(curve) / 3, freeTo(curve), z), heightOf(curve))
}

/** The outline with a point exactly on the seam, so that both halves end there. */
export function withPointAt(curve: Profile, height: number): Profile {
  const i = curve.findIndex(([, z]) => z >= height - 1e-6)
  if (i < 0) return curve
  if (Math.abs(curve[i][1] - height) <= 1e-6 || i === 0) return curve
  const [[r0, z0], [r1, z1]] = [curve[i - 1], curve[i]]
  return [...curve.slice(0, i), [r0 + ((r1 - r0) * (height - z0)) / (z1 - z0), height], ...curve.slice(i)]
}
/** The outline with its point on the seam. A ledge there is split at its widest, where neither half holds it. */
function splitAt(curve: Profile, seam: number): { whole: Profile; at: number } {
  const whole = withPointAt(curve, seam)
  const level = whole.flatMap(([r, z], i) => (Math.abs(z - seam) <= 1e-6 ? [{ r, i }] : []))
  return { whole, at: level.reduce((best, p) => (p.r > best.r + 1e-9 ? p : best), level[0]).i }
}
export function belowSeam(curve: Profile, seam: number): Profile {
  const { whole, at } = splitAt(curve, seam)
  return whole.slice(0, at + 1)
}
export function aboveSeam(curve: Profile, seam: number): Profile {
  const { whole, at } = splitAt(curve, seam)
  return whole.slice(at)
}

type Piece = [Profile[number], Profile[number]]
const pieces = (curve: Profile): Piece[] => curve.slice(1).map((p, i): Piece => [curve[i], p])

export interface Catches {
  /** The parts of the outline each half holds on to, foot to rim. */
  bottom: Piece[]
  top: Piece[]
}
/** Where the outline would hold a half of the mould on: it narrows on the way up to the seam, or widens above it. */
export function catches(curve: Profile, seam: number): Catches {
  const holds = (way: 1 | -1) => ([[r0, z0], [r1, z1]]: Piece) => way * (r0 - r1) > Math.max((z1 - z0) * HOLD, 1e-6)
  return { bottom: pieces(belowSeam(curve, seam)).filter(holds(1)), top: pieces(aboveSeam(curve, seam)).filter(holds(-1)) }
}
export const holdsOn = ({ bottom, top }: Catches) => bottom.length + top.length > 0

/** How much of each half has too little taper to be sure of letting go, mm up the pot. */
export function straightIn(curve: Profile, seam: number): { bottom: number; top: number } {
  const slope = Math.tan((STRAIGHT.taper * Math.PI) / 180)
  const length = (half: Profile) => pieces(half).reduce((sum, [[r0, z0], [r1, z1]]) => sum + (Math.abs(r1 - r0) < (z1 - z0) * slope ? z1 - z0 : 0), 0)
  return { bottom: length(belowSeam(curve, seam)), top: length(aboveSeam(curve, seam)) }
}
