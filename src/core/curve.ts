/**
 * The curve that the outline and the foot ring are drawn with. It goes through its points: smooth ones, sharp corners,
 * and rounded corners, which it cuts across with an arc. Each stretch between two points is a cubic Bézier.
 *
 * Everything here works on nodes: x is the distance from the axis and y the height, in fired mm.
 */
import { clampedKnots, evalNurbs, type WeightedPoint } from './nurbs'
import type { CurveShape, Handle, PointKind } from './types'

export interface CurveNode extends CurveShape {
  x: number
  y: number
}

export type Side = 'in' | 'out'
type XY = [number, number]

/** A new corner's radius, mm: a hard edge is a weak spot in plaster and in clay. */
export const DEFAULT_CORNER = 2
export const MAX_CORNER = 200

export const curveShape = (kind: PointKind = 'smooth', patch: Partial<CurveShape> = {}): CurveShape => ({ kind, cornerRadius: DEFAULT_CORNER, straight: false, handleIn: null, handleOut: null, ...patch })

const EPS = 1e-9
const length = ([x, y]: XY) => Math.hypot(x, y)
const minus = (a: XY, b: XY): XY => [a[0] - b[0], a[1] - b[1]]
const plus = (a: XY, b: XY, k = 1): XY => [a[0] + b[0] * k, a[1] + b[1] * k]
const unit = (v: XY): XY => {
  const l = length(v)
  return l < EPS ? [0, 0] : [v[0] / l, v[1] / l]
}
const place = (n: CurveNode): XY => [n.x, n.y]
const vector = (h: Handle): XY => [h.across, h.up]
const handle = ([across, up]: XY): Handle => ({ across, up })

/** The first and last points have one side only, so whatever kind they are they are just ends. */
export const isEnd = (nodes: CurveNode[], i: number) => i === 0 || i === nodes.length - 1

/** One stretch, as the four points of its Bézier. */
export type Stretch = [XY, XY, XY, XY]

/**
 * The way a smooth point heads when its handles are automatic. Where the points turn back, in or out, the curve is upright
 * there, so a widest point is exactly as wide as you set it; and it never dips below a point.
 */
function heading(nodes: CurveNode[], i: number): XY {
  const [before, here, after] = [place(nodes[i - 1]), place(nodes[i]), place(nodes[i + 1])]
  const [a, b] = [minus(here, before), minus(after, here)]
  // Beside a straight stretch it runs on from the line.
  if (nodes[i - 1].straight !== nodes[i].straight) return unit(nodes[i].straight ? b : a)
  const [la, lb] = [length(a), length(b)]
  if (la < EPS || lb < EPS) return unit(la < EPS ? b : a)
  const [wa, wb] = [2 * lb + la, lb + 2 * la]
  // A weighted harmonic mean of the two slopes, which is 0 where they disagree.
  const mean = (k: 0 | 1) => {
    const [s, t] = [a[k] / la, b[k] / lb]
    return s * t <= EPS ? 0 : (wa + wb) / (wa / s + wb / t)
  }
  const v: XY = [mean(0), mean(1)]
  if (length(v) > EPS) return unit(v)
  // A ledge into an upright wall: keep to the ledge, so it doesn't dip.
  const flat = Math.abs(a[1]) < EPS ? a[0] : b[0]
  return Math.abs(flat) > EPS ? [Math.sign(flat), 0] : unit(plus(a, b))
}

