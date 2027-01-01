import { Matrix4, Quaternion, Vector3 } from 'three'
import type { Cast } from '../core/piece'
import { bandsOver, hull } from '../core/bands'
import { CLIP, PRY, RAIL } from '../core/defaults'
import { PRY_BAR_LENGTH } from '../core/pryBar'
import type { MeshArrays, MouldResult, PartName, PieceKind } from '../core/types'
import { COLORS, explode } from './layout'

/** Keeps the side of a plane that `normal` points to: normal · x + constant ≥ 0. Model space, Z up. */
export interface Cut {
  normal: [number, number, number]
  constant: number
}
/** Something in the animation. Nothing ever leaves the list: what can't be seen has an opacity of 0. */
export interface Actor {
  key: string
  mesh: MeshArrays
  color: string
  opacity: number
  turn: Quaternion
  position: Vector3
  scale: [number, number, number]
  /** What it is cut away by, with its inside filled in. */
  cuts: Cut[]
  what: PieceKind | 'plaster' | 'shape' | 'slip' | 'spare' | 'band'
  part: PartName | null
}
type At = [number, number, number]
/**
 * What isn't part of the mould: tools (each by the point it works with), running plaster or slip, puffs of air and crumbs.
 * These come and go.
 */
export type Extra = { key: string } & (
  | { kind: 'ball'; at: At; radius: number; color: string; opacity: number }
  | { kind: 'stream'; path: At[]; radius: [number, number]; color: string }
  | { kind: 'jug' | 'gun' | 'rasp' | 'rib'; at: At; turn: Quaternion; scale?: number; opacity: number }
  | { kind: 'tub'; at: At; turn: Quaternion; scale?: number; opacity: number; radius: number; level: number; liquid: string }
)
/** What the camera should show, mm: `width` across and `height` up. */
export interface Frame {
  center: [number, number, number]
  width: number
  height: number
}
export type StepId = 'box' | 'pour' | 'set' | 'well' | 'unclip' | 'pry' | 'strip' | 'flex' | 'lift' | 'sand' | 'close' | 'band' | 'slip' | 'wait' | 'drain' | 'trim' | 'open' | 'done'
export interface Step {
  id: StepId
  label: string
  from: number
  to: number
}
export interface Process {
  steps: Step[]
  /** How long it takes to play, ms. */
  duration: number
  at: (t: number) => { actors: Actor[]; extras: Extra[]; frame: Frame }
}

export const PROCESS_COLORS = { slip: '#8a6a52', band: '#2f6fb0', wetPlaster: '#d9d2c5', air: '#9fd3f5' }
/** The way the cutaway faces: towards where the camera starts. */
const CORNER = new Vector3(0.68, -0.733, 0).normalize()
/** The same for a mould with a handle, which lies on the seam: along that, the cut shows all of it. */
const ALONG_SEAM = new Vector3(0, -1, 0)

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
/** How far through [from, to] `u` is, eased. */
const span = (u: number, from: number, to: number) => ease((u - from) / (to - from))
const mix = (a: number, b: number, u: number) => a + (b - a) * u
const mixColor = (a: string, b: string, u: number) =>
  `#${[1, 3, 5].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), u)).toString(16).padStart(2, '0')).join('')}`

const X = new Vector3(1, 0, 0)
const Y = new Vector3(0, 1, 0)
const Z = new Vector3(0, 0, 1)
const turned = (axis: Vector3, degrees: number) => new Quaternion().setFromAxisAngle(axis, (degrees * Math.PI) / 180)

interface Bounds {
  min: Vector3
  max: Vector3
}
function boundsOf(m: MeshArrays, q = new Quaternion()): Bounds {
  const e = new Matrix4().makeRotationFromQuaternion(q).elements
  const [min, max] = [new Vector3(Infinity, Infinity, Infinity), new Vector3(-Infinity, -Infinity, -Infinity)]
  const p = m.positions
  const v = new Vector3()
  for (let i = 0; i < p.length; i += 3) {
    const [x, y, z] = [p[i], p[i + 1], p[i + 2]]
    v.set(e[0] * x + e[4] * y + e[8] * z, e[1] * x + e[5] * y + e[9] * z, e[2] * x + e[6] * y + e[10] * z)
    min.min(v)
    max.max(v)
  }
  return { min, max }
}

/** Where a mesh is: turned, then moved. */
interface Pose {
  q: Quaternion
  p: Vector3
}
const along = ({ q, p }: Pose, by: [number, number, number]): Pose => ({ q, p: p.clone().add(new Vector3(...by)) })
/** Between two poses, turning about `middle` (a point of the mesh) and rising by `arc` half way. */
function between(a: Pose, b: Pose, middle: Vector3, u: number, arc = 0): Pose {
  if (u <= 0) return a
  if (u >= 1) return b
  const q = a.q.clone().slerp(b.q, u)
  const from = middle.clone().applyQuaternion(a.q).add(a.p)
  const to = middle.clone().applyQuaternion(b.q).add(b.p)
  const at = from.lerp(to, u)
  at.z += arc * Math.sin(Math.PI * u)
  return { q, p: at.sub(middle.clone().applyQuaternion(q)) }
}

/** The part of a path between two shares of its length. */
export function partOf(path: At[], from: number, to: number): At[] {
  const lengths = path.slice(1).map((p, i) => Math.hypot(p[0] - path[i][0], p[1] - path[i][1], p[2] - path[i][2]))
  const total = lengths.reduce((a, b) => a + b, 0)
  const [start, end] = [from * total, to * total]
  if (end - start < 0.5) return []
  const out: At[] = []
  let at = 0
  lengths.forEach((l, i) => {
    const point = (d: number) => [0, 1, 2].map((k) => mix(path[i][k], path[i + 1][k], l ? (d - at) / l : 0)) as At
    if (at + l >= start && out.length === 0) out.push(point(Math.max(start, at)))
    if (at + l > start && at < end) out.push(point(Math.min(end, at + l)))
    at += l
  })
  return out.filter((p, i) => i === 0 || Math.hypot(p[0] - out[i - 1][0], p[1] - out[i - 1][1], p[2] - out[i - 1][2]) > 1e-3)
}
/** The same path with its corners rounded, starting at most `cut` mm either side of each. */
const rounded = (path: At[], cut: number): At[] =>
  path.flatMap((p, i): At[] => {
    if (i === 0 || i === path.length - 1) return [p]
    const towards = (q: At): At => {
      const share = Math.min(0.5, cut / Math.max(1e-6, Math.hypot(q[0] - p[0], q[1] - p[1], q[2] - p[2])))
      return [mix(p[0], q[0], share), mix(p[1], q[1], share), mix(p[2], q[2], share)]
    }
    const [a, b] = [towards(path[i - 1]), towards(path[i + 1])]
    return [0, 0.25, 0.5, 0.75, 1].map((u) => [0, 1, 2].map((k) => (1 - u) ** 2 * a[k] + 2 * u * (1 - u) * p[k] + u ** 2 * b[k]) as At)
  })
/** Falling from a point, carried on sideways by `carry` mm in the direction `dir` (a level unit vector), down to `floor`. */
const falling = (from: At, dir: Vector3, carry: number, floor: number): At[] =>
  Array.from({ length: 12 }, (_, i): At => {
    const drop = Math.max(0, from[2] - floor) * (i / 11) ** 1.6
    const on = carry * (1 - Math.exp(-Math.sqrt(drop) / 3.5))
    return [from[0] + dir.x * on, from[1] + dir.y * on, from[2] - drop]
  })

/** The highest a mesh reaches over each of these places in x, once it is posed. */
function topsAt(m: MeshArrays, { q, p }: Pose, places: number[]): number[] {
  const v = new Vector3()
  const at = new Float32Array(m.positions.length)
  for (let i = 0; i < at.length; i += 3) v.fromArray(m.positions, i).applyQuaternion(q).add(p).toArray(at, i)
  const tops = places.map(() => 0)
  for (let i = 0; i < m.indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [m.indices[i + k] * 3, m.indices[i + ((k + 1) % 3)] * 3]
      places.forEach((x, n) => {
        const [u, w] = [at[a] - x, at[b] - x]
        if (u > 0 !== w > 0) tops[n] = Math.max(tops[n], mix(at[a + 2], at[b + 2], u / (u - w)))
      })
    }
  return tops
}

