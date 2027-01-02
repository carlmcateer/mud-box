/**
 * Where the camera of a 3D view goes when the view cube or the home button is pressed. Everything is in three.js space (Y up): the
 * model's front (-y) is +z here, its right +x, and its top +y.
 */
export type V3 = [number, number, number]

/** The lens, degrees from top to bottom: the usual one, and one so narrow, from so far away, that there is no perspective to see. */
export const WIDE = 35
export const FLAT = 0.25
/** The way a view looks from to begin with: right, up and towards the front. */
export const OPENING: V3 = [0.7, 0.55, 0.75]
/** Straight up and down stop this far short, radians, or there would be no telling which way round the view is. */
const POLE = 1e-4

/** Round from the front towards the right, and down from straight above, radians. */
export interface Angles {
  round: number
  down: number
}
export const anglesOf = ([x, y, z]: V3): Angles => ({ round: x === 0 && z === 0 ? 0 : Math.atan2(x, z), down: clampDown(Math.acos(y / Math.hypot(x, y, z))) })
export const clampDown = (down: number) => Math.min(Math.PI - POLE, Math.max(POLE, down))
export const directionOf = ({ round, down }: Angles): V3 => [Math.sin(down) * Math.sin(round), Math.cos(down), Math.sin(down) * Math.cos(round)]
/** Part of the way from one to the other, the short way round. The view never rolls. */
export const between = (a: Angles, b: Angles, u: number): Angles => {
  const turn = b.round - a.round - 2 * Math.PI * Math.round((b.round - a.round) / (2 * Math.PI))
  return { round: a.round + turn * u, down: a.down + (b.down - a.down) * u }
}

/** A side of the cube: which way it faces, and what is to the right of its name and above it. */
export interface Side {
  name: string
  faces: V3
  right: V3
  up: V3
  /** How it is turned into place, in CSS. */
  css: string
}
export const SIDES: Side[] = [
  { name: 'Front', faces: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], css: '' },
  { name: 'Right', faces: [1, 0, 0], right: [0, 0, -1], up: [0, 1, 0], css: 'rotateY(90deg)' },
  { name: 'Back', faces: [0, 0, -1], right: [-1, 0, 0], up: [0, 1, 0], css: 'rotateY(180deg)' },
  { name: 'Left', faces: [-1, 0, 0], right: [0, 0, 1], up: [0, 1, 0], css: 'rotateY(-90deg)' },
  { name: 'Top', faces: [0, 1, 0], right: [1, 0, 0], up: [0, 0, -1], css: 'rotateX(90deg)' },
  { name: 'Bottom', faces: [0, -1, 0], right: [1, 0, 0], up: [0, 0, 1], css: 'rotateX(-90deg)' },
]
/** Where a ninth of a side looks from: its middle, or the edge or corner `across` and `up` from it, each -1, 0 or 1. */
export const spot = ({ faces, right, up }: Side, across: number, above: number): V3 => faces.map((v, i) => v + across * right[i] + above * up[i] || 0) as V3

const half = (fov: number) => Math.tan((fov * Math.PI) / 360)
/** Half the height that is in view at a distance, and the distance at which that much is. */
export const reachAt = (distance: number, fov: number) => distance * half(fov)
export const distanceFor = (reach: number, fov: number) => reach / half(fov)

/** How far out from the middle of the picture a fitted model may come, as a part of the way to the edge. Less at the bottom, for the controls. */
const EDGE = { side: 0.88, top: 0.88, bottom: 0.72 }

/** What to look at, and how much either side of it, for all of a box to be in view from a direction. */
export function fit(min: V3, max: V3, from: V3, aspect: number, fov = WIDE): { target: V3; reach: number } {
  const f = directionOf(anglesOf(from))
  const across = Math.hypot(f[0], f[2])
  const r: V3 = [f[2] / across, 0, -f[0] / across]
  const u: V3 = [f[1] * r[2] - f[2] * r[1], f[2] * r[0] - f[0] * r[2], f[0] * r[1] - f[1] * r[0]]
  const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
  const middle = min.map((v, i) => (v + max[i]) / 2) as V3
  const corners = Array.from({ length: 8 }, (_, k) => middle.map((m, i) => ((k >> i) & 1 ? max[i] : min[i]) - m) as V3)
  // A corner `w` along an axis of the picture and `n` nearer than the middle is inside it when `w - c` is within `high` and `low` times
  // `distance - n`, with the picture's own middle at `c`. Each pair of corners needs a distance that leaves room for some `c`.
  const axes = ([[r, EDGE.side * aspect, EDGE.side * aspect], [u, EDGE.top, EDGE.bottom]] as const).map(([axis, high, low]) => ({ axis, high: high * half(fov), low: low * half(fov), at: corners.map((p) => ({ w: dot(p, axis), n: dot(p, f) })) }))
  const distance = Math.max(distanceFor(10, fov), ...axes.flatMap(({ high, low, at }) => at.flatMap((a) => at.map((b) => (a.w - b.w + high * a.n + low * b.n) / (high + low)))))
  const [x, y] = axes.map(({ high, low, at }) => (Math.max(...at.map(({ w, n }) => w - high * (distance - n))) + Math.min(...at.map(({ w, n }) => w + low * (distance - n)))) / 2)
  return { target: middle.map((m, i) => m + x * r[i] + y * u[i]) as V3, reach: reachAt(distance, fov) }
}

/** The nearest that is drawn. It keeps depths as finely apart as at arm's length however far back the camera is, or faces that touch would flicker. */
export const nearFor = (distance: number) => Math.min(distance * 0.3, Math.max(1, distance ** 2 / 250000))

/** Starts and stops gently. */
export const eased = (u: number) => u * u * (3 - 2 * u)