/** The curve's stretches, before its rounded corners are cut. */
export function stretches(nodes: CurveNode[]): Stretch[] {
  const free = (i: number) => !isEnd(nodes, i) && nodes[i].kind === 'smooth'
  return nodes.slice(1).map((next, i): Stretch => {
    const node = nodes[i]
    const [p, q] = [place(node), place(next)]
    const chord = minus(q, p)
    const line: Stretch = [p, plus(p, chord, 1 / 3), plus(q, chord, -1 / 3), q]
    if (node.straight) return line
    const third = length(chord) / 3
    // Short enough that the two together never pass each other in height, which would fold the curve.
    const automatic = (at: number, sign: 1 | -1): XY => {
      const d = heading(nodes, at)
      const most = Math.max(0, chord[1]) / 2
      const l = d[1] * third > most ? most / d[1] : third
      return [d[0] * l * sign, d[1] * l * sign]
    }
    let start: XY | null = node.handleOut ? vector(node.handleOut) : free(i) ? automatic(i, 1) : null
    let end: XY | null = next.handleIn ? vector(next.handleIn) : free(i + 1) ? automatic(i + 1, -1) : null
    if (!start && !end) return line
    // A corner or an end aims at its neighbour's handle, for a plain bow with no wiggle.
    const half = ([x, y]: XY): XY => [x / 2, y / 2]
    start ??= half(minus(plus(q, end!), p))
    end ??= half(minus(plus(p, start), q))
    return [p, plus(p, start), plus(q, end), q]
  })
}

export function pointOn([a, b, c, d]: Stretch, t: number): XY {
  const s = 1 - t
  const [k0, k1, k2, k3] = [s * s * s, 3 * s * s * t, 3 * s * t * t, t * t * t]
  return [k0 * a[0] + k1 * b[0] + k2 * c[0] + k3 * d[0], k0 * a[1] + k1 * b[1] + k2 * c[1] + k3 * d[1]]
}

/** The way a stretch runs at `t`. */
export function headingOn(s: Stretch, t: number): XY {
  const [a, b, c, d] = s
  const u = 1 - t
  const v: XY = [0, 1].map((k) => u * u * (b[k] - a[k]) + 2 * u * t * (c[k] - b[k]) + t * t * (d[k] - c[k])) as XY
  if (length(v) > 1e-7) return unit(v)
  // A handle of no length: look a little way along instead.
  return unit(minus(pointOn(s, Math.min(1, t + 0.01)), pointOn(s, Math.max(0, t - 0.01))))
}

const isLine = ([a, b, c, d]: Stretch, within = 1e-6) => {
  const chord = minus(d, a)
  const l = length(chord)
  if (l < EPS) return length(minus(b, a)) + length(minus(c, d)) < within
  return [b, c].every((p) => {
    const v = minus(p, a)
    const along = (v[0] * chord[0] + v[1] * chord[1]) / l
    return Math.abs(v[0] * chord[1] - v[1] * chord[0]) / l < within && along > -within && along < l + within
  })
}

/** A stretch's samples, with how far along it each one is. */
interface Run {
  points: XY[]
  along: number[]
  ts: number[]
}
function run(s: Stretch): Run {
  const rough = length(minus(s[1], s[0])) + length(minus(s[2], s[1])) + length(minus(s[3], s[2]))
  const n = Math.min(Math.max(Math.ceil(rough / (isLine(s) ? 1 : 0.4)), 12), 240)
  const line = isLine(s, 1e-9)
  const out: Run = { points: [], along: [], ts: [] }
  for (let i = 0; i <= n; i++) {
    const p = i === 0 ? s[0] : i === n ? s[3] : line ? plus(s[0], minus(s[3], s[0]), i / n) : pointOn(s, i / n)
    out.along.push(i === 0 ? 0 : out.along[i - 1] + length(minus(p, out.points[i - 1])))
    out.points.push(p)
    out.ts.push(i / n)
  }
  return out
}
const total = (r: Run) => r.along[r.along.length - 1]
/** The place `distance` along a run. */
function atDistance(s: Stretch, r: Run, distance: number): { t: number; point: XY } {
  const i = Math.max(1, r.along.findIndex((d) => d >= distance - EPS))
  const k = Math.min(Math.max((distance - r.along[i - 1]) / Math.max(r.along[i] - r.along[i - 1], EPS), 0), 1)
  const t = r.ts[i - 1] + (r.ts[i] - r.ts[i - 1]) * k
  return { t, point: pointOn(s, t) }
}

/** A rounded corner as it was made. */
export interface Corner {
  /** Smaller than the radius asked for when there is no room for that. */
  radius: number
  /** How far back along each side it starts, and the angle it turns through. */
  reach: number
  turn: number
}

