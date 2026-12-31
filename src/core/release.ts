import { STRAIGHT } from './seam'
import { sideAngle } from './textures'
import type { MeshArrays } from './types'
import { checkRelease, type ReleaseCheck, type Wall } from './wall'

/**
 * Whether plaster lets go of any shape, face by face. Every part of a mould pulls one way, and a face that looks back
 * along that pull holds on to it. For a closed solid that is the whole story: nothing further away can catch without a
 * face like that. Drawn pots have their own check (`checkRelease`), from the grid they are made of.
 */

/** A face may look this far back along the pull and still let go: rounding, far less than the plastic's own layers. */
const HOLD = Math.sin((0.5 * Math.PI) / 180)
/** Nearly along the pull: with less taper than this it may stick. */
const NEARLY = Math.sin((STRAIGHT.taper * Math.PI) / 180)
/** Trapped places narrower than this, mm, are the facets of a coarse file, and pull past. A guess, still to be tested. */
export const LEAST_TRAP = 0.15
/** A flat face this wide, mm, along the pull of a side may stick to it. A guess too. */
const FLAT_SIDE = 10
/** How much of a one-piece mould's pot may be nearly straight, mm up it: the squared-off part of a rim is no trouble. */
const STRAIGHT_RIM = 8

/** How a mould comes apart: how many sides, and a level seam if there is one, in the shape's own units. */
export interface Split {
  sides: number
  /** A two-part mould's seam, or the top of a base. */
  seam?: number
  /** The sides are turned this much further round, degrees. */
  turn?: number
}

/** The faces of a pot, as flat arrays: this runs for hundreds of directions. */
export interface Faces {
  count: number
  /** Nine numbers a face, its three corners, and its unit normal and area. */
  corners: Float64Array
  normals: Float64Array
  areas: Float64Array
  /** Its corners' numbers in the mesh, so that neighbours can be told. */
  shared: Uint32Array
  /** In the hollow under the foot, which the foot part or a base forms. */
  under: Uint8Array
  height: number
  /** Mean distance round the pot. */
  girth: number
}

/** The pot's faces but its flat top, which only slip touches. `wall` is the grid for the same shape, which tells its side from the hollow under its foot. */
export function facesOf(wall: Wall): Faces {
  const mesh = wall.body?.mesh ?? gridMesh(wall)
  const { positions: p, indices } = mesh
  const height = wall.plain[wall.plain.length - 1][1]
  const most = indices.length / 3
  const f: Faces = { count: 0, corners: new Float64Array(most * 9), normals: new Float64Array(most * 3), areas: new Float64Array(most), shared: new Uint32Array(most * 3), under: new Uint8Array(most), height, girth: (2 * Math.PI * wall.plain.reduce((sum, [r]) => sum + r, 0)) / wall.plain.length }
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3]
    const [ux, uy, uz] = [p[b] - p[a], p[b + 1] - p[a + 1], p[b + 2] - p[a + 2]]
    const [vx, vy, vz] = [p[c] - p[a], p[c + 1] - p[a + 1], p[c + 2] - p[a + 2]]
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx]
    const length = Math.hypot(nx, ny, nz)
    if (length < 1e-9 || Math.min(p[a + 2], p[b + 2], p[c + 2]) > height - 0.05) continue
    const i = f.count++
    for (const [k, v] of [a, b, c].entries()) {
      f.shared[i * 3 + k] = v / 3
      for (let axis = 0; axis < 3; axis++) f.corners[i * 9 + k * 3 + axis] = p[v + axis]
    }
    f.normals.set([nx / length, ny / length, nz / length], i * 3)
    f.areas[i] = length / 2
    if (wall.body) {
      const [x, y, z] = [(p[a] + p[b] + p[c]) / 3, (p[a + 1] + p[b + 1] + p[c + 1]) / 3, (p[a + 2] + p[b + 2] + p[c + 2]) / 3]
      // The pot's own side is never this far inside its outline, and only what is under the foot faces in or down there.
      const row = rowAt(wall, z)
      const k = Math.round((Math.atan2(y, x) / (2 * Math.PI)) * wall.around + wall.around) % wall.around
      const at = (row * wall.around + k) * 3
      const side = Math.hypot(wall.points[at], wall.points[at + 1])
      if (Math.hypot(x, y) < side - 1 && (nx * x + ny * y < 0 || nz < 0) && z < height / 2) f.under[i] = 1
    }
  }
  return f
}
function rowAt(wall: Wall, z: number): number {
  let [lo, hi] = [0, wall.rows - 1]
  while (lo < hi) {
    const mid = (lo + hi) >> 1
    if (wall.plain[mid][1] < z) lo = mid + 1
    else hi = mid
  }
  return lo
}
function gridMesh({ points, around: n, rows }: Wall): MeshArrays {
  const indices: number[] = []
  for (let row = 0; row < rows - 1; row++)
    for (let i = 0; i < n; i++) {
      const [a, b, c, d] = [row * n + i, row * n + ((i + 1) % n), (row + 1) * n + ((i + 1) % n), (row + 1) * n + i]
      indices.push(a, b, c, a, c, d)
    }
  return { positions: Float32Array.from(points), indices: Uint32Array.from(indices) }
}

