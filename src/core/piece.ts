import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castsHandle, handleSolid, sweepHandle } from './cupHandle'
import { castPot, castScale } from './pot'
import { REVOLVE_SEGMENTS } from './shape'
import type { MeshArrays, Project } from './types'
import { wallSolid, type Wall } from './wall'

/** Wall thickness of the pot in the preview, fired mm. It only changes the picture: real slip decides it by time. */
export const PIECE_WALL = { default: 5, min: 1, max: 15 }
/** Radius of the rim's edges in the preview, fired mm, as if they had been sponged round. It only changes the picture too. */
export const PIECE_RIM = { default: 2, min: 0, max: 6 }
const RIM_STEPS = 10

/** A surface as radii: `radii[row][k]` at height `z[row]` and angle k/around of a turn. */
interface Radii {
  z: number[]
  radii: Float64Array[]
  around: number
}

/** The pot's outer wall at `around` angles, with rows never more than `spacing` apart along the surface. */
function sampleWall(wall: Wall, around: number, spacing: number): Radii {
  const { textured, around: n, points: p, plain } = wall
  const rows = textured ? wall.rows : plain.length
  const read = (row: number): Float64Array =>
    Float64Array.from({ length: around }, (_, k) => {
      if (!textured) return plain[row][0]
      const at = (k / around) * n
      const [a, u] = [Math.floor(at), at % 1]
      const radius = (i: number) => Math.hypot(p[(row * n + (i % n)) * 3], p[(row * n + (i % n)) * 3 + 1])
      return radius(a) * (1 - u) + radius(a + 1) * u
    })
  const height = (row: number) => (textured ? p[row * n * 3 + 2] : plain[row][1])
  const out: Radii = { z: [height(0)], radii: [read(0)], around }
  for (let row = 1; row < rows; row++) {
    const [z0, z1] = [height(row - 1), height(row)]
    const [r0, r1] = [out.radii[out.radii.length - 1], read(row)]
    const furthest = r1.reduce((most, r, k) => Math.max(most, Math.abs(r - r0[k])), 0)
    const steps = Math.max(1, Math.ceil(Math.hypot(z1 - z0, furthest) / spacing))
    for (let i = 1; i <= steps; i++) {
      out.z.push(z0 + ((z1 - z0) * i) / steps)
      out.radii.push(r0.map((r, k) => r + ((r1[k] - r) * i) / steps))
    }
  }
  return out
}

/** The radii at height `z`, straight up and down past the ends. */
function radiiAt({ z: heights, radii }: Radii, z: number): Float64Array {
  if (z <= heights[0]) return radii[0]
  const row = heights.findIndex((h) => h >= z)
  if (row < 0) return radii[radii.length - 1]
  const u = (z - heights[row - 1]) / (heights[row] - heights[row - 1] || 1)
  return radii[row].map((r, k) => radii[row - 1][k] * (1 - u) + r * u)
}

/**
 * Where slip `t` thick ends: the inside surface that is `t` from the nearest point of the wall, at each of `heights`. A
 * ball of radius `t` round every point of the wall is clay, so along each line out from the axis the hollow stops at the first ball.
 */
function insideOf(outside: Radii, t: number, heights: number[], spacing: number): Radii {
  const { around: n } = outside
  const step = (2 * Math.PI) / n
  // The wall carries on straight past the foot and the rim: the floor is offset by itself, and the rim is cut off flat.
  const extra = Math.ceil(t / spacing) + 1
  const [low, high] = [outside.z[0], outside.z[outside.z.length - 1]]
  const beyond = (from: number, way: number) => Array.from({ length: extra }, (_, i) => from + way * (i + 1) * spacing)
  const z = [...beyond(low, -1).reverse(), ...outside.z, ...beyond(high, 1)]
  const radii = [...Array<Float64Array>(extra).fill(outside.radii[0]), ...outside.radii, ...Array<Float64Array>(extra).fill(outside.radii[outside.radii.length - 1])]
  return {
    z: heights,
    around: n,
    radii: heights.map((at) => {
      const inner = new Float64Array(n).fill(Infinity)
      z.forEach((from, row) => {
        const left = t * t - (at - from) ** 2
        if (left <= 0) return
        const wall = radii[row]
        for (let k = 0; k < n; k++) {
          const r = wall[k]
          const reach = r * r <= left ? n >> 2 : Math.min(n >> 2, Math.floor(Math.asin(Math.sqrt(left) / r) / step))
          for (let d = -reach; d <= reach; d++) {
            const across = r * Math.sin(d * step)
            const stop = r * Math.cos(d * step) - Math.sqrt(Math.max(0, left - across * across))
            const i = (k + d + n) % n
            if (stop < inner[i]) inner[i] = stop
          }
        }
      })
      return inner.map((r) => Math.max(r, 0.001))
    }),
  }
}

