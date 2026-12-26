// Adapted from Mud Wire (src/core/textures.ts there). Bands are heights in mm here, and the two mould fades are new.
import { FLUTES } from './defaults'
import type { Attractor, TextureImage, TextureSettings, TextureType } from './types'

export const TEXTURES: { id: TextureType; label: string; description: string }[] = [
  { id: 'none', label: 'None', description: 'A smooth pot.' },
  { id: 'waves', label: 'Waves', description: 'Soft upright waves: the wall goes in and out round the pot.' },
  { id: 'flutes', label: 'Flutes', description: 'Upright cuts side by side with a crisp ridge between them: hollow grooves, or flat faces.' },
  { id: 'facets', label: 'Facets', description: 'Shallow scoops in staggered rows that meet at crisp edges, as if carved. Even or random.' },
  { id: 'bubbles', label: 'Bubbles', description: 'Rounded bumps in rows, each row shifted by half a bubble.' },
  { id: 'image', label: 'Image', description: 'Your own picture: black stands out by the full amplitude, white stays smooth.' },
]

/** Where on the pot a texture is measured. Fired mm. */
export interface TexturePoint {
  /** Real angle round the pot, radians. The middle of side A is at π/2 (see `sideAngle`). */
  angle: number
  /** How far the pattern is turned at this height, radians. Fades and attractors don't turn. */
  twist: number
  height: number
  /** Radius without the texture. */
  radius: number
}
/** The pot the texture is on. Fired mm. */
export interface TexturedPot {
  height: number
  /** Round the widest part: bubbles and tiles are sized on it. */
  circumference: number
  /** How many sides the mould has, and so how many seams to fade out at. 0 for a one-piece mould. */
  sides: number
  /** Where a handle meets the wall, on the seam at angle 0: how high, and how far it reaches up and round from there. The wall is smooth there. */
  joins?: { height: number; up: number; across: number }[]
}

const TAU = Math.PI * 2

const frac = (x: number) => x - Math.floor(x)
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high)
const smooth = (x: number) => {
  const s = clamp(x, 0, 1)
  return s * s * (3 - 2 * s)
}

/** The nearest whole number that gives every side of the mould the same share, so that all the sides are one piece. */
export function sharedOut(count: number, sides: number): number {
  const each = Math.max(1, sides)
  return Math.max(1, Math.round(count / each)) * each
}
type Round = Pick<TexturedPot, 'circumference' | 'sides'>
/** Waves, flutes, bubbles (or facets) or image tiles round the pot: whole ones, so the pattern closes, and as many on every side. */
export const wavesAround = (t: Pick<TextureSettings, 'count'>, pot: Pick<TexturedPot, 'sides'>) => sharedOut(t.count, pot.sides)
export const flutesAround = (t: Pick<TextureSettings, 'fluteCount'>, pot: Pick<TexturedPot, 'sides'>) => sharedOut(Math.max(t.fluteCount, FLUTES.min), pot.sides)
export const bubblesAround = (t: Pick<TextureSettings, 'bubbleWidth'>, pot: Round) => sharedOut(pot.circumference / t.bubbleWidth, pot.sides)
export const tilesAround = (t: Pick<TextureSettings, 'imageScale'>, pot: Round) => sharedOut(pot.circumference / t.imageScale, pot.sides)

let imageCache: { data: string; pixels: Uint8Array } | null = null
function imagePixels(image: TextureImage): Uint8Array {
  if (imageCache?.data !== image.data) imageCache = { data: image.data, pixels: Uint8Array.from(atob(image.data), (c) => c.charCodeAt(0)) }
  return imageCache.pixels
}

/** Brightness from 0 to 1 at a place on the picture (x right, y up, each 0 to 1), blended between pixels. */
function brightness(image: TextureImage, x: number, y: number): number {
  const pixels = imagePixels(image)
  const fx = clamp(x, 0, 1) * (image.width - 1)
  const fy = (1 - clamp(y, 0, 1)) * (image.height - 1)
  const [x0, y0] = [Math.min(Math.floor(fx), image.width - 2), Math.min(Math.floor(fy), image.height - 2)]
  const [tx, ty] = [fx - x0, fy - y0]
  const at = (i: number, j: number) => pixels[j * image.width + i]
  const top = at(x0, y0) * (1 - tx) + at(x0 + 1, y0) * tx
  const low = at(x0, y0 + 1) * (1 - tx) + at(x0 + 1, y0 + 1) * tx
  return (top * (1 - ty) + low * ty) / 255
}