const angleBetween = (a: XY, b: XY) => Math.abs(Math.atan2(a[0] * b[1] - a[1] * b[0], a[0] * b[0] + a[1] * b[1]))

export interface SampledCurve {
  points: XY[]
  /** By node. Only corners that turn have one. */
  corners: Map<number, Corner>
}

/** The whole curve as points close together, with its rounded corners cut. */
export function sampleCurve(nodes: CurveNode[]): SampledCurve {
  if (nodes.length < 2) return { points: nodes.map(place), corners: new Map() }
  const parts = stretches(nodes)
  const runs = parts.map(run)
  const corners = new Map<number, Corner>()
  nodes.forEach((node, i) => {
    if (isEnd(nodes, i) || node.kind !== 'rounded') return
    const turn = Math.min(angleBetween(headingOn(parts[i - 1], 1), headingOn(parts[i], 0)), 2.97)
    if (turn > 1e-3) corners.set(i, { radius: node.cornerRadius, reach: node.cornerRadius * Math.tan(turn / 2), turn })
  })
  // Two corners on a short stretch share it.
  const room = runs.map((r, i) => {
    const wanted = (corners.get(i)?.reach ?? 0) + (corners.get(i + 1)?.reach ?? 0)
    return wanted > total(r) ? total(r) / wanted : 1
  })
  for (const [i, c] of corners) {
    const k = Math.min(room[i - 1], room[i])
    c.reach *= k
    c.radius *= k
  }
  const points: XY[] = []
  const add = (p: XY) => {
    const last = points[points.length - 1]
    if (!last || length(minus(p, last)) > 1e-7) points.push(p)
  }
  runs.forEach((r, i) => {
    const [from, to] = [corners.get(i)?.reach ?? 0, total(r) - (corners.get(i + 1)?.reach ?? 0)]
    add(from > 0 ? atDistance(parts[i], r, from).point : r.points[0])
    r.points.forEach((p, j) => r.along[j] > from + 1e-6 && r.along[j] < to - 1e-6 && add(p))
    const corner = corners.get(i + 1)
    if (!corner || corner.reach <= 0) return add(r.points[r.points.length - 1])
    const [a, b] = [atDistance(parts[i], r, to), atDistance(parts[i + 1], runs[i + 1], corner.reach)]
    const [ta, tb] = [headingOn(parts[i], a.t), headingOn(parts[i + 1], b.t)]
    const turn = angleBetween(ta, tb)
    const across = length(minus(b.point, a.point))
    // The Bézier closest to an arc: within 0.03% of its radius for a right angle.
    const h = turn < 1e-3 ? across / 3 : ((4 / 3) * Math.tan(turn / 4) * across) / (2 * Math.sin(turn / 2))
    const arc: Stretch = [a.point, plus(a.point, ta, h), plus(b.point, tb, -h), b.point]
    const steps = Math.max(8, Math.ceil((turn * 180) / Math.PI / 4))
    for (let k = 0; k <= steps; k++) add(pointOn(arc, k / steps))
  })
  return { points, corners }
}

export interface Nearest {
  stretch: number
  t: number
  x: number
  y: number
  distance: number
}
/** The place on the curve nearest to (x, y), rounded corners left out. */
export function nearestOn(nodes: CurveNode[], x: number, y: number): Nearest {
  let best: Nearest = { stretch: 0, t: 0, x: nodes[0].x, y: nodes[0].y, distance: Infinity }
  stretches(nodes).forEach((s, stretch) => {
    const off = (t: number) => {
      const [px, py] = pointOn(s, t)
      return Math.hypot(px - x, py - y)
    }
    let [at, least] = [0, Infinity]
    for (let i = 0; i <= 80; i++) if (off(i / 80) < least) [at, least] = [i / 80, off(i / 80)]
    let [lo, hi] = [Math.max(0, at - 1 / 80), Math.min(1, at + 1 / 80)]
    for (let i = 0; i < 40; i++) {
      const [a, b] = [lo + (hi - lo) / 3, hi - (hi - lo) / 3]
      if (off(a) < off(b)) hi = b
      else lo = a
    }
    const t = (lo + hi) / 2
    if (off(t) < best.distance - 1e-9) best = { stretch, t, x: pointOn(s, t)[0], y: pointOn(s, t)[1], distance: off(t) }
  })
  return best
}

