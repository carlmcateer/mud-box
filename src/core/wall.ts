import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { bodySolid, type ImportedBody } from './importedPot'
import { aboveSeam } from './seam'
import { minDraft, revolve, REVOLVE_SEGMENTS, steepest as steepestOf, type Profile } from './shape'
import { busyHeights, fromSeam, hasTexture, rowSpacing, sideAngle, sideAt, stepsAround, textureOffset, type TexturedPot } from './textures'
import type { MeshArrays, TextureSettings, TwistSettings } from './types'

/**
 * The pot's outer wall as a grid of points in cast mm, with its texture and twist on it. The solid, the release check
 * and the clearances all read it, so they can't disagree.
 */
export interface Wall {
  /** The outline without its texture, foot to rim. */
  plain: Profile
  /** False for a plain pot, which is made by revolving `plain` instead. */
  textured: boolean
  /** Points round each row (a multiple of 24, so some lie on every seam however many sides there are), and the rows, foot to rim. */
  around: number
  rows: number
  /** x, y, z of every point, row by row. */
  points: Float64Array
  /** The smallest radius in each row: what the wall never comes inside. */
  inner: Profile
  /** The largest radius anywhere, and at the rim. */
  outer: number
  rim: number
  /** The real solid, when it is a pot from a file. The grid is then only what was measured from it, without a handle. */
  body?: ImportedBody
  /** The pot looks the same turned from any side of the mould to the next, so all the sides are one piece. */
  sidesMatch: boolean
}

export interface WallTexture {
  texture: TextureSettings
  twist: TwistSettings
  /** The fired pot. */
  pot: TexturedPot
  /** Cast mm per fired mm. */
  scale: number
}

/** Least radius a texture may cut the wall down to, fired mm. */
const LEAST_RADIUS = 1
const MAX_AROUND = 960
/** Most points in the grid: a solid with more is slow to build and gains nothing in plastic. */
const MAX_POINTS = 130_000

export const ease = (easing: TwistSettings['easing'], u: number) =>
  easing === 'easeIn' ? u * u : easing === 'easeOut' ? 1 - (1 - u) ** 2 : easing === 'easeInOut' ? u * u * (3 - 2 * u) : u

/** `detail` below 1 makes a coarser grid, for a quick look while something is being dragged. */
export function makeWall(plain: Profile, t?: WallTexture, detail = 1): Wall {
  const textured = !!t && hasTexture(t.texture)
  let around = REVOLVE_SEGMENTS
  let outline = plain
  if (textured) {
    const { texture, twist, pot, scale } = t
    const steps = stepsAround(texture, pot)
    // A twisted pattern moves sideways as it rises, by at most twice its average rate, so it needs closer rows.
    const turnPerMm = (2 * Math.abs(twist.degrees)) / pot.height
    const spacing = Math.min(rowSpacing(texture), turnPerMm > 0 ? (4 * 360) / steps / turnPerMm : Infinity)
    const busy = busyHeights(texture, pot)
    const spacingAt = (z: number) => busy.reduce((least, b) => (z >= b.from && z < b.to ? Math.min(least, b.spacing) : least), spacing) * scale
    const lay = (stretch: number) => {
      const rows: Profile = [plain[0]]
      for (let i = 1; i < plain.length; i++) {
        const [[r0, z0], [r1, z1]] = [plain[i - 1], plain[i]]
        let z = z0
        while (z1 - z > 1e-9) {
          const step = spacingAt(z / scale) * stretch
          z = z + step * 1.3 >= z1 ? z1 : z + step
          rows.push([r0 + ((r1 - r0) * (z - z0)) / (z1 - z0), z])
        }
        if (z1 === z0) rows.push(plain[i])
      }
      return rows
    }
    around = Math.min(Math.max(steps * detail, REVOLVE_SEGMENTS), MAX_AROUND)
    outline = lay(1 / detail)
    const over = Math.sqrt((around * outline.length) / MAX_POINTS)
    if (over > 1) {
      around = Math.max(around / over, REVOLVE_SEGMENTS)
      outline = lay(over / detail)
    }
    around = 24 * Math.ceil(around / 24)
  }
  const rows = outline.length
  const points = new Float64Array(rows * around * 3)
  const inner: Profile = []
  let outer = 0
  let rim = 0
  let sidesMatch = true
  const turn = textured && t.pot.sides > 1 ? around / t.pot.sides : around
  // Exactly 0 on the parting plane, where rounding would leave slivers.
  const directions = Array.from({ length: around }, (_, i) => {
    const angle = (2 * Math.PI * i) / around
    return { angle, cos: i % (around / 2) === around / 4 ? 0 : Math.cos(angle), sin: i % (around / 2) === 0 ? 0 : Math.sin(angle) }
  })
  const radii = new Float64Array(around)
  outline.forEach(([r, z], row) => {
    let least = Infinity
    const height = textured ? Math.min(z / t.scale, t.pot.height) : 0
    const twist = textured ? ((t.twist.degrees * Math.PI) / 180) * ease(t.twist.easing, height / t.pot.height) : 0
    for (let i = 0; i < around; i++) {
      const { angle, cos, sin } = directions[i]
      let radius = r
      if (textured) {
        const fired = r / t.scale
        const offset = textureOffset(t.texture, { angle, twist, height, radius: fired }, t.pot)
        radius = Math.max(fired + offset, Math.min(LEAST_RADIUS, fired)) * t.scale
      }
      radii[i] = radius
      least = Math.min(least, radius)
      outer = Math.max(outer, radius)
      points.set([radius * cos, radius * sin, z], (row * around + i) * 3)
    }
    inner.push([least, z])
    if (row === outline.length - 1) rim = radii.reduce((a, b) => Math.max(a, b), 0)
    for (let i = 0; i < around && sidesMatch; i++) if (Math.abs(radii[i] - radii[(i + turn) % around]) > 0.002) sidesMatch = false
  })
  return { plain, textured, around, rows, points, inner, outer, rim, sidesMatch }
}