function imageValue(t: TextureSettings, turned: number, height: number, pot: TexturedPot): number {
  if (!t.image) return 0
  const round = frac(turned / TAU - t.imageHorizontalPosition / 100)
  const { from, to } = textureBand(t, pot.height)
  const span = to - from
  const up = (height - from) / span - t.imageVerticalPosition / 100
  let [x, y] = [round, up]
  if (t.imageFit === 'tile') {
    const width = pot.circumference / tilesAround(t, pot)
    x = (round * pot.circumference) / width
    y = (up * span) / ((width * t.image.height) / t.image.width)
  } else {
    x /= t.imageScale / 100
    y /= t.imageScale / 100
  }
  if (t.imageRepeatHorizontal) x = frac(x)
  else if (x < 0 || x > 1) return 0
  // The end of a repeat is the picture's top, not the bottom of the next one, or the rim would read the bottom row.
  if (t.imageRepeatVertical) y = y > 0 && Number.isInteger(y) ? 1 : frac(y)
  else if (y < 0 || y > 1) return 0
  const light = brightness(t.image, x, y)
  return t.imageInvert ? light : 1 - light
}

type Plain = Pick<TextureSettings, 'plainFoot' | 'plainRim'>
/** The heights the texture runs between. */
export const textureBand = (t: Plain, potHeight: number) => {
  const from = Math.min(t.plainFoot, potHeight)
  return { from, to: Math.max(from, potHeight - t.plainRim) }
}
/** These are cut in, and finish the ends of their own rows and grooves. The others are ramped at the ends of the band. */
const endsItself = (type: TextureType) => type === 'flutes' || type === 'facets' || type === 'bubbles'
/** The height of that ramp: short, but no steeper than prints without supports. */
const rampHeight = (t: Pick<TextureSettings, 'amplitude'>) => Math.max(1, 1.75 * t.amplitude)

/**
 * Rows `height` tall that fill the band. The first and last middles are `end` rows in from a plain edge, and rows run
 * off the pot where there is none. The height is adjusted so that the last row finishes at the plain part.
 */
function rowsIn(t: Plain & Pick<TextureSettings, 'bubbleHeight'>, potHeight: number, end: number): { first: number; pitch: number; count: number } {
  const { from, to } = textureBand(t, potHeight)
  const low = t.plainFoot > 0 ? end : 0.5
  if (t.plainRim <= 0) return { first: from + low * t.bubbleHeight, pitch: t.bubbleHeight, count: Infinity }
  const count = Math.max(1, Math.round((to - from) / t.bubbleHeight - low - end + 1))
  const pitch = (to - from) / (low + count - 1 + end)
  return { first: from + low * pitch, pitch, count }
}

/** The angle of a seam. Cuts are counted from it, so that a ridge between two of them lies on every seam: a groove there would lock. */
const seamAngle = (sides: number) => (sides === 0 ? 0 : VIEW_ANGLE + Math.PI / sides)

/** Grooves that run up the pot, each with a round end where it stops short of the foot or the rim. */
function flute(t: TextureSettings, turned: number, height: number, pot: TexturedPot): number {
  const n = flutesAround(t, pot)
  const across = 2 * frac(((turned - seamAngle(pot.sides)) / TAU) * n) - 1
  const half = pot.circumference / n / 2
  const { from, to } = textureBand(t, pot.height)
  const inside = Math.min(t.plainFoot > 0 ? height - from : Infinity, t.plainRim > 0 ? to - height : Infinity)
  const d = inside < half ? Math.hypot(across, 1 - inside / half) : Math.abs(across)
  if (d >= 1) return 0
  if (t.fluteCut === 'scooped') return d * d - 1
  // A flat face, seen from the pot's axis.
  const least = Math.cos(Math.PI / n)
  return (least / Math.cos((d * Math.PI) / n) - 1) / (1 - least)
}