// --- Changes. Each gives back new nodes and leaves the old ones alone. ---------------------------------------------

const swap = (nodes: CurveNode[], i: number, patch: Partial<CurveNode>) => nodes.map((n, at) => (at === i ? { ...n, ...patch } : n))

/** The handle in use on one side of a node, automatic or set by hand. */
export function handleOf(nodes: CurveNode[], i: number, side: Side): XY | null {
  const s = stretches(nodes)[side === 'out' ? i : i - 1]
  return s ? (side === 'out' ? minus(s[1], s[0]) : minus(s[2], s[3])) : null
}

/** Sets one handle. At a smooth point the other one turns with it and keeps its length; beside a straight stretch it stays in line with that. */
export function setHandle(nodes: CurveNode[], i: number, side: Side, to: XY): CurveNode[] {
  const [mine, other]: ('handleIn' | 'handleOut')[] = side === 'out' ? ['handleOut', 'handleIn'] : ['handleIn', 'handleOut']
  const node = nodes[i]
  if (node.kind !== 'smooth' || isEnd(nodes, i) || length(to) < EPS) return swap(nodes, i, { [mine]: handle(to) })
  const opposite = handleOf(nodes, i, side === 'out' ? 'in' : 'out')!
  if (side === 'out' ? nodes[i - 1].straight : node.straight) {
    const line = unit(opposite)
    const along = Math.min(to[0] * line[0] + to[1] * line[1], 0)
    return swap(nodes, i, { [mine]: handle([line[0] * along, line[1] * along]) })
  }
  return swap(nodes, i, { [mine]: handle(to), [other]: handle(plus([0, 0], unit(to), -length(opposite))) })
}

/** Makes the curve fuller (over 1) or tighter at a point, by the length of its handles. */
export function scaleHandles(nodes: CurveNode[], i: number, k: number): CurveNode[] {
  const sides = (['in', 'out'] as const).map((side) => [side, handleOf(nodes, i, side)] as const)
  return swap(nodes, i, Object.fromEntries(sides.filter(([, h]) => h).map(([side, h]) => [side === 'in' ? 'handleIn' : 'handleOut', handle([h![0] * k, h![1] * k])])))
}

export function setKind(nodes: CurveNode[], picks: number[], kind: PointKind): CurveNode[] {
  return nodes.map((n, i) => (picks.includes(i) && !isEnd(nodes, i) && n.kind !== kind ? { ...n, kind, cornerRadius: n.cornerRadius || DEFAULT_CORNER, handleIn: null, handleOut: null } : n))
}

export const clearHandles = (nodes: CurveNode[], picks: number[]) => nodes.map((n, i) => (picks.includes(i) ? { ...n, handleIn: null, handleOut: null } : n))

/** Whether the stretch from node `i` to the next is a straight line, set so or not. */
export const isStraight = (nodes: CurveNode[], i: number) => nodes[i].straight || isLine(stretches(nodes)[i], 1e-3)

/** Makes the stretch after node `i` a line, or a curve. */
export function setStraight(nodes: CurveNode[], i: number, straight: boolean): CurveNode[] {
  // Handles beside it go back to automatic, so a smooth point runs on from the line.
  const eased = nodes.map((n, at) => {
    if (at !== i && at !== i + 1) return n
    const smooth = n.kind === 'smooth' && !isEnd(nodes, at)
    return { ...n, ...(at === i || smooth ? { handleOut: null } : {}), ...(at === i + 1 || smooth ? { handleIn: null } : {}), ...(at === i ? { straight } : {}) }
  })
  if (straight || !isStraight(eased, i)) return eased
  // Nothing else bends it, between two corners say, so it starts with a gentle bow outwards.
  const [p, q] = [place(eased[i]), place(eased[i + 1])]
  const chord = minus(q, p)
  const out: XY = [chord[1] * 0.2, -chord[0] * 0.2]
  return bend(eased, i, plus(plus([0, 0], chord, 1 / 3), out), plus(plus([0, 0], chord, -1 / 3), out))
}