/** The solid with the wall as its side: `below` and `above` are round, and carry the outline on past the foot and the rim. */
export function wallSolid(api: ManifoldApi, wall: Wall, below: Profile = [], above: Profile = []): Manifold {
  if (wall.body) return bodySolid(api, { ...wall, body: wall.body }, below, above)
  if (!wall.textured) return revolve(api, [...below, ...wall.plain, ...above])
  const n = wall.around
  const plainRows = (profile: Profile) =>
    profile.flatMap(([r, z]) => Array.from({ length: n }, (_, i) => [r * wallCos(i, n), r * wallSin(i, n), z]).flat())
  const total = below.length + wall.rows + above.length
  const positions = new Float32Array((total * n + 2) * 3)
  positions.set(plainRows(below), 0)
  positions.set(wall.points, below.length * n * 3)
  positions.set(plainRows(above), (below.length + wall.rows) * n * 3)
  const [low, high] = [total * n, total * n + 1]
  positions.set([0, 0, positions[2]], low * 3)
  positions.set([0, 0, positions[(low - 1) * 3 + 2]], high * 3)
  const indices = new Uint32Array(((total - 1) * n * 2 + 2 * n) * 3)
  let at = 0
  const triangle = (a: number, b: number, c: number) => {
    indices[at++] = a
    indices[at++] = b
    indices[at++] = c
  }
  for (let i = 0; i < n; i++) {
    const next = (i + 1) % n
    triangle(low, next, i)
    for (let row = 0; row < total - 1; row++) {
      const [a, b, c, d] = [row * n + i, row * n + next, (row + 1) * n + next, (row + 1) * n + i]
      triangle(a, b, c)
      triangle(a, c, d)
    }
    triangle(high, (total - 1) * n + i, (total - 1) * n + next)
  }
  return new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }))
}
const wallCos = (i: number, n: number) => (i % (n / 2) === n / 4 ? 0 : Math.cos((2 * Math.PI * i) / n))
const wallSin = (i: number, n: number) => (i % (n / 2) === 0 ? 0 : Math.sin((2 * Math.PI * i) / n))

/** What the plaster holds on to, and how steep the wall is. */
export interface ReleaseCheck {
  /** The parts of the wall that lock into the plaster (cast mm, cup space), or null when it all lets go. */
  locking: MeshArrays | null
  /** Which sides of the mould have some of it (0 for a one-piece mould's single block; 0 and 1 for a bottom and a top half). A base comes after the sides. */
  lockedSides: number[]
  /** How far round from a seam the locking reaches, degrees. */
  lockedTo: number
  /** Least outward slope on the way up, and the steepest ledge when it prints standing on its rim, degrees from upright. */
  leastDraft: number
  steepest: number
  /** For a pot from a file: how much of it lies nearly along the pull and may stick, mm. 0 if too little to matter. */
  straight?: number
}