type Point = [number, number, number]
/** The part of a flat polygon where `side` is 0 or more. */
function clip(polygon: Point[], side: (p: Point) => number): Point[] {
  const out: Point[] = []
  polygon.forEach((p, i) => {
    const q = polygon[(i + 1) % polygon.length]
    const [a, b] = [side(p), side(q)]
    if (a >= 0) out.push(p)
    if ((a > 0 && b < 0) || (a < 0 && b > 0)) out.push([0, 1, 2].map((k) => p[k] + ((q[k] - p[k]) * a) / (a - b)) as Point)
  })
  return out
}
function areaOf(polygon: Point[]): number {
  let [x, y, z] = [0, 0, 0]
  for (let i = 2; i < polygon.length; i++) {
    const [u, v] = [polygon[i - 1], polygon[i]].map((p) => p.map((c, k) => c - polygon[0][k]))
    x += u[1] * v[2] - u[2] * v[1]
    y += u[2] * v[0] - u[0] * v[2]
    z += u[0] * v[1] - u[1] * v[0]
  }
  return Math.hypot(x, y, z) / 2
}

/** Goes over every face with the part of the mould that forms it: `along` is how squarely it faces the way that part goes. `whole` is null for a face that no seam crosses. */
function eachPart(f: Faces, { sides, seam, turn = 0 }: Split, visit: (face: number, part: number, along: number, area: number, piece: Point[] | null) => void) {
  const pulls = Array.from({ length: sides }, (_, i) => sideAngle(i, sides) + (turn * Math.PI) / 180).map((a) => [Math.cos(a), Math.sin(a)])
  const { corners: c, normals: n } = f
  const polygon = (i: number): Point[] => [0, 3, 6].map((k) => [c[i * 9 + k], c[i * 9 + k + 1], c[i * 9 + k + 2]])
  for (let i = 0; i < f.count; i++) {
    const nz = n[i * 3 + 2]
    /** The parts below and above the seam. With sides and no seam, the foot part only forms what is under the foot. */
    const below = sides > 0 ? sides : 0
    if (f.under[i]) {
      visit(i, below, -nz, f.areas[i], null)
      continue
    }
    let piece: Point[] | null = null
    if (seam !== undefined) {
      const [low, high] = [Math.min(c[i * 9 + 2], c[i * 9 + 5], c[i * 9 + 8]), Math.max(c[i * 9 + 2], c[i * 9 + 5], c[i * 9 + 8])]
      if (high <= seam + 1e-6) {
        visit(i, below, -nz, f.areas[i], null)
        continue
      }
      if (low < seam - 1e-6) {
        const under = clip(polygon(i), (p) => seam - p[2])
        visit(i, below, -nz, areaOf(under), under)
        piece = clip(polygon(i), (p) => p[2] - seam)
      }
    }
    if (sides === 0) {
      visit(i, seam === undefined ? 0 : 1, seam === undefined ? -nz : nz, piece ? areaOf(piece) : f.areas[i], piece)
      continue
    }
    // The side whose pull points nearest to each corner.
    let [least, most] = [sides, -1]
    for (let k = 0; k < 9; k += 3) {
      let [best, at] = [-Infinity, 0]
      for (let s = 0; s < sides; s++) {
        const d = pulls[s][0] * c[i * 9 + k] + pulls[s][1] * c[i * 9 + k + 1]
        if (d > best) [best, at] = [d, s]
      }
      least = Math.min(least, at)
      most = Math.max(most, at)
    }
    const along = (s: number) => n[i * 3] * pulls[s][0] + n[i * 3 + 1] * pulls[s][1]
    if (least === most) {
      visit(i, least, along(least), piece ? areaOf(piece) : f.areas[i], piece)
      continue
    }
    for (let s = 0; s < sides; s++) {
      let part = piece ?? polygon(i)
      for (let o = 0; o < sides && part.length > 2; o++) if (o !== s) part = clip(part, (p) => (pulls[s][0] - pulls[o][0]) * p[0] + (pulls[s][1] - pulls[o][1]) * p[1])
      if (part.length > 2) visit(i, s, along(s), areaOf(part), part)
    }
  }
}