/** A fixed random number from -1 to 1. */
const scatter = (row: number, column: number, salt: number) => 2 * frac(Math.sin(row * 127.1 + column * 311.7 + salt * 74.7) * 43758.5453) - 1

/**
 * Round scoops of one size, each as deep as the next. Where two overlap they meet in a crisp edge half way between their
 * middles, so the edges make cells round them.
 */
function facet(t: TextureSettings, turned: number, height: number, pot: TexturedPot): number {
  const around = bubblesAround(t, pot)
  const random = t.facetRandomness / 100
  // How far a scoop reaches, in cells: just enough for even rows to leave nothing uncut, and further to cover uneven ones.
  const reach = 0.625 + 0.3 * random
  const { first, pitch, count } = rowsIn(t, pot.height, reach)
  const x = ((turned - seamAngle(pot.sides)) / TAU) * around
  const v = (height - first) / pitch
  // Each side of the mould gets the same random numbers.
  const share = around / Math.max(1, pot.sides)
  let nearest = Infinity
  const middle = Math.round(v)
  for (let row = middle - 1; row <= middle + 1; row++) {
    if (row >= count || (row < 0 && t.plainFoot > 0)) continue
    const shift = row % 2 ? 1 : 0.5
    const column = Math.round(x - shift)
    for (let c = column - 1; c <= column + 1; c++) {
      const own = ((c % share) + share) % share
      const dx = x - shift - c - 0.35 * random * scatter(row, own, 1)
      // Rows beside a plain part only move away from it.
      let dz = 0.35 * random * scatter(row, own, 2)
      if (row === 0 && t.plainFoot > 0) dz = Math.abs(dz)
      if (row === count - 1) dz = -Math.abs(dz)
      nearest = Math.min(nearest, dx * dx + (v - row - dz) ** 2)
    }
  }
  return Math.min(0, nearest / (reach * reach) - 1)
}

/** The pattern alone, from -1 (in) to 1 (out). */
function pattern(t: TextureSettings, turned: number, height: number, pot: TexturedPot): number {
  switch (t.type) {
    case 'waves':
      return Math.sin(wavesAround(t, pot) * turned)
    case 'flutes':
      return flute(t, turned, height, pot)
    case 'facets':
      return facet(t, turned, height, pot)
    case 'bubbles': {
      const { first, pitch, count } = rowsIn(t, pot.height, 0.5)
      const v = (height - first) / pitch + 0.5
      const row = Math.floor(v)
      if (row < 0 || row >= count) return 0
      const across = frac((turned / TAU) * bubblesAround(t, pot) + (row % 2 ? 0.5 : 0)) - 0.5
      const d = 2 * Math.hypot(across, v - row - 0.5)
      return d < 1 ? Math.cos((Math.PI / 2) * d) ** 2 : 0
    }
    case 'image':
      return imageValue(t, turned, height, pot)
    default:
      return 0
  }
}

/** 1 at the gradient's peak height, less with distance from it. */
export function gradientWeight(t: TextureSettings, height: number, potHeight: number): number {
  if (t.gradientStrength <= 0) return 1
  const peak = t.gradientPeak / 100
  return clamp(1 - ((t.gradientStrength / 100) * Math.abs(clamp(height / potHeight, 0, 1) - peak)) / Math.max(peak, 1 - peak), 0, 1)
}

/** An attractor's angle counts from the Profile view's plane, which is the middle of side A: a quarter turn from the seam. */
const VIEW_ANGLE = Math.PI / 2
export const viewAngle = (attractorDegrees: number) => (attractorDegrees * Math.PI) / 180 + VIEW_ANGLE