/** A wall may face this far against the pull and still let go: rounding, and far less than the plastic's own layers. */
const HOLD = Math.sin((0.5 * Math.PI) / 180)

/**
 * Checks every face of the wall against the way the plaster comes off. Each of a mould's `sides` pulls straight away
 * from the axis, so its share of the pot must nowhere face back that way. A one-piece mould (0 sides) lets the pot out
 * upwards, so nowhere may the wall face up. With a `seam` (cast mm up) that is its bottom half (0), and the top half (1)
 * lifts off, so above the seam nowhere may the wall face down. With both, there is a base below the seam, which lets the pot
 * out upwards, and the sides pull away above it.
 */
export function checkRelease(wall: Wall, sides: number, seam = Infinity): ReleaseCheck {
  const pulls = Array.from({ length: sides }, (_, i) => [Math.cos(sideAngle(i, sides)), Math.sin(sideAngle(i, sides))])
  const { points: p, around: n, rows } = wall
  const locked: number[] = []
  const lockedSides = new Set<number>()
  let [leastDraft, steepest, lockedTo] = [90, 0, 0]
  const face = (a: number, b: number, c: number) => {
    const [ax, ay, az] = [p[a * 3], p[a * 3 + 1], p[a * 3 + 2]]
    const [ux, uy, uz] = [p[b * 3] - ax, p[b * 3 + 1] - ay, p[b * 3 + 2] - az]
    const [vx, vy, vz] = [p[c * 3] - ax, p[c * 3 + 1] - ay, p[c * 3 + 2] - az]
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-9) return
    const above = (az + p[b * 3 + 2] + p[c * 3 + 2]) / 3 > seam
    const base = sides > 0 && seam !== Infinity && !above
    const way = sides === 0 && above ? -1 : 1
    const up = way * Math.asin(nz / length) * (180 / Math.PI)
    leastDraft = Math.min(leastDraft, -up)
    if (!base) steepest = Math.max(steepest, up)
    if (sides === 0 || base) {
      if ((way * nz) / length <= HOLD) return
      locked.push(a, b, c)
      lockedSides.add(base ? sides : above ? 1 : 0)
      return
    }
    const angle = Math.atan2(ay + (uy + vy) / 3, ax + (ux + vx) / 3)
    const side = sideAt(angle, sides)
    const [px, py] = pulls[side]
    if (-(nx * px + ny * py) / length <= HOLD) return
    locked.push(a, b, c)
    lockedSides.add(side)
    lockedTo = Math.max(lockedTo, fromSeam(angle, sides))
  }
  for (let row = 0; row < rows - 1; row++)
    for (let i = 0; i < n; i++) {
      const next = (i + 1) % n
      const [a, b, c, d] = [row * n + i, row * n + next, (row + 1) * n + next, (row + 1) * n + i]
      face(a, b, c)
      face(a, c, d)
    }
  // A plain pot's outline gives these exactly; its facets are very slightly flatter.
  if (!wall.textured && seam === Infinity) [leastDraft, steepest] = [minDraft(wall.plain), steepestOf(wall.plain)]
  else if (!wall.textured && sides > 0) steepest = steepestOf(aboveSeam(wall.plain, seam))
  if (locked.length === 0) return { locking: null, lockedSides: [], lockedTo: 0, leastDraft, steepest }
  const positions = new Float32Array(locked.length * 3)
  // Just proud of the pot, so it shows on top of it.
  locked.forEach((v, i) => {
    const [x, y, z] = [p[v * 3], p[v * 3 + 1], p[v * 3 + 2]]
    const k = 1 + 0.08 / Math.max(Math.hypot(x, y), 1)
    positions.set([x * k, y * k, z], i * 3)
  })
  return { locking: { positions, indices: Uint32Array.from(locked, (_, i) => i) }, lockedSides: [...lockedSides].sort(), lockedTo, leastDraft, steepest }
}