const bend = (nodes: CurveNode[], i: number, out: XY, into: XY) => setHandle(setHandle(swap(nodes, i, { straight: false }), i, 'out', out), i + 1, 'in', into)

/** Pulls the curve by (dx, dy) at place `t` of the stretch after node `i`, by its two handles. */
export function pullStretch(nodes: CurveNode[], i: number, t: number, dx: number, dy: number): CurveNode[] {
  const [a, b, c, d] = stretches(nodes)[i]
  const at = Math.min(Math.max(t, 0.15), 0.85)
  // Each handle moves by its own share, and together they move that place by exactly the pull.
  const [k1, k2] = [3 * (1 - at) ** 2 * at, 3 * (1 - at) * at * at]
  const [w1, w2] = [(1 - at) / (k1 * (1 - at) + k2 * at), at / (k1 * (1 - at) + k2 * at)]
  return bend(nodes, i, plus(minus(b, a), [dx, dy], w1), plus(minus(c, d), [dx, dy], w2))
}

/** A new point on the curve. Where handles were set by hand the curve keeps its exact shape. */
export function splitStretch(nodes: CurveNode[], i: number, t: number): CurveNode[] {
  const s = stretches(nodes)[i]
  const [x, y] = pointOn(s, t)
  const [node, next] = [nodes[i], nodes[i + 1]]
  const line = isStraight(nodes, i)
  const added: CurveNode = { x, y, ...curveShape(line ? 'rounded' : 'smooth', { straight: node.straight }) }
  const put = (a: CurveNode, b: CurveNode, c: CurveNode) => [...nodes.slice(0, i), a, b, c, ...nodes.slice(i + 2)]
  if (line || (!node.handleOut && !next.handleIn)) return put(node, added, next)
  const mix = (a: XY, b: XY) => plus(a, minus(b, a), t)
  const [ab, bc, cd] = [mix(s[0], s[1]), mix(s[1], s[2]), mix(s[2], s[3])]
  const [abc, bcd] = [mix(ab, bc), mix(bc, cd)]
  return put({ ...node, handleOut: handle(minus(ab, s[0])) }, { ...added, handleIn: handle(minus(abc, [x, y])), handleOut: handle(minus(bcd, [x, y])) }, { ...next, handleIn: handle(minus(cd, s[3])) })
}

/** A new point somewhere off the curve, in the stretch nearest to it. */
export function insertNode(nodes: CurveNode[], x: number, y: number): { nodes: CurveNode[]; at: number } {
  const { stretch } = nearestOn(nodes, x, y)
  const { straight } = nodes[stretch]
  const added: CurveNode = { x, y, ...curveShape(isStraight(nodes, stretch) ? 'rounded' : 'smooth', { straight }) }
  return { nodes: [...nodes.slice(0, stretch + 1), added, ...nodes.slice(stretch + 1)], at: stretch + 1 }
}

/** The stretch to put a new point in when no place is given: the longest. */
export const longestStretch = (nodes: CurveNode[]) => nodes.slice(1).reduce((best, n, i) => (Math.hypot(n.x - nodes[i].x, n.y - nodes[i].y) > Math.hypot(nodes[best + 1].x - nodes[best].x, nodes[best + 1].y - nodes[best].y) + 1e-9 ? i + 1 : best), 0)

export const moveNodes = (nodes: CurveNode[], picks: number[], dx: number, dy: number) => nodes.map((n, i) => (picks.includes(i) ? { ...n, x: n.x + dx, y: n.y + dy } : n))