/** How badly a split suits a shape, to compare directions quickly: mm² held, and a little for faces that only slide. */
export function costOf(f: Faces, split: Split): number {
  let [held, sliding] = [0, 0]
  eachPart(f, split, (i, part, along, area) => {
    if (along < -HOLD) held -= along * area
    else if (part < split.sides && along < NEARLY && Math.abs(f.normals[i * 3 + 2]) < 0.9) sliding += area
  })
  return held + 0.02 * sliding
}

/** A place where the mould holds on. */
export interface Trap {
  /** Which part of the mould: its sides first, then a base or foot. For a two-part mould the bottom is 0 and the top 1. */
  part: number
  /** mm² seen along the pull, and mm up the pot. */
  area: number
  from: number
  to: number
  triangles: Point[][]
}
export interface Judgement {
  traps: Trap[]
  /** mm of the pot's height, or for sides of its width, that lies nearly along the pull in the part with most of it. */
  straight: number
  mayStick: boolean
  /** Steepest ledge where a side board, or a one-piece one, prints it standing on the rim, degrees. */
  steepest: number
}

/** Everything that holds on or may stick. `straightRim` is how much a one-piece mould's pot may be straight, mm. */
export function judge(f: Faces, split: Split, straightRim = STRAIGHT_RIM): Judgement {
  interface Held { face: number; part: number; area: number; piece: Point[] | null }
  const held: Held[] = []
  const nearly = new Map<number, number>()
  const [steep, ledges] = [Math.sin((45.05 * Math.PI) / 180), { area: 0, most: 0, gentle: 0 }]
  eachPart(f, split, (face, part, along, area, piece) => {
    const nz = f.normals[face * 3 + 2]
    if (along < -HOLD) held.push({ face, part, area: -along * area, piece })
    const sideways = part < split.sides
    if (Math.abs(along) < NEARLY && !(sideways && Math.abs(nz) > 0.9)) nearly.set(part, (nearly.get(part) ?? 0) + area)
    if (!f.under[face] && (sideways || (split.sides === 0 && split.seam === undefined)) && nz > 0) {
      if (nz > steep) [ledges.area, ledges.most] = [ledges.area + area, Math.max(ledges.most, nz)]
      else ledges.gentle = Math.max(ledges.gentle, nz)
    }
  })
  // --- Faces that touch, held by the same part, are one place.
  const root = new Map<string, string>()
  const find = (key: string): string => {
    let at = key
    while (root.get(at) !== at) at = root.get(at)!
    root.set(key, at)
    return at
  }
  const keys = held.map(({ face, part }) => [0, 1, 2].map((k) => `${part} ${f.shared[face * 3 + k]}`))
  for (const [a, b, c] of keys) {
    for (const key of [a, b, c]) if (!root.has(key)) root.set(key, key)
    root.set(find(b), find(a))
    root.set(find(c), find(a))
  }
  const places = new Map<string, { trap: Trap; min: Point; max: Point }>()
  held.forEach(({ face, part, area, piece }, i) => {
    const key = find(keys[i][0])
    const shape = piece ?? [0, 3, 6].map((k): Point => [f.corners[face * 9 + k], f.corners[face * 9 + k + 1], f.corners[face * 9 + k + 2]])
    const place = places.get(key) ?? { trap: { part, area: 0, from: Infinity, to: -Infinity, triangles: [] }, min: [Infinity, Infinity, Infinity], max: [-Infinity, -Infinity, -Infinity] }
    place.trap.area += area
    for (const p of shape) p.forEach((v, k) => ([place.min[k], place.max[k]] = [Math.min(place.min[k], v), Math.max(place.max[k], v)]))
    ;[place.trap.from, place.trap.to] = [place.min[2], place.max[2]]
    const normal = [0, 1, 2].map((k) => f.normals[face * 3 + k] * 0.08)
    // Just proud of the pot, so it shows on top of it.
    for (let k = 2; k < shape.length; k++) place.trap.triangles.push([shape[0], shape[k - 1], shape[k]].map((p) => p.map((v, axis) => v + normal[axis]) as Point))
    places.set(key, place)
  })
  const traps = [...places.values()].filter(({ trap, min, max }) => trap.area / Math.max(Math.hypot(...max.map((v, k) => v - min[k])), 1) > LEAST_TRAP).map((x) => x.trap).sort((a, b) => b.area - a.area)
  // --- Straight places, as a height all round, or as the width of a flat beside each seam.
  const up = Math.max(0, ...[...nearly].filter(([part]) => part >= split.sides).map(([, area]) => area / f.girth))
  const across = split.sides > 0 ? Math.max(0, ...[...nearly].filter(([part]) => part < split.sides).map(([, area]) => area / 2 / (f.height - (split.seam ?? 0)))) : 0
  const most = split.sides === 0 && split.seam === undefined ? straightRim : STRAIGHT.most
  // The hollow under a foot is always shallow, so its side never matters.
  const upSticks = up > most && (split.sides === 0 || split.seam !== undefined)
  const degrees = (sine: number) => (Math.asin(Math.min(1, sine)) * 180) / Math.PI
  return { traps, straight: upSticks ? up : across, mayStick: upSticks || across > FLAT_SIDE, steepest: degrees(ledges.area > 5 ? ledges.most : ledges.gentle) }
}

/** What the plaster holds on to, for the views and the warnings. `seam` is in cast mm. */
export function releaseOf(wall: Wall, sides: number, seam?: number): ReleaseCheck {
  if (!wall.body) return checkRelease(wall, sides, seam)
  const { traps, steepest, straight, mayStick } = judge(facesOf(wall), { sides, seam })
  const corners = traps.flatMap((t) => t.triangles.flat())
  return {
    locking: corners.length > 0 ? { positions: Float32Array.from(corners.flat()), indices: Uint32Array.from(corners, (_, i) => i) } : null,
    lockedSides: [...new Set(traps.map((t) => t.part))].sort(),
    lockedTo: 0,
    leastDraft: traps.length > 0 ? -1 : mayStick ? 0 : STRAIGHT.taper,
    steepest,
    straight: mayStick ? straight : 0,
  }
}