/** The parts of a hollow with room in them: where the clay meets in the middle, there is none. */
function openParts({ z, radii, around }: Radii): Radii[] {
  const parts: Radii[] = []
  let part: Radii | null = null
  radii.forEach((row, i) => {
    if (!row.some((r) => r > 0.3)) part = null
    else {
      if (!part) parts.push((part = { z: [], radii: [], around }))
      part.z.push(z[i])
      part.radii.push(row)
    }
  })
  return parts.filter((p) => p.z.length > 1)
}

/** The finished pot to print in plastic: at its fired size, standing on the bed. */
export function prototypeMesh(piece: MeshArrays, project: Pick<Project, 'shrinkagePercent'>): MeshArrays {
  const k = 1 / castScale(project.shrinkagePercent)
  return { positions: piece.positions.map((v) => v * k), indices: piece.indices }
}

/** The rounding of an edge `r` below `top`: heights, and how far the surface has come in (or out) by each. */
const rimArc = (top: number, r: number) =>
  Array.from({ length: RIM_STEPS + 1 }, (_, i) => {
    const angle = (i / RIM_STEPS) * (Math.PI / 2)
    return { z: top - r + r * Math.sin(angle), by: r * (1 - Math.cos(angle)) }
  })

/** A grid of radii as a wall that `wallSolid` can make a solid of. */
function asWall(like: Wall, { z, radii, around }: Radii): Wall {
  const points = new Float64Array(z.length * around * 3)
  radii.forEach((row, i) =>
    row.forEach((r, k) => {
      const angle = (2 * Math.PI * k) / around
      points.set([r * Math.cos(angle), r * Math.sin(angle), z[i]], (i * around + k) * 3)
    }),
  )
  return { ...like, body: undefined, textured: true, around, rows: z.length, points }
}

/** The wall with its top edge rounded inwards by `r`, following whatever texture runs up to the rim. */
function roundRim(wall: Wall, top: number, r: number): Wall {
  const n = wall.textured ? wall.around : REVOLVE_SEGMENTS
  const all = sampleWall(wall, n, Infinity)
  const kept = all.z.filter((z) => z < top - r - 1e-6).length
  const arc = rimArc(top, r)
  return asWall(wall, { around: n, z: [...all.z.slice(0, kept), ...arc.map((a) => a.z)], radii: [...all.radii.slice(0, kept), ...arc.map(({ z, by }) => radiiAt(all, z).map((radius) => radius - by))] })
}

/**
 * The pot as it comes out of the mould, in cast mm: hollow, and open at the rim. Slip builds up evenly on the plaster, so
 * the inside is the whole of the mould's face, texture and foot ring too, set in by `wallThickness` (fired mm). A wall too
 * thick to leave a hollow gives a solid pot. The rim's edges are rounded by `rimRadius`, or by half the wall if that is less.
 */
export function finishedPiece(api: ManifoldApi, project: Project, wallThickness: number, rimRadius = 0, detail = 1): MeshArrays {
  return castPiece(api, project, wallThickness, rimRadius, null, detail).piece
}

/** A pot in its mould. */
export interface Cast {
  /** The pot, with its rim rounded. */
  piece: MeshArrays
  /** The slip that is still liquid: in the pot, and in the slip well. */
  slip: MeshArrays | null
  /** The clay to trim off: what lines the slip well and what rounding the rim takes away, in equal slices going round from angle 0. */
  spare: MeshArrays[]
}
const SPARE_SLICES = 24