const scaled = (h: Handle | null, kx: number, ky: number): Handle | null => h && { across: h.across * kx, up: h.up * ky }
/** Scales nodes, with the handles set by hand, about a place. */
export const scaleNodes = <T extends CurveNode>(nodes: T[], picks: number[] | null, kx: number, ky: number, [cx, cy]: XY = [0, 0]): T[] =>
  nodes.map((n, i) => (!picks || picks.includes(i) ? { ...n, x: cx + (n.x - cx) * kx, y: cy + (n.y - cy) * ky, handleIn: scaled(n.handleIn, kx, ky), handleOut: scaled(n.handleOut, kx, ky) } : n))

/** The points picked, spread evenly in height between the lowest and the highest. */
export function spaceEvenly(nodes: CurveNode[], picks: number[]): CurveNode[] {
  const order = [...picks].sort((a, b) => a - b)
  const [low, high] = [nodes[order[0]].y, nodes[order[order.length - 1]].y]
  return nodes.map((n, i) => (order.includes(i) ? { ...n, y: low + ((high - low) * order.indexOf(i)) / (order.length - 1) } : n))
}

// --- Designs drawn before points sat on the curve ------------------------------------------------------------------

/**
 * The same curve as an old set of control points, which only pulled on it. Each old piece is a cubic, so the match is
 * exact; pieces bent by a weight are split until they are within 0.01 mm. There are at least as many points as before,
 * one of them at each widest and narrowest place.
 */
export function fromControlPoints(old: WeightedPoint[]): CurveNode[] {
  const degree = Math.min(3, old.length - 1)
  const knots = clampedKnots(old.length, degree)
  const at = (u: number) => evalNurbs(old, degree, knots, u) as XY
  let cuts = [...new Set(knots)]
  const span = cuts[1] - cuts[0]
  // Widest and narrowest places, unless there is a point close by already.
  for (let i = 1; i < 400; i++) {
    const [a, b, c] = [at((i - 1) / 400)[0], at(i / 400)[0], at((i + 1) / 400)[0]]
    if ((b - a) * (c - b) < 0 && cuts.every((u) => Math.abs(u - i / 400) > span * 0.2)) cuts.push(i / 400)
  }
  cuts.sort((a, b) => a - b)
  const piece = (u: number, v: number): Stretch => {
    const [a, b, c, d] = [0, 1 / 3, 2 / 3, 1].map((k) => at(u + (v - u) * k))
    const mix = (...k: number[]) => [0, 1].map((n) => (k[0] * a[n] + k[1] * b[n] + k[2] * c[n] + k[3] * d[n]) / 6) as XY
    return [a, mix(-5, 18, -9, 2), mix(2, -9, 18, -5), d]
  }
  const off = (u: number, v: number) => {
    const s = piece(u, v)
    return Math.max(...[1 / 6, 1 / 2, 5 / 6].map((k) => length(minus(pointOn(s, k), at(u + (v - u) * k)))))
  }
  for (let i = 0; i < cuts.length - 1 && cuts.length < 90; ) {
    if (off(cuts[i], cuts[i + 1]) > 0.01) cuts.splice(i + 1, 0, (cuts[i] + cuts[i + 1]) / 2)
    else i++
  }
  while (cuts.length < old.length) {
    const gaps = cuts.slice(1).map((u, i) => length(minus(at(u), at(cuts[i]))))
    const widest = gaps.indexOf(Math.max(...gaps))
    cuts = [...cuts.slice(0, widest + 1), (cuts[widest] + cuts[widest + 1]) / 2, ...cuts.slice(widest + 1)]
  }
  const nodes: CurveNode[] = cuts.map((u) => ({ x: at(u)[0], y: at(u)[1], ...curveShape() }))
  for (let i = 0; i < nodes.length - 1; i++) {
    const s = piece(cuts[i], cuts[i + 1])
    if (isLine(s, 1e-4)) nodes[i].straight = true
    else {
      nodes[i].handleOut = handle(minus(s[1], s[0]))
      nodes[i + 1].handleIn = handle(minus(s[2], s[3]))
    }
  }
  return nodes
}