/** Distance from a place on the wall to an attractor. */
export function attractorDistance(a: Attractor, x: number, y: number, z: number): number {
  const angle = viewAngle(a.angle)
  const [ux, uy] = [Math.cos(angle), Math.sin(angle)]
  const [fromX, fromY, fromZ] = [x - a.distanceFromAxis * ux, y - a.distanceFromAxis * uy, z - a.height]
  if (a.kind === 'point') return Math.hypot(fromX, fromY, fromZ)
  // A line in the view's plane, carried straight through the pot at right angles to it.
  let [across, up] = [a.secondDistanceFromAxis - a.distanceFromAxis, a.secondHeight - a.height]
  const length = Math.hypot(across, up)
  if (length < 1e-6) [across, up] = [1, 0]
  else [across, up] = [across / length, up / length]
  return Math.abs(-up * (ux * fromX + uy * fromY) + across * fromZ)
}

/** How much of the texture the attractors leave, 0 to 1. */
export function attractorWeight(t: TextureSettings, angle: number, height: number, radius: number): number {
  if (t.attractors.length === 0) return 1
  const [x, y] = [radius * Math.cos(angle), radius * Math.sin(angle)]
  let [grow, left] = [-1, 1]
  for (const a of t.attractors) {
    const w = smooth(1 - attractorDistance(a, x, y, height) / a.reach) * (a.strength / 100)
    if (a.effect === 'grow') grow = Math.max(grow, w)
    else left *= 1 - w
  }
  const outside = t.attractorOutside / 100
  return (grow < 0 ? 1 : outside + (1 - outside) * grow) * left
}

/** The middle of a mould side, radians, and so the way it pulls off. Side A faces the Profile view. */
export const sideAngle = (side: number, sides: number) => VIEW_ANGLE + (TAU * side) / sides
/** Which side a place on the pot belongs to. */
export const sideAt = (angle: number, sides: number) => ((Math.round(((angle - VIEW_ANGLE) * sides) / TAU) % sides) + sides) % sides
/** Degrees from a place on the pot to the nearest seam. */
export const fromSeam = (angle: number, sides: number) => (Math.PI / sides - Math.abs(Math.atan2(Math.sin(angle - sideAngle(sideAt(angle, sides), sides)), Math.cos(angle - sideAngle(sideAt(angle, sides), sides))))) * (180 / Math.PI)

/** Fades to nothing at the seams, so the plaster can pull away sideways. */
export function seamWeight(fadeAngle: number, angle: number, sides: number): number {
  return fadeAngle <= 0 || sides === 0 ? 1 : smooth(fromSeam(angle, sides) / fadeAngle)
}

/** Nothing in the plain parts, and up to full strength next to them. */
function bandWeight(t: Plain & Pick<TextureSettings, 'type' | 'amplitude'>, height: number, potHeight: number): number {
  if (t.plainFoot <= 0 && t.plainRim <= 0) return 1
  const { from, to } = textureBand(t, potHeight)
  const inside = Math.min(t.plainFoot > 0 ? height - from : Infinity, t.plainRim > 0 ? to - height : Infinity)
  // Too thin a band to hold anything.
  if (inside <= 0 || to - from < 1) return 0
  return endsItself(t.type) ? 1 : smooth(inside / rampHeight(t))
}

/** Fades to nothing at the foot and the rim, and in any plain part there. A fade of 0 leaves that end alone. */
export const edgeWeight = (t: Pick<TextureSettings, 'type' | 'amplitude' | 'plainFoot' | 'plainRim' | 'footFadeHeight' | 'rimFadeHeight'>, height: number, potHeight: number) =>
  bandWeight(t, height, potHeight) *
  (t.footFadeHeight > 0 ? smooth(height / t.footFadeHeight) : 1) * (t.rimFadeHeight > 0 ? smooth((potHeight - height) / t.rimFadeHeight) : 1)

/** Nothing where the handle meets the wall, and up to full strength in 60% of its size more. */
const joinWeight = (joins: NonNullable<TexturedPot['joins']>, { angle, height, radius }: Omit<TexturePoint, 'twist'>) =>
  joins.reduce((w, j) => w * smooth((Math.hypot(Math.atan2(Math.sin(angle), Math.cos(angle)) * radius / j.across, (height - j.height) / j.up) - 1) / 0.6), 1)