/** The same, with the slip and the spare clay that share the mould with it. `cavity` is everything slip fills. */
export function castPiece(api: ManifoldApi, project: Project, wallThickness: number, rimRadius: number, cavity: MeshArrays | null, detail = 1): Cast {
  const { wall, recess } = castPot(project, detail)
  const t = wallThickness * castScale(project.shrinkagePercent)
  const [rimLeast, top] = wall.inner[wall.inner.length - 1]
  // Just under half the wall, so a sliver of flat is left between the two edges.
  // The rim of a pot from a file isn't rounded: its section may be any shape.
  const r = wall.body ? 0 : Math.min(rimRadius * castScale(project.shrinkagePercent), t * 0.49, rimLeast * 0.4, top * 0.2)
  const rounded = r > 0.05

  // Fine enough that the balls leave no ridges to see, and coarser on a big pot.
  const spacing = Math.max(Math.min(1.2, Math.max(0.5, t / 5)), wall.outer / 60)
  const around = Math.max(96, 24 * Math.ceil((2 * Math.PI * wall.outer) / spacing / 24))
  const arc = rounded ? rimArc(top, r) : [{ z: top, by: 0 }]
  const below = Math.max(1, Math.ceil(arc[0].z / spacing))
  const heights = [...Array.from({ length: below }, (_, i) => (arc[0].z * i) / below), ...arc.map((a) => a.z)]
  const inside = insideOf(sampleWall(wall, around, spacing), t, heights, spacing)
  // With the rim as it is cast, then as it is once rounded.
  const square: Radii = { ...inside, z: [...inside.z, top + 1], radii: [...inside.radii, inside.radii[inside.radii.length - 1]] }
  arc.forEach(({ by }, i) => (inside.radii[below + i] = inside.radii[below + i].map((radius) => radius + by)))
  inside.z.push(top + 1)
  inside.radii.push(inside.radii[inside.radii.length - 1])

  const free: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T) => {
    free.push(x)
    return x
  }
  try {
    // Everything above the underside, out past the wall. Set in by the same amount, it gives the floor.
    const wide = wall.outer + 3 * t
    const right = [...recess, [wide, 0], [wide, top + 3 * t]].filter(([radius]) => radius > 1e-6)
    const underside = keep(new api.CrossSection([[...right, ...[...right].reverse().map(([radius, z]) => [-radius, z])] as [number, number][]]))
    const aboveFloor = keep(api.Manifold.revolve(keep(underside.offset(-t, 'Round', 2, 64)), REVOLVE_SEGMENTS))
    const hollowsOf = (within: Radii): Manifold[] => openParts(within).map((part) => keep(keep(wallSolid(api, asWall(wall, part))).intersect(aboveFloor)))
    // A handle more than twice as thick as the clay is hollow inside, and open to the pot.
    const sweep = castsHandle(project) ? sweepHandle(project.pot, castScale(project.shrinkagePercent), detail) : null
    const [handle, core] = sweep ? [handleSolid(api, sweep), handleSolid(api, sweep, t)] : [null, null]
    for (const x of [handle, core]) if (x) keep(x)
    const hollows = [...hollowsOf(inside), ...(core ? [core] : [])]
    const plain = keep(wallSolid(api, rounded ? roundRim(wall, top, r) : wall, recess))
    const pot = handle ? keep(plain.add(handle)) : plain
    const piece = hollows.length > 0 ? keep(api.Manifold.difference([pot, ...hollows])) : pot
    if (!cavity) return { piece: toArrays(piece), slip: null, spare: [] }
    const all = keep(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: cavity.positions, triVerts: cavity.indices })))
    const well = keep(all.trimByPlane([0, 0, 1], top))
    // The well is round. Its outline carries on down as the rim and up past the top, and set in by the wall it bounds the liquid.
    const widest = new Map<number, number>()
    for (let i = 0; i < cavity.positions.length; i += 3) {
      const [x, y, z] = cavity.positions.subarray(i, i + 3)
      // The side away from any handle.
      if (z > top - 0.01 && x < 0.01) widest.set(Math.round(z * 100) / 100, Math.max(widest.get(Math.round(z * 100) / 100) ?? 0, Math.hypot(x, y)))
    }
    const side = [...widest].sort((a, b) => a[0] - b[0]).map(([z, radius]): [number, number] => [radius, z])
    const [lipRadius, lipTop] = side[side.length - 1]
    const outline: [number, number][] = [[rimLeast, top - 4 * t], [rimLeast, top], ...side.filter(([radius, z]) => z > top + 0.02 || radius > rimLeast + 0.02), [lipRadius, lipTop + 4 * t]]
    const room = keep(new api.CrossSection([[...outline, ...[...outline].reverse().map(([radius, z]): [number, number] => [-radius, z])]]))
    const within = keep(room.offset(-t, 'Round', 2, 64))
    const middle = within.isEmpty() ? [] : [keep(keep(api.Manifold.revolve(within, REVOLVE_SEGMENTS)).intersect(well))]
    const liquid = [...middle, ...hollowsOf(square), ...(core ? [core] : [])]
    const slip = liquid.length > 0 ? keep(api.Manifold.union(liquid)) : null
    // Down to where the rim's rounding starts, and without the slivers where two surfaces are nearly the same.
    const upper = keep(all.trimByPlane([0, 0, 1], top - r - 0.01))
    const parts = keep(api.Manifold.difference([upper, piece, ...(slip ? [slip] : [])])).decompose().map(keep)
    const clay = parts.reduce<Manifold | null>((most, p) => (!most || p.volume() > most.volume() ? p : most), null)
    const slices = Array.from({ length: SPARE_SLICES }, (_, i) => {
      const [from, to] = [i, i + 1].map((k) => (2 * Math.PI * k) / SPARE_SLICES)
      return clay && keep(keep(clay.trimByPlane([-Math.sin(from), Math.cos(from), 0], 0)).trimByPlane([Math.sin(to), -Math.cos(to), 0], 0))
    })
    return { piece: toArrays(piece), slip: slip && toArrays(slip), spare: slices.flatMap((x) => (x && !x.isEmpty() ? [toArrays(x)] : [])) }
  } finally {
    for (const x of free) x.delete()
  }
}
