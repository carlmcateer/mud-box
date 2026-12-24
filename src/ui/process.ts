import { Matrix4, Quaternion, Vector3 } from 'three'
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
  what: PieceKind | 'plaster' | 'shape' | 'slip' | 'band'
  part: PartName | null
}
/** A round thing drawn for effect: a stream, the blow gun's nozzle, or a puff of air. Its axis is upright and `at` its middle. */
export interface Extra {
  key: string
  kind: 'rod' | 'ball'
  at: [number, number, number]
  /** Radii at the bottom and the top. */
  radius: [number, number]
  length: number
  color: string
  opacity: number
}
/** What the camera should show, mm: `width` across and `height` up. */
export interface Frame {
  center: [number, number, number]
  width: number
  height: number
}
export interface Step {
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

export const PROCESS_COLORS = { slip: '#8a6a52', band: '#2f6fb0', wetPlaster: '#d9d2c5', nozzle: '#4b5563', air: '#9fd3f5' }
/** The way the cutaway faces: towards where the camera starts. */
const FACING = new Vector3(0.68, -0.733, 0).normalize()

const ease = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))
/** How far through [from, to] `u` is, eased. */
const span = (u: number, from: number, to: number) => ease((u - from) / (to - from))
const mix = (a: number, b: number, u: number) => a + (b - a) * u
const mixColor = (a: string, b: string, u: number) =>
  `#${[1, 3, 5].map((i) => Math.round(mix(parseInt(a.slice(i, i + 2), 16), parseInt(b.slice(i, i + 2), 16), u)).toString(16).padStart(2, '0')).join('')}`

const X = new Vector3(1, 0, 0)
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

/** The convex outline of some points, anticlockwise. */
function hull(points: [number, number][]): [number, number][] {
  const sorted = [...points].sort((a, b) => a[0] - b[0] || a[1] - b[1])
  const half = (list: [number, number][]) => {
    const out: [number, number][] = []
    for (const p of list) {
      while (out.length > 1) {
        const [a, b] = out.slice(-2)
        if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 1e-3) break
        out.pop()
      }
      out.push(p)
    }
    return out.slice(0, -1)
  }
  return [...half(sorted), ...half([...sorted].reverse())]
}