/** Everything but the pattern: how much of it shows at a place, 0 to 1. */
export function textureWeight(t: TextureSettings, p: Omit<TexturePoint, 'twist'>, pot: TexturedPot): number {
  const w = edgeWeight(t, p.height, pot.height) * gradientWeight(t, p.height, pot.height) * seamWeight(t.seamFadeAngle, p.angle, pot.sides) * (pot.joins ? joinWeight(pot.joins, p) : 1)
  return w === 0 ? 0 : w * attractorWeight(t, p.angle, p.height, p.radius)
}

/** How far the wall stands out from the plain one, mm. */
export function textureOffset(t: TextureSettings, p: TexturePoint, pot: TexturedPot): number {
  const weight = hasTexture(t) ? textureWeight(t, p, pot) : 0
  return weight === 0 ? 0 : textureReach(t, p.radius, pot.sides) * weight * pattern(t, p.angle - p.twist, p.height, pot)
}

/** Flat faces are as deep as they have to be. */
export const cutsFlat = (t: Pick<TextureSettings, 'type' | 'fluteCut'>) => t.type === 'flutes' && t.fluteCut === 'flat'
/** Whether there is anything to show. */
export const hasTexture = (t: TextureSettings) => t.type !== 'none' && (t.type !== 'image' || !!t.image) && (t.amplitude > 0 || cutsFlat(t))
/** The furthest the texture can take the wall in or out, mm, where the pot has this radius. */
export const textureReach = (t: TextureSettings, radius: number, sides: number) => (!hasTexture(t) ? 0 : cutsFlat(t) ? radius * (1 - Math.cos(Math.PI / flutesAround(t, { sides }))) : t.amplitude)
/** Whether it goes in from the plain wall, and whether it goes out. */
export const goesInward = (type: TextureType) => type === 'waves' || type === 'flutes' || type === 'facets'
export const goesOutward = (type: TextureType) => type !== 'flutes' && type !== 'facets'

/** Steps round the pot that draw the pattern well. */
export function stepsAround(t: TextureSettings, pot: Round): number {
  switch (t.type) {
    case 'waves':
      return 12 * wavesAround(t, pot)
    case 'flutes': {
      // The grid has a multiple of 24 points, and a ridge is only crisp with points along it.
      const n = flutesAround(t, pot)
      const each = (n % 2 ? 24 : 12) * n
      // Wide cuts need more for their round ends.
      return each * Math.ceil(pot.circumference / 0.6 / each)
    }
    case 'facets':
      return 24 * bubblesAround(t, pot)
    case 'bubbles':
      return 12 * bubblesAround(t, pot)
    case 'image':
      return pot.circumference / 0.6
    default:
      return 0
  }
}
/** The furthest apart two rows of points may be and still draw the pattern, mm. */
export function rowSpacing(t: TextureSettings): number {
  switch (t.type) {
    case 'bubbles':
      return Math.min(1, t.bubbleHeight / 12)
    case 'facets':
      return Math.min(0.6, t.bubbleHeight / 24)
    case 'image':
      return 0.6
    default:
      return 1.5
  }
}

/** Heights where the pattern changes quickly, and so needs closer rows: the fades, and the ends of the band. Fired mm. */
export function busyHeights(t: TextureSettings, pot: TexturedPot): { from: number; to: number; spacing: number }[] {
  const { from, to } = textureBand(t, pot.height)
  const end = t.type === 'flutes' ? pot.circumference / flutesAround(t, pot) / 2 : endsItself(t.type) ? 0 : rampHeight(t)
  return [
    ...(pot.joins ?? []).map((j) => ({ from: j.height - 1.6 * j.up, to: j.height + 1.6 * j.up, spacing: Math.min(1, j.up / 8) })),
    { from: 0, to: t.footFadeHeight, spacing: t.footFadeHeight / 8 },
    { from: pot.height - t.rimFadeHeight, to: pot.height, spacing: t.rimFadeHeight / 8 },
    // From just outside, so the first row in is close to the end.
    ...(end > 0 && t.plainFoot > 0 ? [{ from: from - 1.5, to: from + end, spacing: Math.min(end / 8, 0.5) }] : []),
    ...(end > 0 && t.plainRim > 0 ? [{ from: to - end - 1.5, to, spacing: Math.min(end / 8, 0.5) }] : []),
  ].filter((z) => z.spacing > 0)
}