/** Where a mesh crosses the upright plane through the axis that `side` lies in: points (along `side`, z). */
function crossing(m: MeshArrays, side: Vector3): [number, number][] {
  const p = m.positions
  const out: [number, number][] = []
  const off = (i: number) => p[i * 3] * -side.y + p[i * 3 + 1] * side.x
  for (let i = 0; i < m.indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [m.indices[i + k], m.indices[i + ((k + 1) % 3)]]
      const [u, v] = [off(a), off(b)]
      if (u > 0 === v > 0) continue
      const w = u / (u - v)
      out.push([mix(p[a * 3] * side.x + p[a * 3 + 1] * side.y, p[b * 3] * side.x + p[b * 3 + 1] * side.y, w), mix(p[a * 3 + 2], p[b * 3 + 2], w)])
    }
  return out
}

/** A rubber band, stretched round the outside of these parts at z = 0. */
export function bandRound(parts: MeshArrays[], thickness = 2.2): MeshArrays {
  const points: [number, number][] = []
  for (const { positions: p } of parts) for (let i = 0; i < p.length; i += 3) points.push([p[i], p[i + 1]])
  return bandAlong(hull(points), thickness)
}
/** A rubber band stretched round an outline, at z = 0. */
export function bandAlong(loop: [number, number][], thickness = 2.2): MeshArrays {
  const n = loop.length
  const around = 10
  const positions = new Float32Array(n * around * 3)
  const indices: number[] = []
  loop.forEach(([x, y], i) => {
    const [a, b] = [loop[(i + n - 1) % n], loop[(i + 1) % n]]
    const [u, v] = [Math.atan2(y - a[1], x - a[0]), Math.atan2(b[1] - y, b[0] - x)]
    // Out from the corner, half way between its two edges' directions.
    const turn = Math.atan2(Math.sin(v - u), Math.cos(v - u))
    const out = u + turn / 2 - Math.PI / 2
    const reach = 1 / Math.max(0.5, Math.cos(turn / 2))
    for (let k = 0; k < around; k++) {
      const q = (2 * Math.PI * k) / around
      const r = (thickness * 1.4 + thickness * Math.cos(q)) * reach
      positions.set([x + r * Math.cos(out), y + r * Math.sin(out), thickness * 1.4 * Math.sin(q)], (i * around + k) * 3)
      const [p, s] = [i * around + k, i * around + ((k + 1) % around)]
      const [p2, s2] = [((i + 1) % n) * around + k, ((i + 1) % n) * around + ((k + 1) % around)]
      indices.push(p, p2, s2, p, s2, s)
    }
  })
  return { positions, indices: new Uint32Array(indices) }
}

/** How far a clip is turned in the pry slots, degrees, and how far it backs out of them. */
const PRY_TURN = 40
const PRY_BACK = 14
/** How far each wall has moved at a seam with the key in it turned this far: what the key's corners need beyond the slot. */
function spread(degrees: number): number {
  const a = (degrees * Math.PI) / 180
  const across = (half: number, thick: number, slot: number) => half * Math.sin(a) + (thick / 2) * Math.cos(a) - slot
  return Math.max(0, across(PRY.keyWidth / 2, PRY.keyRoot, PRY.mouth), across(PRY.keyWidth / 2 - 1, PRY.keyTip, PRY.inner))
}

/**
 * How far a board is shown closing where it bends, mm at its back, and the most it turns there, degrees. The gap down the
 * back of a hollow board really can close by `squeezed`. A relief cut closes by its own width, a third of `closes`: too little to see.
 */
const FLEX = { closes: 3, squeezed: 5, most: 8 }
/** How far the plaster springs up off a flexed board. */
const POP = 5
/** A strip of a flexed board between two relief cuts: where it stands on the bench at a bend from 0 to 1, and the cuts it is trimmed at. */
type Strip = (bend: number, lift: number) => { pose: Pose; cuts: Cut[] }

/** One part's box on the bench: what it is made of, where it stands and where its plaster ends up in the mould. */
interface Box {
  name: PartName
  poured: MeshArrays
  plaster: MeshArrays
  /** `side` is which way a piece lies from the middle in x, and `end` in y: the seams are at the two ends. */
  pieces: { kind: PieceKind; mesh: MeshArrays; side: number; end: number }[]
  /** The clip at each end with its key in the pry slot, turned `degrees`, for one of its pieces where it stands on the bench. */
  key: (end: number, degrees: number) => Pose
  /** A pry bar with its key there instead, if there are any. */
  barKey: ((end: number, degrees: number) => Pose) | null
  /** The middle of each clip as it stands on the bench, by end. */
  clipMiddle: (end: number) => Vector3
  /** y of the walls' rails at the two seams: the front one, then the back. */
  seams: [number, number]
  /** Takes the poured plaster and the pieces to the bench, board down, and the finished plaster likewise. */
  bench: Pose
  benchPlaster: Pose
  /** The finished plaster in the closed mould. */
  closed: Pose
  middle: Vector3
  /** On the bench: the block, the top of the finished plaster and the top of the walls. */
  block: Bounds
  finished: number
  hasPlug: boolean
  /** The strips of a board that bends, between its relief cuts or on each side of the top of a hollow shell. */
  strips: Strip[]
  /** The clips or pry bars that lever the board, in the slots in its back: the parts of each, which strip it turns with, and where it stands. */
  levers: Lever[]
}

/** A part of a clip, or a pry bar, in a slot: which strip of the board it turns with, and where it stands. */
interface Lever {
  kind: PieceKind
  mesh: MeshArrays
  strip: number
  pose: Pose
}

/** What the sides stand on, or close round. */
const isUnder = (name: PartName) => name === 'foot' || name === 'base'

/**
 * The whole job, start to finish: the box clipped together, the plaster poured and taken out, the mould closed and
 * banded, then slip poured, left, drained and trimmed, and the pot taken out. It uses the mould's own parts; `cast` is what the slip
 * becomes (null until it is ready).
 */