/** A rubber band, stretched round the outside of these parts at z = 0. */
export function bandRound(parts: MeshArrays[], thickness = 2.2): MeshArrays {
  const points: [number, number][] = []
  for (const { positions: p } of parts) for (let i = 0; i < p.length; i += 3) points.push([p[i], p[i + 1]])
  const loop = hull(points)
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

/** One part's box on the bench: what it is made of, where it stands and where its plaster ends up in the mould. */
interface Box {
  name: PartName
  poured: MeshArrays
  plaster: MeshArrays
  pieces: { kind: PieceKind; mesh: MeshArrays; side: number }[]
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
}

/**
 * The whole job, start to finish: the box clipped together, the plaster poured and taken out, the mould closed and
 * banded, then slip poured, left, drained and the pot taken out. It uses the mould's own parts; `piece` and `slip` are the
 * cast pot and the liquid inside it (null until they are ready).
 */
export function processLayout(result: MouldResult, piece: MeshArrays | null, slip: MeshArrays | null, footInset: boolean): Process {
  const onePiece = result.parts[0].name === 'one-piece'
  const pot = piece ?? result.shape
  const cavity = boundsOf(result.cavity)
  const plasterBounds = result.parts.map((p) => boundsOf(p.plaster))
  /** The closed mould stands on the bench. */
  const lift = -Math.min(...plasterBounds.map((b) => b.min.z))
  const [mouldTop, mouldHalf] = [Math.max(...plasterBounds.map((b) => b.max.z)) + lift, Math.max(...plasterBounds.map((b) => Math.max(b.max.x, b.max.y, -b.min.x, -b.min.y)))]
  const home: Pose = { q: new Quaternion(), p: new Vector3(0, 0, lift) }

  // --- The boxes on the bench, the way up they are poured.
  const sides = result.parts.filter((p) => p.name.startsWith('side-')).length
  const flat = result.parts.map((part, i) => {
    const q = onePiece ? new Quaternion() : part.name === 'foot' ? turned(X, 180) : turned(X, 90).multiply(turned(Z, (-360 * i) / sides))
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
  const cell = [Math.max(...flat.map((f) => f.outer.max.x - f.outer.min.x)) + 2 * slide + 12, Math.max(...flat.map((f) => f.outer.max.y - f.outer.min.y)) + 40]
  const columns = flat.length <= 3 ? flat.length : Math.ceil(flat.length / 2)
  const rows = Math.ceil(flat.length / columns)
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
    return {
      name: f.part.name,
      poured: f.part.poured,
      plaster: f.part.plaster,
      pieces: f.pieces.map((m, k) => ({ kind: m.kind, mesh: m.mesh, side: Math.sign((f.all[k].min.x + f.all[k].max.x) / 2 - centre.x) })),
      bench: { q: f.q, p },
      benchPlaster: { q: f.qPlaster, p: pPlaster },
      closed: home,
      middle: mesh.min.clone().add(mesh.max).multiplyScalar(0.5),
      block: { min: f.block.min.clone().add(p), max: f.block.max.clone().add(p) },
      finished: f.plaster.max.z + pPlaster.z,
      hasPlug: f.pieces.some((m) => m.kind === 'plug'),
    }
  })
  const air = boxes.some((b) => b.hasPlug)
  const wallTop = Math.max(...boxes.map((b) => b.block.max.z))
  const bands = onePiece ? [] : [0.18, 0.5, 0.82]
  const band = onePiece ? null : bandRound(result.parts.filter((p) => p.name !== 'foot').map((p) => p.plaster))
  const sideZ = plasterBounds.filter((_, i) => result.parts[i].name !== 'foot')
  const [sideLow, sideHigh] = [Math.min(...sideZ.map((b) => b.min.z)) + lift, Math.max(...sideZ.map((b) => b.max.z)) + lift]
  const caught = (name: PartName) => result.lockedParts.includes(name)

  // --- The steps.
  const plan: [string, string, number][] = [
    ['box', 'Clip the plastic parts together', 6],
    ['pour', 'Pour the plaster', 5],
    ['set', 'Let it set', 1.5],
    ['strip', 'Pull the clips up and the walls off', 4],
    ['lift', !air ? 'Lift the plaster off its board' : onePiece ? 'Blow the plaster off its board' : 'Lift the plaster off, with air under the foot', air ? 5.5 : 4],
    ['sand', 'Sand the back flat, then let it dry', 2.5],
    ['close', onePiece ? 'Turn the mould over' : 'Close the mould', onePiece ? 3 : 5],
    ...(onePiece ? [] : [['band', 'Hold it with rubber bands', 3] as [string, string, number]]),
    ['slip', 'Pour in the slip', 5],
    ['wait', 'Wait while the wall builds up', 3],
    ['drain', 'Pour out the rest', 6.5],
    ['open', onePiece ? 'Lift the pot out' : 'Take off the bands and open the mould', 6],
    ['done', 'The cast pot, ready to dry and fire', 3],
  ]
  const total = plan.reduce((sum, [, , s]) => sum + s, 0)
  const times = new Map<string, Step>()
  let clock = 0
  for (const [id, label, seconds] of plan) {
    times.set(id, { label, from: clock / total, to: (clock + seconds) / total })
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
    for (let i = 0; i < p.length; i += 3) if (p[i + 2] > cavity.max.z - 0.01) r = Math.max(r, Math.hypot(p[i], p[i + 1]))
    return r
  })()
  const pivot = mouldTop / 2
  const lip = cavity.max.z + lift - pivot
  const sideways = new Vector3().crossVectors(FACING, Z)
  const reach = Math.hypot(mouldHalf * 1.42, pivot)

  const frames = {
    bench: { center: [0, 0, wallTop * 0.4], width: columns * cell[0] * 1.12, height: wallTop + rows * cell[1] * 0.75 + columns * 45 } as Frame,
    mould: { center: [0, 0, mouldTop * 0.5], width: mouldHalf * 3.4, height: mouldTop + mouldHalf * 1.5 } as Frame,
    tip: { center: [0, 0, reach + 10], width: reach * 2.7, height: reach * 2.9 } as Frame,
    open: { center: [0, 0, mouldTop * 0.55], width: mouldHalf * 4.6, height: mouldTop * 1.5 + mouldHalf * 1.6 } as Frame,
    pot: { center: [0, 0, cavity.max.z * 0.42], width: cavity.max.x * 3.4, height: cavity.max.z * 1.7 } as Frame,
  }
  const blend = (a: Frame, b: Frame, u: number): Frame => ({ center: [0, 1, 2].map((i) => mix(a.center[i], b.center[i], u)) as Frame['center'], width: mix(a.width, b.width, u), height: mix(a.height, b.height, u) })

  const at = (t: number) => {
    const [box, pour, strip, liftOff, sand, close, banded, fill, wait, drain, open, done] = ['box', 'pour', 'strip', 'lift', 'sand', 'close', 'band', 'slip', 'wait', 'drain', 'open', 'done'].map((id) => through(id, t))
    const actors: Actor[] = []
    const extras: Extra[] = []
    const add = (key: string, mesh: MeshArrays, pose: Pose, color: string, opacity: number, what: Actor['what'], part: PartName | null, more: Partial<Actor> = {}) =>
      actors.push({ key, mesh, color, opacity, turn: pose.q, position: pose.p, scale: [1, 1, 1], cuts: [], what, part, ...more })

    // --- The boxes: assembled, filled, stripped.
    const rise = 85
    // Up off the bench with its board, which then drops away, and the plaster is set down.
    const up = rise * (span(liftOff, 0, 0.22) - span(liftOff, 0.8, 1))
    boxes.forEach((b) => {
      const blown = b.hasPlug
      const off = span(liftOff, blown ? 0.42 : 0.25, blown ? 0.68 : 0.55)
      const tall = b.block.max.z
      const settle = b.block.min.z * span(liftOff, 0.8, 1)
      const gone = 1 - span(liftOff, 0.62, 0.78)
      const seen = 1 - span(strip, 0.75, 1)
      for (const [i, x] of b.pieces.entries()) {
        const key = `${b.name}-${x.kind}-${i}`
        if (x.kind === 'board') add(key, x.mesh, along(b.bench, [0, 0, up]), COLORS.board, gone, 'board', b.name)
        else if (x.kind === 'plug') add(key, x.mesh, along(b.bench, [0, 0, up + 70 * (1 - span(box, 0, 0.2)) + 4 * span(liftOff, 0.3, 0.42)]), COLORS.plug, Math.min(gone, span(box, 0, 0.08)), 'plug', b.name)
        else if (x.kind === 'wall') add(key, x.mesh, along(b.bench, [x.side * slide * (1 - span(box, 0.2, 0.5) + span(strip, 0.45, 0.85)), 0, 0]), COLORS.wall, 0.35 * Math.min(seen, 1), 'wall', b.name)
        else {
          // The handle snaps into its jaw, then the clip slides down the rail. After the pour it comes up the same way.
          const down = (tall + 25) * (1 - span(box, 0.65, 1) + span(strip, 0, 0.42))
          const apart = x.kind === 'handle' ? 45 * (1 - span(box, 0.42, 0.62)) : 0
          add(key, x.mesh, along(b.bench, [0, 0, down + apart]), COLORS[x.kind], Math.min(1 - span(strip, 0.42, 0.6), span(box, 0.02, 0.1)), x.kind, b.name)
        }
      }
      // Wet plaster rises in the box. Later the raised collar is sanded down to the chamfer.
      const level = mix(b.block.min.z - 0.5, b.block.max.z + 0.05, Math.min(1, Math.max(0, (pour - 0.12) / 0.8)))
      const z = up + (rise * 0.35) * off * (1 - span(liftOff, 0.8, 1)) - settle
      const sanding = span(sand, 0.05, 0.85)
      const cuts: Cut[] = pour < 1 ? [{ normal: [0, 0, -1], constant: level }] : sand > 0 && sand < 1 ? [{ normal: [0, 0, -1], constant: mix(b.block.max.z, b.finished, sanding) + z }] : []
      add(`${b.name}-poured`, b.poured, along(b.bench, [0, 0, z]), mixColor(PROCESS_COLORS.wetPlaster, COLORS.plaster, span(sand, 0, 1)), pour > 0.12 && sand < 1 ? 1 : 0, 'plaster', b.name, { cuts })
      if (pour > 0 && pour < 0.95) {
        // Into a corner, clear of the pot.
        const from = tall + 70
        const low = Math.max(level, b.block.min.z)
        const to = mix(from, low, Math.min(1, pour / 0.12))
        const [x, y] = [(b.block.min.x + b.block.max.x) / 2 + (b.block.max.x - b.block.min.x) * 0.43, (b.block.min.y + b.block.max.y) / 2]
        extras.push({ key: `${b.name}-pour`, kind: 'rod', at: [x, y, (from + to) / 2], radius: [3, 4], length: from - to, color: PROCESS_COLORS.wetPlaster, opacity: 1 })
      }
      if (blown && liftOff > 0.1 && liftOff < 0.8) {
        const [x, y] = [(b.block.min.x + b.block.max.x) / 2, (b.block.min.y + b.block.max.y) / 2]
        // The blow gun comes up into the socket, then the air spreads between the board and the plaster.
        const tip = up - 40 * (1 - span(liftOff, 0.16, 0.3)) - 45 * span(liftOff, 0.6, 0.78)
        const opacity = Math.min(span(liftOff, 0.1, 0.18), 1 - span(liftOff, 0.68, 0.78))
        extras.push({ key: `${b.name}-tip`, kind: 'rod', at: [x, y, tip - 9], radius: [11, 5], length: 26, color: PROCESS_COLORS.nozzle, opacity })
        extras.push({ key: `${b.name}-gun`, kind: 'rod', at: [x, y, tip - 42], radius: [7, 7], length: 40, color: '#9ca3af', opacity })
        const blow = (liftOff - 0.32) / 0.3
        if (blow > 0 && blow < 1)
          for (let k = 0; k < 14; k++) {
            const u = (blow * 2.5 + k / 14) % 1
            const q = k * 2.4
            const out = u * (b.block.max.x - b.block.min.x) * 0.62
            extras.push({ key: `${b.name}-air-${k}`, kind: 'ball', at: [x + out * Math.cos(q), y + out * Math.sin(q), b.block.min.z + up + 1 + (rise * 0.35) * off * 0.5], radius: [2 + 4 * u, 2 + 4 * u], length: 0, color: PROCESS_COLORS.air, opacity: 0.75 * (1 - u) * Math.min(1, blow * 6, (1 - blow) * 6) })
          }
      }
    })

    // --- The closed mould: cut away while there is slip in it, tipped to drain, then opened.
    const cutIn = span(fill, 0, 0.2)
    const cutOut = span(open, 0, 0.12)
    const wide = mouldHalf * 1.5
    const section: Cut[] = cutIn > 0 && cutOut < 1 ? [{ normal: [-FACING.x, -FACING.y, 0], constant: mix(wide, 0, cutIn) + wide * cutOut }] : []
    const tipping = Math.PI * (span(drain, 0.04, 0.5) - span(drain, 0.72, 1))
    const tilt = new Quaternion().setFromAxisAngle(FACING, tipping)
    // High enough that no corner touches the bench.
    const raise = Math.max(0, pivot * Math.abs(Math.cos(tipping)) + mouldHalf * Math.SQRT2 * Math.sin(tipping) - pivot) + 22 * (1 - Math.cos(tipping))
    const mould = ({ q, p }: Pose): Pose => ({ q: tilt.clone().multiply(q), p: p.clone().sub(new Vector3(0, 0, pivot)).applyQuaternion(tilt).add(new Vector3(0, 0, pivot + raise)) })

    const out = mouldHalf + 55
    const taken = onePiece ? 0 : footInset ? span(open, 0.3, 0.62) : span(open, 0.52, 0.85)
    // The pot, and the sides round it, come up off an outside foot. An inset one is left behind once the sides are off.
    const offFoot = onePiece ? 0 : 38 * (footInset ? span(open, 0.62, 0.8) : span(open, 0.26, 0.48))
    const outOf = onePiece ? (mouldTop + 12) * span(open, 0.14, 0.75) : 0
    const leave = 1 - (onePiece ? span(open, 0.8, 1) : footInset ? span(open, 0.8, 0.95) : span(open, 0.84, 1))
    for (const b of boxes) {
      const isFoot = b.name === 'foot'
      const pull = explode(result, b.name, 1)
      let pose: Pose
      if (onePiece) pose = between(b.benchPlaster, home, b.middle, span(close, 0.1, 0.9), mouldHalf * 0.9)
      else if (isFoot) pose = between(b.benchPlaster, home, b.middle, span(close, 0, 0.4), mouldHalf)
      else {
        const apart = along(home, [pull[0] * out, pull[1] * out, 6])
        pose = between(b.benchPlaster, apart, b.middle, span(close, 0.12, 0.62), 40)
        if (close > 0.62) pose = along(home, [pull[0] * out * (1 - span(close, 0.66, 1)), pull[1] * out * (1 - span(close, 0.66, 1)), 6 * (1 - span(close, 0.62, 0.68))])
      }
      if (close <= 0) pose = along(pose, [0, 0, -b.block.min.z])
      else if (close < 1) pose = along(pose, [0, 0, -b.block.min.z * (1 - span(close, 0, 0.12))])
      const moving = isFoot ? offFoot > 0 : onePiece ? outOf > 0 : taken > 0
      const goes: [number, number, number] = isFoot || onePiece ? [0, 0, 0] : [pull[0] * out * taken, pull[1] * out * taken, footInset ? 0 : offFoot]
      const fade = isFoot || onePiece ? leave : footInset ? 1 - span(open, 0.56, 0.68) : leave
      // In a one-piece mould it is the pot that moves.
      const red = moving && !onePiece && caught(b.name)
      add(`${b.name}-plaster`, b.plaster, along(mould(pose), goes), red ? COLORS.locking : COLORS.plaster, sand >= 1 ? fade : 0, 'plaster', b.name, { cuts: section })
    }
    if (band)
      bands.forEach((f, i) => {
        const on = span(banded, i * 0.22, i * 0.22 + 0.5)
        const off = span(open, 0.1, 0.26)
        const loose = 1 + 0.3 * (1 - on) + 0.3 * off
        const pose = mould({ q: new Quaternion(), p: new Vector3(0, 0, mix(sideLow, sideHigh, f) + (mouldTop + 30) * (1 - span(on, 0, 0.75)) + mouldTop * off) })
        add(`band-${i}`, band, pose, PROCESS_COLORS.band, Math.min(span(banded, i * 0.22, i * 0.22 + 0.12), 1 - span(off, 0.7, 1)), 'band', null, { cuts: section, scale: [loose, loose, 1] })
      })

    // --- Slip. While the mould is tipped, it stays level and runs out over the lowest point of the lip.
    const brim = pivot + raise + lip * Math.cos(tipping) - lipRadius * Math.sin(tipping)
    const [floor, full] = [cavity.min.z + lift, cavity.max.z + lift - 1]
    const poured = Math.min(1, Math.max(0, (fill - 0.3) / 0.66))
    const level = drain > 0 ? Math.min(full + raise, brim) : mix(floor - 0.5, full, poured)
    const below: Cut = { normal: [0, 0, -1], constant: level }
    const inside = mould(home)
    const drained = tipping >= Math.PI - 0.02 || drain > 0.6
    if (slip) add('slip', slip, inside, PROCESS_COLORS.slip, poured > 0 && !drained ? 1 : 0, 'slip', null, { cuts: [...section, below] })
    const casting = poured > 0
    const catches = onePiece && outOf > 0 && caught('one-piece')
    const clay = mixColor(PROCESS_COLORS.slip, COLORS.shape, wait)
    // Set down where the mould stood, once there is nothing under it.
    const down = onePiece ? -outOf * span(done, 0, 0.45) : 0
    const settle = -(lift + (onePiece ? 0 : offFoot)) * span(done, 0, 0.45)
    add('pot', pot, along(inside, [0, 0, onePiece ? outOf + down + settle : offFoot + settle]), catches ? COLORS.locking : clay, casting ? 1 : 0, 'shape', null, { cuts: poured < 1 ? [...section, below] : section })
    if (fill > 0.2 && fill < 0.97) {
      const from = mouldTop + 75
      const to = mix(from, Math.max(level, floor), Math.min(1, (fill - 0.2) / 0.1))
      extras.push({ key: 'slip-in', kind: 'rod', at: [0, 0, (from + to) / 2], radius: [3, 4], length: from - to, color: PROCESS_COLORS.slip, opacity: 1 })
    }
    if (slip && drain > 0 && drain < 0.6 && brim < full + raise) {
      const edge = sideways.clone().multiplyScalar(lipRadius).add(new Vector3(0, 0, lip)).applyAxisAngle(FACING, tipping)
      const other = sideways.clone().multiplyScalar(-lipRadius).add(new Vector3(0, 0, lip)).applyAxisAngle(FACING, tipping)
      const low = edge.z < other.z ? edge : other
      const thick = 5 * Math.min(1, 8 * (tipping / Math.PI)) * (1 - span(drain, 0.45, 0.6))
      if (thick > 0.2) extras.push({ key: 'slip-out', kind: 'rod', at: [low.x, low.y, (pivot + raise + low.z) / 2], radius: [thick * 0.7, thick], length: pivot + raise + low.z, color: PROCESS_COLORS.slip, opacity: 1 })
    }

    let frame = blend(frames.bench, onePiece ? frames.mould : frames.open, span(close, 0, 0.7))
    // Follow the plaster up off its board, and a one-piece block as it turns over.
    const high = up + rise * 0.35 * Math.min(1, up / rise) + (onePiece ? mouldHalf * 0.9 * Math.sin(Math.PI * span(close, 0.1, 0.9)) : 0)
    frame = { center: [frame.center[0], frame.center[1], frame.center[2] + high * 0.6], width: frame.width, height: frame.height + high * 0.7 }
    if (fill > 0 || (!onePiece && banded > 0)) frame = blend(onePiece ? frames.mould : frames.open, frames.mould, onePiece ? 1 : span(banded, 0, 1))
    if (drain > 0) frame = blend(frames.mould, frames.tip, span(drain, 0, 0.3) - span(drain, 0.75, 1))
    if (open > 0) frame = blend(frames.mould, onePiece ? { ...frames.open, center: [0, 0, mouldTop], height: mouldTop * 2.4 } : frames.open, span(open, 0, 0.4))
    if (done > 0) frame = blend(frame, frames.pot, span(done, 0, 0.7))
    return { actors, extras, frame }
  }
  return { steps, duration: total * 1000, at }
}
