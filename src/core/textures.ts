// Adapted from Mud Wire (src/core/textures.ts there). Bands are heights in mm here, and the two mould fades are new.
import type { Attractor, TextureImage, TextureSettings, TextureType } from './types'

export const TEXTURES: { id: TextureType; label: string; description: string }[] = [
  { id: 'none', label: 'None', description: 'A smooth pot.' },
  { id: 'waves', label: 'Waves', description: 'Upright flutes: the wall waves in and out round the pot.' },
  { id: 'verticalWaves', label: 'Vertical waves', description: 'Waves that swap over in each band, for a woven look.' },
  { id: 'bubbles', label: 'Bubbles', description: 'Rounded bumps in rows, each row shifted by half a bubble.' },
  { id: 'alternative', label: 'Alternative', description: 'Raised and sunken cells that swap in each band, like a checkerboard.' },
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
}

const TAU = Math.PI * 2
/** How square the Alternative cells are. */
const CELL_SHARPNESS = 3
/** Height over which a band swaps over, mm. */
export const BAND_TRANSITION = 3

const frac = (x: number) => x - Math.floor(x)
const clamp = (x: number, low: number, high: number) => Math.min(Math.max(x, low), high)
const smooth = (x: number) => {
  const s = clamp(x, 0, 1)
  return s * s * (3 - 2 * s)
}

/** A softened square wave, from -1 to 1, that swaps every `bandHeight`. */
function flip(height: number, bandHeight: number, bandOffset: number): number {
  const edge = Math.sin(Math.PI * Math.min(0.5, (0.5 * BAND_TRANSITION) / bandHeight))
  return clamp(Math.sin((Math.PI * (height - bandOffset)) / bandHeight) / edge, -1, 1)
}

/** Bubbles, or image tiles, round the pot: a whole number, so the pattern closes. */
export const bubblesAround = (t: TextureSettings, circumference: number) => Math.max(1, Math.round(circumference / t.bubbleWidth))
export const tilesAround = (t: TextureSettings, circumference: number) => Math.max(1, Math.round(circumference / t.imageScale))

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
  const up = height / pot.height - t.imageVerticalPosition / 100
  let [x, y] = [round, up]
  if (t.imageFit === 'tile') {
    const width = pot.circumference / tilesAround(t, pot.circumference)
    x = (round * pot.circumference) / width
    y = (up * pot.height) / ((width * t.image.height) / t.image.width)
  } else {
    x /= t.imageScale / 100
    y /= t.imageScale / 100
  }
  if (t.imageRepeatHorizontal) x = frac(x)
  else if (x < 0 || x > 1) return 0
  if (t.imageRepeatVertical) y = frac(y)
  else if (y < 0 || y > 1) return 0
  const light = brightness(t.image, x, y)
  return t.imageInvert ? light : 1 - light
}

/** The pattern alone, from -1 (in) to 1 (out). */
function pattern(t: TextureSettings, turned: number, height: number, pot: TexturedPot): number {
  switch (t.type) {
    case 'waves':
      return Math.sin(t.count * turned)
    case 'verticalWaves':
      return Math.sin(t.count * turned) * flip(height, t.bandHeight, t.bandOffset)
    case 'alternative':
      return (Math.tanh(CELL_SHARPNESS * Math.sin(t.count * turned)) / Math.tanh(CELL_SHARPNESS)) * flip(height, t.bandHeight, t.bandOffset)
    case 'bubbles': {
      const v = height / t.bubbleHeight
      const row = Math.floor(v)
      const across = frac((turned / TAU) * bubblesAround(t, pot.circumference) + (row % 2 ? 0.5 : 0)) - 0.5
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

/** Fades to nothing at the foot and the rim. A fade of 0 leaves that end alone. */
export const edgeWeight = (t: Pick<TextureSettings, 'footFadeHeight' | 'rimFadeHeight'>, height: number, potHeight: number) =>
  (t.footFadeHeight > 0 ? smooth(height / t.footFadeHeight) : 1) * (t.rimFadeHeight > 0 ? smooth((potHeight - height) / t.rimFadeHeight) : 1)

/** Everything but the pattern: how much of it shows at a place, 0 to 1. */
export function textureWeight(t: TextureSettings, p: Omit<TexturePoint, 'twist'>, pot: TexturedPot): number {
  const w = edgeWeight(t, p.height, pot.height) * gradientWeight(t, p.height, pot.height) * seamWeight(t.seamFadeAngle, p.angle, pot.sides)
  return w === 0 ? 0 : w * attractorWeight(t, p.angle, p.height, p.radius)
}

/** How far the wall stands out from the plain one, mm. */
export function textureOffset(t: TextureSettings, p: TexturePoint, pot: TexturedPot): number {
  const weight = textureReach(t) > 0 ? textureWeight(t, p, pot) : 0
  return weight === 0 ? 0 : t.amplitude * weight * pattern(t, p.angle - p.twist, p.height, pot)
}

/** The most the texture can stand out, mm: 0 when there is nothing to show. */
export const textureReach = (t: TextureSettings) => (t.type === 'none' || (t.type === 'image' && !t.image) ? 0 : t.amplitude)
/** Whether it goes in from the plain wall as well as out. */
export const goesInward = (type: TextureType) => type === 'waves' || type === 'verticalWaves' || type === 'alternative'

/** Steps round the pot that draw the pattern well. */
export function stepsAround(t: TextureSettings, circumference: number): number {
  switch (t.type) {
    case 'waves':
    case 'verticalWaves':
      return 12 * t.count
    case 'alternative':
      return 24 * t.count
    case 'bubbles':
      return 12 * bubblesAround(t, circumference)
    case 'image':
      return circumference / 0.6
    default:
      return 0
  }
}
/** The furthest apart two rows of points may be and still draw the pattern, mm. */
export function rowSpacing(t: TextureSettings): number {
  switch (t.type) {
    case 'verticalWaves':
    case 'alternative':
      return Math.min(BAND_TRANSITION, t.bandHeight) / 5
    case 'bubbles':
      return Math.min(1, t.bubbleHeight / 12)
    case 'image':
      return 0.6
    default:
      return 1.5
  }
}