export function processLayout(result: MouldResult, cast: Cast | null, footInset: boolean): Process {
  const onePiece = result.parts[0].name === 'one-piece'
  const twoPart = result.parts[0].name === 'bottom-half'
  const base = result.parts.some((p) => p.name === 'base')
  /** The sides close this high over what they stand on, clear of its keys, and then come down. */
  const CLEAR = base ? 13 : 6
  const pot = cast?.piece ?? result.shape
  const slip = cast?.slip ?? null
  const spare = cast?.spare ?? []
  const FACING = result.hasHandle ? ALONG_SEAM : CORNER
  const cavity = boundsOf(result.cavity)
  const plasterBounds = result.parts.map((p) => boundsOf(p.plaster))
  /** The closed mould stands on the bench. */
  const lift = -Math.min(...plasterBounds.map((b) => b.min.z))
  const [mouldTop, mouldHalf] = [Math.max(...plasterBounds.map((b) => b.max.z)) + lift, Math.max(...plasterBounds.map((b) => Math.max(b.max.x, b.max.y, -b.min.x, -b.min.y)))]
  const home: Pose = { q: new Quaternion(), p: new Vector3(0, 0, lift) }

  // --- The boxes on the bench, the way up they are poured.
  const sides = result.parts.filter((p) => p.name.startsWith('side-')).length
  const flat = result.parts.map((part, i) => {
    const q = onePiece ? new Quaternion() : part.name === 'top-half' ? new Quaternion() : part.name === 'foot' || part.name === 'base' || part.name === 'bottom-half' ? turned(X, 180) : turned(X, 90).multiply(turned(Z, (-360 * i) / sides))
    // A one-piece block is given as it is poured, and its plaster as it is used: the other way up.
    const qPlaster = onePiece ? turned(X, 180) : q
    const pieces = result.assembly.filter((x) => x.side === part.name)
    const [board, block] = [boundsOf(pieces[0].mesh, q), boundsOf(part.poured, q)]
    const all = pieces.map((x) => boundsOf(x.mesh, q))
    const outer = { min: new Vector3(Infinity, Infinity, Infinity), max: new Vector3(-Infinity, -Infinity, -Infinity) }
    for (const b of all) {
      outer.min.min(b.min)
      outer.max.max(b.max)
    }
    return { part, q, qPlaster, pieces, board, block, all, outer, plaster: boundsOf(part.plaster, qPlaster) }
  })
  const slide = 42
  const bar = result.pieces.find((x) => x.kind === 'pry-bar')?.print
  const cell = [Math.max(...flat.map((f) => f.outer.max.x - f.outer.min.x)) + 2 * slide + 12, Math.max(...flat.map((f) => f.outer.max.y - f.outer.min.y)) + 40]
  const columns = flat.length <= 3 ? flat.length : Math.ceil(flat.length / 2)
  const rows = Math.ceil(flat.length / columns)
  // Room between two rows for a clip with its key in a seam.
  if (rows > 1) cell[1] += bar ? 24 + PRY_BAR_LENGTH - CLIP.gripWidth - PRY.keyLength : 24
  const boxes: Box[] = flat.map((f, i) => {
    const row = Math.floor(i / columns)
    const inRow = Math.min(columns, flat.length - row * columns)
    const x = ((i % columns) - (inRow - 1) / 2) * cell[0]
    const y = ((rows - 1) / 2 - row) * cell[1]
    const centre = f.block.min.clone().add(f.block.max).multiplyScalar(0.5)
    const p = new Vector3(x - centre.x, y - centre.y, -f.board.min.z)
    // The two meshes of the plaster line up at the board: only the top differs.
    const plasterCentre = f.plaster.min.clone().add(f.plaster.max).multiplyScalar(0.5)
    const pPlaster = new Vector3(x - plasterCentre.x, y - plasterCentre.y, p.z + f.block.min.z - f.plaster.min.z)
    const mesh = boundsOf(f.part.plaster)
    const onBench = (kinds: PieceKind[], end = 0) => {
      const of = f.all.filter((b, k) => kinds.includes(f.pieces[k].kind) && (!end || Math.sign((b.min.y + b.max.y) / 2 - centre.y) === end))
      const min = of.reduce((m, b) => m.min(b.min), new Vector3(Infinity, Infinity, Infinity)).add(p)
      return { min, max: of.reduce((m, b) => m.max(b.max), new Vector3(-Infinity, -Infinity, -Infinity)).add(p) }
    }
    const walls = onBench(['wall'])
    /** Turns a clip over so that the key on its grip points into the seam at that end, and gives where the key's tip was and goes. */
    const keyed = (end: number) => {
      const handle = onBench(['handle'], end)
      // The key makes the grip stick out further on one side of the box's middle.
      const way = handle.max.x - x > x - handle.min.x ? 1 : -1
      const tip = new Vector3(way > 0 ? handle.max.x : handle.min.x, (end > 0 ? handle.min.y : handle.max.y) + (end * PRY.keyTip) / 2, handle.max.z - CLIP.gripHeight / 2)
      // One face of the key is flat and the other slopes, so its middle leans a little.
      const points = new Vector3(way * PRY.keyLength, (-end * (PRY.keyRoot - PRY.keyTip)) / 2, 0).normalize()
      const into = new Vector3(0, -end, 0)
      const from = new Matrix4().makeBasis(points, Z, points.clone().cross(Z))
      const to = new Matrix4().makeBasis(into, Z.clone().negate(), into.clone().cross(Z.clone().negate()))
      const over = new Quaternion().setFromRotationMatrix(to.multiply(from.transpose()))
      const rail = end > 0 ? walls.max.y : walls.min.y
      const slot = new Vector3(x, rail - end * (RAIL.length - PRY.from - 0.6), walls.max.z - PRY.height / 2)
      return { tip, over, into, slot }
    }
    /**
     * The board as strips, hinged on the skin over each cut. Its edges go down, away from the plaster, which closes the
     * cuts and draws the piece in from the plaster round it.
     */
    const strips = ((): Strip[] => {
      const at = f.part.bends.map((c) => x + c).sort((a, b) => a - b)
      if (at.length === 0) return []
      const { mesh } = f.pieces[0]
      const home: Pose = { q: f.q, p }
      const tops = topsAt(mesh, home, at)
      const turns = tops.map((top) => Math.min((FLEX.most * Math.PI) / 180, (f.part.hollow ? FLEX.squeezed : FLEX.closes) / top))
      const middle = (at.length - 1) / 2
      /** Turns what is right of a cut down about its hinge, or up for a minus angle. */
      const about = (i: number, angle: number): Pose => {
        const q = new Quaternion().setFromAxisAngle(Y, angle)
        const hinge = new Vector3(at[i], 0, tops[i])
        return { q, p: hinge.clone().sub(hinge.clone().applyQuaternion(q)) }
      }
      const then = (a: Pose, b: Pose): Pose => ({ q: a.q.clone().multiply(b.q), p: b.p.clone().applyQuaternion(a.q).add(a.p) })
      return Array.from({ length: at.length + 1 }, (_, k) => (bend: number, lift: number) => {
        let turn: Pose = { q: new Quaternion(), p: new Vector3(0, 0, lift) }
        // Out from the middle, which is either a cut that both halves turn about, or a strip that stays level.
        if (k > middle) for (let i = Math.ceil(middle); i < k; i++) turn = then(turn, about(i, (i === middle ? 0.5 : 1) * turns[i] * bend))
        else for (let i = Math.floor(middle); i >= k; i--) turn = then(turn, about(i, -(i === middle ? 0.5 : 1) * turns[i] * bend))
        const side = (i: number, way: 1 | -1): Cut => {
          const normal = new Vector3(way, 0, 0).applyQuaternion(turn.q)
          return { normal: normal.toArray(), constant: -normal.dot(new Vector3(at[i], 0, 0).applyQuaternion(turn.q).add(turn.p)) }
        }
        return { pose: then(turn, home), cuts: [...(k > 0 ? [side(k - 1, 1)] : []), ...(k < at.length ? [side(k, -1)] : [])] }
      })
    })()
    /** A clip with the plain end of its grip up in each slot, its key pointing down and its jaw lying along the board; or a pry bar. */
    const levers = f.part.slots.flatMap(([sx, sy, sz]): Lever[] => {
      const slot = new Vector3(sx, sy, sz).applyQuaternion(f.q).add(p)
      const strip = slot.x > x ? 1 : 0
      const end = strip ? 1 : -1
      if (bar) {
        // Its flat side faces the other bar, so the round one is where you push.
        const q = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(Z.clone().negate(), Y.clone().multiplyScalar(end), new Vector3(end, 0, 0)))
        return [{ kind: 'pry-bar', mesh: bar, strip, pose: { q, p: slot.clone().sub(new Vector3(-PRY_BAR_LENGTH / 2, 0, CLIP.gripThickness / 2).applyQuaternion(q)) } }]
      }
      const handle = onBench(['handle'], end)
      const way = handle.max.x - x > x - handle.min.x ? 1 : -1
      const plain = new Vector3(way > 0 ? handle.min.x : handle.max.x, (handle.min.y + handle.max.y) / 2, handle.max.z - CLIP.gripHeight / 2)
      const [points, down, front] = [new Vector3(way, 0, 0), Z.clone().negate(), Y.clone().negate()]
      const from = new Matrix4().makeBasis(points, Z, points.clone().cross(Z))
      const turn = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(down, front, down.clone().cross(front)).multiply(from.transpose()))
      const pose: Pose = { q: turn.clone().multiply(f.q), p: p.clone().sub(plain).applyQuaternion(turn).add(slot) }
      return f.pieces.flatMap(({ kind, mesh }, k) => ((kind === 'clip' || kind === 'handle') && Math.sign((f.all[k].min.y + f.all[k].max.y) / 2 - centre.y) === end ? [{ kind, mesh, strip, pose }] : []))
    })
    const keys = { [-1]: keyed(-1), 1: keyed(1) } as Record<number, ReturnType<typeof keyed>>
    const middles = Object.fromEntries([-1, 1].map((end) => {
      const b = onBench(['clip', 'handle'], end)
      return [end, b.min.clone().add(b.max).multiplyScalar(0.5)]
    })) as Record<number, Vector3>
    return {
      name: f.part.name,
      poured: f.part.poured,
      plaster: f.part.plaster,
      pieces: f.pieces.map((m, k) => ({ kind: m.kind, mesh: m.mesh, side: Math.sign((f.all[k].min.x + f.all[k].max.x) / 2 - centre.x), end: Math.sign((f.all[k].min.y + f.all[k].max.y) / 2 - centre.y) })),
      key: (end, degrees) => {
        const { tip, over, into, slot } = keys[end]
        // Both lean to the left, so that neither hides its seam from where the camera starts.
        const turn = turned(into, end * degrees).multiply(over)
        return { q: turn.clone().multiply(f.q), p: p.clone().sub(tip).applyQuaternion(turn).add(slot) }
      },
      barKey: !bar ? null : (end, degrees) => {
        const { into, slot } = keys[end]
        const points = new Vector3(PRY.keyLength, 0, (PRY.keyTip - PRY.keyRoot) / 2).normalize()
        const from = new Matrix4().makeBasis(points, Y, points.clone().cross(Y))
        const over = new Quaternion().setFromRotationMatrix(new Matrix4().makeBasis(into, Z, into.clone().cross(Z)).multiply(from.transpose()))
        const q = turned(into, end * degrees).multiply(over)
        return { q, p: slot.clone().sub(new Vector3(PRY_BAR_LENGTH / 2, 0, PRY.keyTip / 2).applyQuaternion(q)) }
      },
      clipMiddle: (end) => middles[end],
      seams: [walls.min.y, walls.max.y],
      bench: { q: f.q, p },
      benchPlaster: { q: f.qPlaster, p: pPlaster },
      closed: home,
      middle: mesh.min.clone().add(mesh.max).multiplyScalar(0.5),
      block: { min: f.block.min.clone().add(p), max: f.block.max.clone().add(p) },
      finished: f.plaster.max.z + pPlaster.z,
      hasPlug: f.pieces.some((m) => m.kind === 'plug'),
      strips: f.pieces.some((m) => m.kind === 'plug') ? [] : strips,
      levers,
    }
  })
  const air = boxes.some((b) => b.hasPlug)
  const flexes = boxes.some((b) => b.strips.length > 0)
  const levered = boxes.some((b) => b.levers.length > 0)
  const wallTop = Math.max(...boxes.map((b) => b.block.max.z))
  const bands = onePiece ? [] : twoPart ? [-1, 1] : [0.18, 0.5, 0.82]
  /** Over the top and under the bottom of two halves, each side of the opening: drawn round its own middle. */
  const over = bandsOver(result)
  const overMiddle = over ? (Math.min(...over.loop.map(([, z]) => z)) + Math.max(...over.loop.map(([, z]) => z))) / 2 : 0
  /** Two halves stand on the bands that go under them. */
  const STAND = twoPart ? 7 : 0
  const band = onePiece ? null : over ? bandAlong(over.loop.map(([x, z]) => [x, z - overMiddle])) : bandRound(result.parts.filter((p) => !isUnder(p.name)).map((p) => p.plaster))
  const sideZ = plasterBounds.filter((_, i) => !isUnder(result.parts[i].name))
  const [sideLow, sideHigh] = [Math.min(...sideZ.map((b) => b.min.z)) + lift, Math.max(...sideZ.map((b) => b.max.z)) + lift]
  /** How high the boxes are lifted to take their boards off. */
  const RISE = air ? 112 : bar && levered ? 130 : 85
  const caught = (name: PartName) => result.lockedParts.includes(name)

  // --- The steps.
  const plan: [StepId, string, number][] = [
    ['box', 'Clip the plastic parts together', 6],
    ['pour', 'Pour the plaster', 5.5],
    ['set', 'Let it set', 1.5],
    ...(twoPart ? [['well', 'Pull the reservoir plug out of the top half', 3] as [StepId, string, number]] : []),
    ['unclip', 'Pull the clips up', 2],
    ['pry', `Part the walls with the key on each ${bar ? 'pry bar' : 'clip'}`, 9],
    ['strip', 'Pull the walls off', 2.5],
    ...(flexes ? [['flex', levered ? `Flex the boards: push a ${bar ? 'pry bar' : 'clip'} into each slot, and squeeze` : result.parts.some((p) => p.hollow) ? 'Flex the boards by squeezing their grips' : 'Flex the boards along their relief cuts', 5] as [StepId, string, number]] : []),
    ['lift', result.handled ? 'Lift the plaster off its board, then take out the half handles' : !air ? 'Lift the plaster off its board' : onePiece ? 'Blow the plaster off its board' : twoPart ? 'Lift the plaster off, with air under the foot' : 'Lift the plaster off, with air under the foot', air || result.handled ? 6 : 4],
    ['sand', twoPart ? 'Rasp both halves flat, then let them dry' : 'Rasp the back flat, then let it dry', 5],
    ['close', onePiece ? 'Turn the mould over' : twoPart ? 'Close the mould: the top half goes on the bottom' : 'Close the mould', onePiece ? 3 : base ? 6.5 : 5],
    ...(onePiece ? [] : [['band', twoPart ? 'Put rubber bands over the top and under the bottom' : 'Hold it with rubber bands', 3] as [StepId, string, number]]),
    ['slip', 'Pour in the slip', 6],
    ['wait', 'Wait while the wall builds up', 3],
    ['drain', 'Pour out the rest', 9],
    ['trim', twoPart ? 'Trim the spare clay off the rim, before opening' : 'Trim the spare clay off the rim', 7],
    ['open', onePiece ? 'Lift the pot out' : 'Take off the bands and open the mould', 6],
    ['done', 'The cast pot, ready to dry and fire', 3],
  ]
  const total = plan.reduce((sum, [, , s]) => sum + s, 0)
  const times = new Map<string, Step>()
  let clock = 0
  for (const [id, label, seconds] of plan) {
    times.set(id, { id, label, from: clock / total, to: (clock + seconds) / total })
    clock += seconds
  }
  const steps = [...times.values()]
  /** How far through a step it is, 0 to 1, not eased. */
  const through = (id: string, t: number) => {
    const s = times.get(id)
    return s ? Math.min(1, Math.max(0, (t - s.from) / (s.to - s.from))) : 1
  }

  // --- Tipping the mould over to drain it, about a line through its middle that the cutaway faces along.
  const lipRadius = (() => {
    const p = result.cavity.positions
    let r = 0
    for (let i = 0; i < p.length; i += 3) if (p[i + 2] > cavity.max.z - 0.01 && p[i] < 0.01) r = Math.max(r, Math.hypot(p[i], p[i + 1]))
    return r
  })()
  const pivot = mouldTop / 2
  const lip = cavity.max.z + lift - pivot
  /** The way it is tipped: level, and in the plane of the cutaway. */
  const sideways = new Vector3().crossVectors(FACING, Z)
  const reach = Math.hypot(mouldHalf * 1.42, pivot)
  const TUB = 40
  const tipAt = (drain: number) => Math.PI * (span(drain, 0.1, 0.64) - span(drain, 0.72, 0.91))
  /** Up out of the way of the tub, and high enough that no corner touches the bench. */
  const raiseAt = (drain: number) => {
    const a = tipAt(drain)
    return Math.max(0, pivot * Math.abs(Math.cos(a)) + mouldHalf * Math.SQRT2 * Math.sin(a) - pivot) + TUB * (span(drain, 0, 0.1) - span(drain, 0.9, 1))
  }
  /** A point of the cutaway's plane (out from the axis, up from the pivot) once it is tipped: how far sideways, and how high. */
  const tipped = ([out, up]: [number, number], a: number): [number, number] => [out * Math.cos(a) + up * Math.sin(a), up * Math.cos(a) - out * Math.sin(a)]
  const overLip = (a: number) => tipped([lipRadius, lip], a)[1]
  const inProfile = (points: [number, number][]) => hull(points.map(([x, z]): [number, number] => [x, z + lift - pivot]))
  const well = inProfile(crossing(result.cavity, sideways))
  const block = inProfile(result.parts.flatMap((p) => crossing(p.plaster, sideways)))
  /** The outside of the block from its top edge down, on the side that tips. */
  const flank = (() => {
    const [high, start] = [Math.max(...block.map((p) => p[1])), block.length]
    const top = block.reduce((best, p, i) => (p[1] > high - 0.05 && (best < 0 || p[0] > block[best][0]) ? i : best), -1)
    return Array.from({ length: start }, (_, i) => block[(top - i + start) % start]).filter(([x]) => x > lipRadius)
  })()
  /** How much is left in it, from 1 to 0, by the depth of liquid under the lip. */
  const leftAt = (a: number) => {
    const depth = (q: number) => Math.min(overLip(q), lip - 1) - Math.min(...well.map((p) => tipped(p, q)[1]))
    return Math.max(0, depth(a) / depth(0))
  }
  /** When it starts to run over, and when it has all gone. */
  const [spills, empty] = (() => {
    const times = Array.from({ length: 600 }, (_, i) => (i / 600) * 0.7)
    const first = (test: (u: number) => boolean, otherwise: number) => times.find(test) ?? otherwise
    return [first((u) => overLip(tipAt(u)) < lip - 1, 0.12), first((u) => tipAt(u) > 0.5 && leftAt(tipAt(u)) < 0.012, 0.56)]
  })()
  /** The way the slip runs at a tilt: from the lip, across the top of the plaster while that slopes down, then falling clear. */
  const run = (drain: number, floor: number): At[] => {
    const a = tipAt(drain)
    const thick = 4
    const local: [number, number][] = [[lipRadius - 3, lip - 1]]
    let furthest = tipped(local[0], a)[0]
    for (const p of [[lipRadius + 2, lip + thick * 0.6], ...flank.map(([x, z], i): [number, number] => [x + thick * (i ? 1 : 0.6), z + thick * (i ? 0.4 : 1)])] as [number, number][]) {
      const out = tipped(p, a)[0]
      if (out < furthest + 0.05) break
      local.push(p)
      furthest = out
    }
    const world = local.map((p): At => {
      const [out, up] = tipped(p, a)
      return [sideways.x * out, sideways.y * out, up + pivot + raiseAt(drain) + STAND]
    })
    return rounded([...world.slice(0, -1), ...falling(world[world.length - 1], sideways, 9 * Math.max(0.15, Math.cos(a)) + 3, floor)], 5)
  }
  /** Wide enough to catch it wherever it lands. */
  const tub = (() => {
    const lands = Array.from({ length: 30 }, (_, i) => run(mix(spills, empty + 0.06, i / 29), 3)).map((p) => p[p.length - 1]).map(([x, y]) => x * sideways.x + y * sideways.y)
    const [near, far] = [Math.min(...lands), Math.max(...lands)]
    return { middle: (near + far) / 2, radius: (far - near) / 2 + 16 }
  })()
  /** The rim, where the slip well's ledge is trimmed off. */
  const [rimZ, ledge] = (() => {
    const p = result.cavity.positions
    const z = boundsOf(result.shape).max.z
    let r = 0
    for (let i = 0; i < p.length; i += 3) if (Math.abs(p[i + 2] - z) < 0.02 && p[i] < 0.01) r = Math.max(r, Math.hypot(p[i], p[i + 1]))
    return [z + lift, r]
  })()

  const frames = {
    // Seen from a corner, so its rows run across at a slant.
    bench: { center: [0, 0, wallTop * 0.4], width: (columns * cell[0] * 0.73 + rows * cell[1] * 0.68) * 0.9, height: wallTop + rows * cell[1] * 0.75 + columns * 45 } as Frame,
    mould: { center: [0, 0, mouldTop * 0.5], width: mouldHalf * 3.4, height: mouldTop + mouldHalf * 1.5 } as Frame,
    tip: { center: [sideways.x * tub.middle * 0.35, sideways.y * tub.middle * 0.35, reach + TUB * 0.8], width: reach * 2 + tub.radius * 2.4, height: reach * 2.7 + TUB } as Frame,
    trim: { center: [0, 0, rimZ], width: ledge * 5, height: ledge * 4.2 } as Frame,
    open: { center: [0, 0, mouldTop * 0.55], width: mouldHalf * 4.6, height: mouldTop * 1.5 + mouldHalf * 1.6 } as Frame,
    pot: { center: [0, 0, cavity.max.z * 0.42], width: cavity.max.x * 3.4, height: cavity.max.z * 1.7 } as Frame,
  }
  /** Close in on a seam, the front one and then the back, of the box nearest the middle at the front. */
  const nearest = boxes.reduce((best, b) => (b.seams[0] < best.seams[0] - 1 && rows > 1 ? b : Math.abs(b.block.min.x + b.block.max.x) < Math.abs(best.block.min.x + best.block.max.x) - 1 && b.block.min.y < best.block.max.y ? b : best))
  const [prySeam, pryBehind] = nearest.seams.map((y, i): Frame => ({ center: [(nearest.block.min.x + nearest.block.max.x) / 2, y, nearest.block.max.z + 8 * i], width: 125 + 30 * i, height: 110 + 25 * i }))
  /** The front of the same box, held up off the bench, where the ends of the relief cuts show. */
  const flexFrame: Frame = { center: [(nearest.block.min.x + nearest.block.max.x) / 2, nearest.block.min.y, RISE + nearest.block.min.z + (bar && levered ? -35 : levered ? -12 : 14)], width: bar && levered ? 260 : levered ? 200 : 175, height: bar && levered ? 205 : levered ? 155 : 105 }
  const blend = (a: Frame, b: Frame, u: number): Frame => ({ center: [0, 1, 2].map((i) => mix(a.center[i], b.center[i], u)) as Frame['center'], width: mix(a.width, b.width, u), height: mix(a.height, b.height, u) })

  /** How far up out of the bottom half the pot has to go, and the top half off the pot. */
  const [outOfBottom, offTheTop] = [(result.seam ?? 0) + 14, cavity.max.z - (result.seam ?? 0) + 14]

  const at = (t: number) => {
    const flex = flexes ? through('flex', t) : 0
    const [box, pour, unclip, pry, strip, liftOff, sand, close, banded, fill, wait, drain, trim, open, done] = ['box', 'pour', 'unclip', 'pry', 'strip', 'lift', 'sand', 'close', 'band', 'slip', 'wait', 'drain', 'trim', 'open', 'done'].map((id) => through(id, t))
    const wellOut = twoPart ? through('well', t) : 0
    const actors: Actor[] = []
    const extras: Extra[] = []
    const add = (key: string, mesh: MeshArrays, pose: Pose, color: string, opacity: number, what: Actor['what'], part: PartName | null, more: Partial<Actor> = {}) =>
      actors.push({ key, mesh, color, opacity, turn: pose.q, position: pose.p, scale: [1, 1, 1], cuts: [], what, part, ...more })

    // --- The boxes: assembled, filled, stripped.
    const rise = RISE
    /** A jug tipped by its spout at `at`, with its body towards `heading` (degrees). `u` runs over the whole pour. */
    const jug = (key: string, at: At, heading: number, u: number, scale = 1) =>
      extras.push({ key, kind: 'jug', at: [at[0], at[1], at[2] + 18 * (1 - span(u, 0, 0.12))], turn: turned(Z, heading).multiply(turned(Y, -(12 + 46 * span(u, 0.04, 0.16) + 34 * span(u, 0.2, 0.88) - 80 * span(u, 0.9, 1)))), scale, opacity: Math.min(span(u, 0, 0.07), 1 - span(u, 0.93, 1)) })
    /** What runs from it: it falls until it lands, and its end follows it down. */
    const poured = (key: string, path: At[], color: string, u: number, starts: number, stops: number, thick = 3.4) => {
      const shown = partOf(path, ease((u - stops) / 0.05) ** 2, Math.min(1, Math.max(0, (u - starts) / 0.05)) ** 1.5)
      if (shown.length > 1) extras.push({ key, kind: 'stream', path: shown, radius: [thick, thick * 0.8], color })
    }
    // Up off the bench with its board, which then drops away, and the plaster is set down.
    const up = rise * ((flexes ? span(flex, 0, 0.24) : span(liftOff, 0, 0.22)) - span(liftOff, 0.8, 1))
    // Flexed twice: the second time it lets go, and it stays bent until the plaster is clear.
    const bend = span(flex, 0.32, 0.5) - 0.85 * span(flex, 0.54, 0.66) + 0.85 * span(flex, 0.7, 0.86) - span(liftOff, 0.25, 0.5)
    // One seam and then the other: each clip is turned over, its key pushed into the slot, turned, and pulled out.
    const prying = (end: number) => {
      const v = end < 0 ? pry / 0.56 : (pry - 0.42) / 0.58
      const turn = PRY_TURN * span(v, 0.55, 0.76)
      return { over: span(v, 0, 0.44), degrees: turn - PRY_TURN * span(v, 0.82, 0.89), back: PRY_BACK * (1 - span(v, 0.44, 0.53) + span(v, 0.89, 0.98)), opened: spread(turn), gone: span(v, 0.9, 1) }
    }
    const [front, behind] = [prying(-1), prying(1)]
    boxes.forEach((b) => {
      const blown = b.hasPlug
      const off = span(liftOff, blown ? 0.42 : 0.25, blown ? 0.68 : 0.55)
      const tall = b.block.max.z
      const settle = b.block.min.z * span(liftOff, 0.8, 1)
      const gone = 1 - span(liftOff, 0.62, 0.78)
      const seen = 1 - span(strip, 0.75, 1)
      /** A wall, or its label, `off` mm out sideways and swung by what each seam has been opened. */
      const wallAt = (side: number, off: number): Pose => {
        const [y0, y1] = b.seams
        const swing = new Quaternion().setFromAxisAngle(Z, (side * (front.opened - behind.opened)) / (y1 - y0))
        const hinge = new Vector3((b.block.min.x + b.block.max.x) / 2, y1, 0)
        const p = b.bench.p.clone().sub(hinge).applyQuaternion(swing).add(hinge)
        return { q: swing.multiply(b.bench.q), p: p.add(new Vector3(side * (behind.opened + off), 0, 0)) }
      }
      const popped = b.strips.length > 0 ? POP * span(flex, 0.8, 0.9) : 0
      /** How far the plaster has moved up off where it was poured. */
      const z = up + (popped + rise * 0.35 * off) * (1 - span(liftOff, 0.8, 1)) - settle
      for (const [i, x] of b.pieces.entries()) {
        const key = `${b.name}-${x.kind}-${i}`
        if (x.kind === 'board') {
          // While it is flexed, its strips take its place.
          const bent = b.strips.length > 0 && bend > 0.001
          add(key, x.mesh, along(b.bench, [0, 0, up]), COLORS.board, bent ? 0 : gone, 'board', b.name)
          b.strips.forEach((strip, k) => {
            const { pose, cuts } = strip(Math.max(0, bend), up)
            add(`${b.name}-strip-${k}`, x.mesh, pose, COLORS.board, bent ? 1 : 0, 'board', b.name, { cuts })
          })
          // The clips go in once the board is up, and turn with its halves. They are taken out as the board goes.
          for (const { kind, mesh, strip, pose } of b.levers) {
            const half = b.strips[strip](Math.max(0, bend), up).pose
            const q = half.q.clone().multiply(b.bench.q.clone().invert())
            const from = pose.p.clone().add(new Vector3(0, 0, -20 * (1 - span(flex, 0.2, 0.31)))).sub(b.bench.p)
            add(`${b.name}-lever-${kind}-${strip}`, mesh, { q: q.clone().multiply(pose.q), p: from.applyQuaternion(q).add(half.p) }, COLORS[kind], Math.min(span(flex, 0.17, 0.23), 1 - span(liftOff, 0.5, 0.62)), kind, b.name)
          }
        }
        else if (x.kind === 'plug') add(key, x.mesh, along(b.bench, [0, 0, up + 70 * (1 - span(box, 0, 0.2)) + 4 * span(liftOff, 0.3, 0.42)]), COLORS.plug, Math.min(gone, span(box, 0, 0.08)), 'plug', b.name)
        // It sits on the rim while the plaster is poured, and comes out before the walls.
        else if (x.kind === 'well-plug') add(key, x.mesh, along(b.bench, [0, 0, up + 80 * (1 - span(box, 0, 0.2)) + 75 * span(wellOut, 0.1, 0.85)]), COLORS['well-plug'], Math.min(1 - span(wellOut, 0.78, 1), span(box, 0, 0.08)), 'well-plug', b.name)
        // Half of the cup's handle goes onto its pegs before the walls close. It stays in the plaster when the board is taken away, and then comes out of it.
        else if (x.kind === 'cup-handle') add(key, x.mesh, along(b.bench, [0, 0, z + settle + 60 * (1 - span(box, 0, 0.18)) - (popped + rise * 0.35 * off - 4) * span(liftOff, 0.56, 0.72)]), COLORS['cup-handle'], Math.min(1 - span(liftOff, 0.72, 0.8), span(box, 0, 0.08)), 'cup-handle', b.name)
        // End plugs slide into the ends of the shell before the walls go on, and out again before it is squeezed.
        else if (x.kind === 'end-plug') add(key, x.mesh, along(b.bench, [0, x.end * (45 * (1 - span(box, 0.02, 0.18)) + 60 * span(flex, 0.02, 0.26)), up]), COLORS['end-plug'], Math.min(1 - span(flex, 0.2, 0.28), span(box, 0, 0.08)), 'end-plug', b.name)
        else if (x.kind === 'wall') add(key, x.mesh, wallAt(x.side, slide * (1 - span(box, 0.2, 0.5)) + (slide - behind.opened) * span(strip, 0, 0.85)), COLORS.wall, (0.35 + 0.4 * (span(unclip, 0.5, 1) - span(strip, 0, 0.5))) * seen, 'wall', b.name)
        // A label drops into its holder once the wall is on, and leaves with it.
        else if (x.kind === 'label') add(key, x.mesh, along(wallAt(x.side, (slide - behind.opened) * span(strip, 0, 0.85)), [0, 0, 45 * (1 - span(box, 0.5, 0.65))]), COLORS.label, Math.min(seen, span(box, 0.5, 0.55)), 'label', b.name)
        else {
          // The handle snaps into its jaw, then the clip slides down the rail. After the pour it comes up the same way.
          const down = (tall + 25) * (1 - span(box, 0.65, 1) + span(unclip, 0, 1))
          const apart = x.kind === 'handle' ? 45 * (1 - span(box, 0.42, 0.62)) : 0
          const { over, degrees, back, gone } = x.end < 0 ? front : behind
          let pose = along(b.bench, [0, 0, down + apart])
          if (over > 0 && !b.barKey) {
            const middle = b.clipMiddle(x.end).clone().sub(b.bench.p).applyQuaternion(b.bench.q.clone().invert())
            pose = between(pose, along(b.key(x.end, degrees), [0, x.end * back, 0]), middle, over, 25)
          }
          add(key, x.mesh, pose, COLORS[x.kind], Math.min(1 - (b.barKey ? span(over, 0, 0.4) : gone), span(box, 0.02, 0.1)), x.kind, b.name)
        }
      }
      // Pry bars do the clips' other job once those are put down.
      if (bar && b.barKey) for (const end of [-1, 1]) {
        const { over, degrees, back, gone } = end < 0 ? front : behind
        add(`${b.name}-pry-bar-${end}`, bar, along(b.barKey(end, degrees), [0, end * (back + 10 * (1 - over)), 0]), COLORS['pry-bar'], Math.min(span(over, 0.3, 0.7), 1 - gone), 'pry-bar', b.name)
      }
      // Wet plaster rises in the box. Later the raised collar is sanded down to the chamfer.
      const level = mix(b.block.min.z - 0.5, b.block.max.z + 0.05, Math.min(1, Math.max(0, (pour - 0.19) / 0.73)))
      const sanding = span(sand, 0.05, 0.85)
      const cuts: Cut[] = pour < 1 ? [{ normal: [0, 0, -1], constant: level }] : sand > 0 && sand < 1 ? [{ normal: [0, 0, -1], constant: mix(b.block.max.z, b.finished, sanding) + z }] : []
      add(`${b.name}-poured`, b.poured, along(b.bench, [0, 0, z]), mixColor(PROCESS_COLORS.wetPlaster, COLORS.plaster, span(sand, 0, 1)), pour > 0.19 && sand < 1 ? 1 : 0, 'plaster', b.name, { cuts })
      if (pour > 0 && pour < 1) {
        // Beside the pot, from the right.
        const [x, y] = [(b.block.min.x + b.block.max.x) / 2 + (b.block.max.x - b.block.min.x) * 0.43, (b.block.min.y + b.block.max.y) / 2]
        const spout: At = [x + 9, y, tall + 34]
        jug(`${b.name}-jug`, spout, 0, pour, 0.9)
        poured(`${b.name}-pour`, falling(spout, new Vector3(-1, 0, 0), 9, Math.max(level, b.block.min.z)), PROCESS_COLORS.wetPlaster, pour, 0.14, 0.92)
      }
      if (sand > 0 && sand < 1) {
        // The rasp rubs to and fro, working across, down to the chamfer.
        const [cx, cy] = [(b.block.min.x + b.block.max.x) / 2, (b.block.min.y + b.block.max.y) / 2]
        const wide = b.block.max.x - b.block.min.x
        const top = mix(b.block.max.z, b.finished, sanding) + z
        const on = Math.min(span(sand, 0, 0.1), 1 - span(sand, 0.86, 0.96))
        const across = Math.sin(sand * Math.PI * 5) * Math.max(0, wide * 0.5 - 26) * on
        const rub = Math.sin(sand * Math.PI * 2 * 11) * 16 * on
        extras.push({ key: `${b.name}-rasp`, kind: 'rasp', at: [cx + across, cy - 6 + rub, top + 0.3 + 40 * (1 - on)], turn: new Quaternion(), opacity: Math.min(span(sand, 0, 0.06), 1 - span(sand, 0.9, 0.97)) })
        // Crumbs fall off the edges.
        if (sand > 0.08 && sand < 0.9)
          for (let k = 0; k < 12; k++) {
            const u = (sand * 9 + k / 12) % 1
            const way = k % 2 ? 1 : -1
            extras.push({ key: `${b.name}-crumb-${k}`, kind: 'ball', at: [cx + way * (wide / 2 + 3 + 10 * u), cy + ((k * 37) % 80) - 40, Math.max(1.5, top - (top - 1) * u * u)], radius: 1.1 + (k % 3) * 0.45, color: COLORS.plaster, opacity: 1 - span(u, 0.85, 1) })
          }
      }
      if (blown && liftOff > 0.1 && liftOff < 0.8) {
        const [x, y] = [(b.block.min.x + b.block.max.x) / 2, (b.block.min.y + b.block.max.y) / 2]
        // The blow gun comes up into the socket, then the air spreads between the board and the plaster.
        const tip = up - 40 * (1 - span(liftOff, 0.16, 0.3)) - 45 * span(liftOff, 0.6, 0.78)
        const opacity = Math.min(span(liftOff, 0.1, 0.18), 1 - span(liftOff, 0.68, 0.78))
        extras.push({ key: `${b.name}-gun`, kind: 'gun', at: [x, y, tip], turn: new Quaternion(), opacity })
        const blow = (liftOff - 0.32) / 0.3
        if (blow > 0 && blow < 1)
          for (let k = 0; k < 14; k++) {
            const u = (blow * 2.5 + k / 14) % 1
            const q = k * 2.4
            const out = u * (b.block.max.x - b.block.min.x) * 0.62
            extras.push({ key: `${b.name}-air-${k}`, kind: 'ball', at: [x + out * Math.cos(q), y + out * Math.sin(q), b.block.min.z + up + 1 + (rise * 0.35) * off * 0.5], radius: 2 + 4 * u, color: PROCESS_COLORS.air, opacity: 0.75 * (1 - u) * Math.min(1, blow * 6, (1 - blow) * 6) })
          }
      }
    })

    // --- The closed mould: cut away while there is slip in it, tipped to drain, then opened.
    const cutIn = span(fill, 0, 0.2)
    const cutOut = span(trim, 0, 0.14)
    const wide = mouldHalf * 1.5
    const section: Cut[] = cutIn > 0 && cutOut < 1 ? [{ normal: [-FACING.x, -FACING.y, 0], constant: mix(wide, 0, cutIn) + wide * cutOut }] : []
    const tipping = tipAt(drain)
    const stand = STAND * (span(banded, 0, 0.14) - span(open, 0.24, 0.34))
    const raise = raiseAt(drain) + stand
    const tilt = new Quaternion().setFromAxisAngle(FACING, tipping)
    const mould = ({ q, p }: Pose): Pose => ({ q: tilt.clone().multiply(q), p: p.clone().sub(new Vector3(0, 0, pivot)).applyQuaternion(tilt).add(new Vector3(0, 0, pivot + raise)) })

    const out = mouldHalf + 55
    const taken = onePiece || twoPart ? 0 : footInset ? span(open, 0.3, 0.62) : span(open, 0.52, 0.85)
    // The pot, and the sides round it, come up off an outside foot. An inset one is left behind once the sides are off.
    const offFoot = onePiece || twoPart ? 0 : (base ? outOfBottom : 38) * (footInset ? span(open, 0.62, 0.8) : span(open, 0.26, 0.48))
    const outOf = onePiece ? (mouldTop + 12) * span(open, 0.14, 0.75) : twoPart ? outOfBottom * span(open, 0.66, 0.9) : 0
    /** The top half goes straight up off the pot. */
    const topOff = twoPart ? offTheTop * span(open, 0.34, 0.6) : 0
    const leave = 1 - (onePiece ? span(open, 0.8, 1) : twoPart ? span(open, 0.9, 1) : footInset ? span(open, 0.8, 0.95) : span(open, 0.84, 1))
    for (const b of boxes) {
      const isFoot = isUnder(b.name)
      const pull = explode(result, b.name, 1)
      let pose: Pose
      if (onePiece) pose = between(b.benchPlaster, home, b.middle, span(close, 0.1, 0.9), mouldHalf * 0.9)
      else if (b.name === 'base') {
        // As wide as the sides, so it goes over them: up, turning as it rises, across, and down between them.
        const [from, to] = [b.benchPlaster, home].map(({ q, p }) => b.middle.clone().applyQuaternion(q).add(p))
        const [high, over] = [mouldTop + CLEAR + to.z + [15, 85, 40 + mouldTop][sides - 2], span(close, 0.34, 0.6)]
        const q = b.benchPlaster.q.clone().slerp(home.q, span(close, 0.02, 0.26))
        const middle = new Vector3(mix(from.x, to.x, over), mix(from.y, to.y, over), close < 0.5 ? mix(from.z, high, span(close, 0, 0.26)) : mix(high, to.z, span(close, 0.56, 0.78)))
        pose = { q, p: middle.sub(b.middle.clone().applyQuaternion(q)) }
      }
      else if (isFoot) pose = between(b.benchPlaster, home, b.middle, span(close, 0, 0.4), mouldHalf)
      else if (b.name === 'bottom-half') pose = between(b.benchPlaster, home, b.middle, span(close, 0.08, 0.5), mouldHalf)
      // Out of the way first: up, across over the bottom half, and down onto its keys.
      else if (twoPart) {
        const [from, high, over] = [b.benchPlaster.p, home.p.z + 45, span(close, 0.5, 0.74)]
        const z = close < 0.76 ? mix(from.z, high, span(close, 0, 0.26)) : mix(high, home.p.z, span(close, 0.76, 1))
        pose = { q: home.q, p: new Vector3(mix(from.x, home.p.x, over), mix(from.y, home.p.y, over), z) }
      }
      else {
        // Of three or four sides, every other one goes over the top, or they would cross each other's way.
        const apart = along(home, [pull[0] * out, pull[1] * out, CLEAR])
        pose = between(b.benchPlaster, apart, b.middle, base ? span(close, 0.2, 0.5) : span(close, 0.12, 0.62), 40 + (sides > 2 && b.name.charCodeAt(5) % 2 === 0 ? mouldTop : 0))
        if (close > 0.62) pose = along(home, [pull[0] * out * (1 - (base ? span(close, 0.78, 0.93) : span(close, 0.66, 1))), pull[1] * out * (1 - (base ? span(close, 0.78, 0.93) : span(close, 0.66, 1))), CLEAR * (1 - (base ? span(close, 0.93, 1) : span(close, 0.62, 0.68)))])
      }
      if (close <= 0) pose = along(pose, [0, 0, -b.block.min.z])
      else if (close < 1) pose = along(pose, [0, 0, -b.block.min.z * (1 - span(close, 0, 0.12))])
      const moving = isFoot ? offFoot > 0 : onePiece ? outOf > 0 : twoPart ? b.name === 'top-half' && topOff > 0 : taken > 0
      const goes: [number, number, number] = b.name === 'top-half' ? [0, 0, topOff] : isFoot || onePiece || twoPart ? [0, 0, 0] : [pull[0] * out * taken, pull[1] * out * taken, footInset ? 0 : offFoot]
      const fade = b.name === 'top-half' ? 1 - span(open, 0.56, 0.66) : isFoot || onePiece || twoPart ? leave : footInset ? 1 - span(open, 0.56, 0.68) : leave
      // In a one-piece mould it is the pot that moves.
      const red = moving && !onePiece && caught(b.name)
      add(`${b.name}-plaster`, b.plaster, along(mould(pose), goes), red ? COLORS.locking : COLORS.plaster, sand >= 1 ? fade : 0, 'plaster', b.name, { cuts: section })
    }
    if (band)
      bands.forEach((f, i) => {
        const on = span(banded, i * 0.22, i * 0.22 + 0.5)
        const off = span(open, 0.1, 0.26)
        const loose = 1 + 0.3 * (1 - on) + 0.3 * off
        if (over) {
          // From the side, stretched wide, onto its place beside the opening, and off the same way.
          const away = 55 * (1 - span(on, 0.1, 0.9)) + 55 * off
          const pose = mould({ q: turned(X, 90), p: new Vector3(0, f * (over.out + away), overMiddle + lift) })
          add(`band-${i}`, band, pose, PROCESS_COLORS.band, Math.min(span(on, 0, 0.3), 1 - span(off, 0.7, 1)), 'band', null, { cuts: section, scale: [1 + (loose - 1) * 0.5, 1, 1] })
          return
        }
        const pose = mould({ q: new Quaternion(), p: new Vector3(0, 0, mix(sideLow, sideHigh, f) + (mouldTop + 30) * (1 - span(on, 0, 0.75)) + mouldTop * off) })
        add(`band-${i}`, band, pose, PROCESS_COLORS.band, Math.min(span(banded, i * 0.22, i * 0.22 + 0.12), 1 - span(off, 0.7, 1)), 'band', null, { cuts: section, scale: [loose, loose, 1] })
      })

    // --- Slip. While the mould is tipped, it stays level and runs out over the lowest point of the lip.
    const brim = pivot + raise + overLip(tipping)
    const [floor, full] = [cavity.min.z + lift + stand, cavity.max.z + lift - 1 + stand]
    const filled = Math.min(1, Math.max(0, (fill - 0.36) / 0.52))
    const level = drain > 0 ? Math.min(full + raise - stand, brim) : mix(floor - 0.5, full, filled)
    const below: Cut = { normal: [0, 0, -1], constant: level }
    const inside = mould(home)
    if (slip) add('slip', slip, inside, PROCESS_COLORS.slip, filled > 0 && drain < empty ? 1 : 0, 'slip', null, { cuts: [...section, below] })
    const casting = filled > 0
    const catches = outOf > 0 && (caught('one-piece') || caught('bottom-half'))
    const lifted = onePiece || twoPart
    const clay = mixColor(PROCESS_COLORS.slip, COLORS.shape, wait)
    // Set down where the mould stood, once there is nothing under it.
    const down = lifted ? -outOf * span(done, 0, 0.45) : 0
    const settle = -(lift + (lifted ? 0 : offFoot)) * span(done, 0, 0.45)
    add('pot', pot, along(inside, [0, 0, lifted ? outOf + down + settle : offFoot + settle]), catches ? COLORS.locking : clay, casting ? 1 : 0, 'shape', null, { cuts: filled < 1 ? [...section, below] : section })
    // The rib goes round once, and the clay curls off behind it.
    const round = span(trim, 0.24, 0.8)
    spare.forEach((slice, i) => {
      const angle = ((i + 0.5) / spare.length) * 2 * Math.PI
      const passes = ((i + 0.8) / spare.length) * 0.88
      const off = span(round, passes, passes + 0.115)
      const pose = along(inside, [Math.cos(angle) * 16 * off, Math.sin(angle) * 16 * off, 34 * off])
      add(`spare-${i}`, slice, pose, clay, casting ? 1 - span(off, 0.35, 1) : 0, 'spare', null, { cuts: filled < 1 ? [...section, below] : section })
    })
    if (trim > 0.1 && trim < 0.98) {
      const angle = round * 2 * Math.PI
      const size = Math.min(1, ledge / 34)
      const from = Math.min(span(trim, 0.1, 0.24), 1 - span(trim, 0.82, 0.94))
      const middle = ledge - 15.5 * size
      extras.push({ key: 'rib', kind: 'rib', at: [middle * Math.cos(angle), middle * Math.sin(angle), rimZ + stand + 0.4 + 45 * (1 - from)], turn: turned(Z, (angle * 180) / Math.PI).multiply(turned(X, 24)), scale: size, opacity: Math.min(span(trim, 0.1, 0.18), 1 - span(trim, 0.88, 0.96)) })
    }
    if (fill > 0.14 && fill < 1) {
      const u = (fill - 0.14) / 0.86
      const spout: At = [-sideways.x * 10, -sideways.y * 10, mouldTop + 34]
      jug('slip-jug', spout, (Math.atan2(-sideways.y, -sideways.x) * 180) / Math.PI, u)
      poured('slip-in', falling(spout, sideways, 10, Math.max(level, floor)), PROCESS_COLORS.slip, u, 0.2, 0.87)
    }
    if (drain > 0 && drain < 1) {
      const left = slip ? leftAt(tipping) : 1
      const gone = drain > empty ? 1 : drain < spills ? 0 : 1 - left
      const surface = 3 + 20 * Math.min(1, gone)
      const away = 60 * (1 - span(drain, 0, 0.09) + span(drain, 0.82, 0.92))
      const at = tub.middle + away
      extras.push({ key: 'tub', kind: 'tub', at: [sideways.x * at, sideways.y * at, 0], turn: new Quaternion(), opacity: Math.min(span(drain, 0, 0.07), 1 - span(drain, 0.82, 0.92)), radius: tub.radius, level: surface, liquid: PROCESS_COLORS.slip })
      if (slip && drain > spills && drain < empty + 0.06) {
        // It runs to the edge and falls, thins as the mould empties, and the last of it follows.
        const shown = partOf(run(drain, surface), ease((drain - empty) / 0.06) ** 2, Math.min(1, (drain - spills) / 0.05) ** 1.5)
        const thick = 1.4 + 3 * Math.sqrt(Math.min(1, left * 2.5)) * Math.min(1, (drain - spills) / 0.08)
        if (shown.length > 1) extras.push({ key: 'slip-out', kind: 'stream', path: shown, radius: [thick, thick * 0.8], color: PROCESS_COLORS.slip })
      }
    }

    let frame = blend(frames.bench, onePiece ? frames.mould : frames.open, span(close, 0, 0.7))
    // Follow the plaster up off its board, and a one-piece block as it turns over.
    const high = up + rise * 0.35 * Math.min(1, up / rise) + (onePiece ? mouldHalf * 0.9 * Math.sin(Math.PI * span(close, 0.1, 0.9)) : 0)
    frame = { center: [frame.center[0], frame.center[1], frame.center[2] + high * 0.6], width: frame.width, height: frame.height + high * 0.7 }
    if (unclip > 0 && strip < 1) frame = blend(frame, blend(prySeam, pryBehind, span(pry, 0.5, 0.68)), span(unclip, 0.5, 1) - span(strip, 0, 0.7))
    if (flex > 0 && liftOff < 1) frame = blend(frame, flexFrame, span(flex, 0.04, 0.3) - span(liftOff, 0.05, 0.35))
    if (fill > 0 || (!onePiece && banded > 0)) frame = blend(onePiece ? frames.mould : frames.open, frames.mould, onePiece ? 1 : span(banded, 0, 1))
    if (drain > 0) frame = blend(frames.mould, frames.tip, span(drain, 0, 0.2) - span(drain, 0.8, 1))
    if (trim > 0) frame = blend(frames.mould, frames.trim, span(trim, 0, 0.24) - span(trim, 0.85, 1))
    if (open > 0) frame = blend(frames.mould, onePiece || twoPart ? { ...frames.open, center: [0, 0, mouldTop * (twoPart ? 0.8 : 1)], height: mouldTop * 2.4 } : frames.open, span(open, 0, 0.4))
    if (done > 0) frame = blend(frame, frames.pot, span(done, 0, 0.7))
    return { actors, extras, frame }
  }
  return { steps, duration: total * 1000, at }
}
