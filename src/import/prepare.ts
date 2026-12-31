import type { CrossSection, Manifold } from 'manifold-3d'
import { scope } from '../core/casting'
import { spaces } from '../core/importedPot'
import { packMesh, type PackedMesh } from '../core/meshCode'
import { POT_SIZE } from '../core/pot'
import { fillGaps, measureRadially } from '../core/radial'
import { thin } from '../core/profile'
import type { Profile } from '../core/shape'
import type { ImportedPot, MeshArrays } from '../core/types'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { boundsOf } from './mesh'

/** Most triangles to keep. More is slower and too big to save, and gains nothing in plastic. */
const MOST_TRIANGLES = 60_000
/** A rounded rim is squared off when it is no deeper than this, mm. */
const RIM = 6
/** How far down to look for a level opening, as a share of the height. */
const LOWEST_OPENING = 0.25
/** Least radius of the opening: slip has to go in and come out. */
const LEAST_OPENING = 8
/** Least radius of the foot, measured from the axis. */
const LEAST_FOOT = 8
/** A rounded foot is cut flat by this much, so that it has something to stand on. */
const FLAT_FOOT = 0.1

type Keep = ReturnType<typeof scope>['keep']

/** What was made of a file, and what the user should know about it. */
export interface Prepared {
  pot: ImportedPot
  mesh: MeshArrays
  notes: string[]
}

const valid = (x: Manifold) => x.status() === 'NoError' && !x.isEmpty()

/** One body of a file as a solid, or null if its surface isn't closed. */
function closed(api: ManifoldApi, { positions, indices }: MeshArrays, keep: Keep): Manifold | null {
  // The furthest first is the smallest: corners are only joined when they are all but touching.
  for (const tolerance of [0, 1e-3, 1e-2])
    try {
      const mesh = new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: indices }).merge(tolerance)
      const solid = keep(new api.Manifold(mesh))
      if (!valid(solid)) continue
      if (solid.volume() > 0) return solid
      // Inside out.
      const turned = indices.slice()
      for (let i = 0; i < turned.length; i += 3) [turned[i], turned[i + 1]] = [turned[i + 1], turned[i]]
      const flipped = keep(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: turned }).merge(tolerance)))
      if (valid(flipped) && flipped.volume() > 0) return flipped
    } catch {
      // Not closed at this tolerance.
    }
  return null
}

/** Closes the flat openings in a surface, such as the open top of a pot drawn without a thickness. */
function capped(api: ManifoldApi, { positions, indices }: MeshArrays): MeshArrays | null {
  const ids = new Map<string, number>()
  const at: number[] = []
  const corners = Uint32Array.from(indices, (v) => {
    const xyz = [0, 1, 2].map((k) => positions[v * 3 + k])
    const key = xyz.map((x) => Math.round(x * 500)).join()
    let id = ids.get(key)
    if (id === undefined) {
      id = ids.size
      ids.set(key, id)
      at.push(...xyz)
    }
    return id
  })
  const triangles: number[] = []
  const next = new Map<number, Set<number>>()
  for (let i = 0; i < corners.length; i += 3) {
    const [a, b, c] = corners.subarray(i, i + 3)
    if (a === b || b === c || c === a) continue
    triangles.push(a, b, c)
    for (const [u, v] of [[a, b], [b, c], [c, a]]) {
      // An edge used both ways is closed.
      if (next.get(v)?.delete(u)) continue
      next.set(u, (next.get(u) ?? new Set()).add(v))
    }
  }
  for (const start of next.keys()) {
    const loop = [start]
    for (let v = next.get(start)?.values().next().value; v !== undefined; v = next.get(v)?.values().next().value) {
      next.get(loop[loop.length - 1])!.delete(v)
      if (v === start) break
      loop.push(v)
      if (loop.length > corners.length) return null
    }
    if (loop.length < 3) continue
    const z = loop.map((v) => at[v * 3 + 2])
    const [low, high] = [Math.min(...z), Math.max(...z)]
    // Only level openings: anything else would be a guess at the shape.
    if (high - low > 0.05) return null
    // The cap runs along the loop the other way.
    const outline = loop.reverse().map((v): [number, number] => [at[v * 3], at[v * 3 + 1]])
    const turns = outline.reduce((sum, [x, y], i) => sum + x * outline[(i + 1) % outline.length][1] - outline[(i + 1) % outline.length][0] * y, 0) > 0
    const [ring, which] = turns ? [outline, loop] : [[...outline].reverse(), [...loop].reverse()]
    for (const [a, b, c] of api.triangulate([ring])) triangles.push(...(turns ? [which[a], which[b], which[c]] : [which[b], which[a], which[c]]))
  }
  return { positions: Float32Array.from(at), indices: Uint32Array.from(triangles) }
}

/** A solid with radii as its side, row by row. */
function solidOf(api: ManifoldApi, heights: number[], radii: Float64Array, around: number): Manifold {
  const rows = heights.length
  const positions = new Float32Array((rows * around + 2) * 3)
  for (let i = 0; i < rows * around; i++) {
    const angle = (2 * Math.PI * (i % around)) / around
    positions.set([radii[i] * Math.cos(angle), radii[i] * Math.sin(angle), heights[Math.floor(i / around)]], i * 3)
  }
  const [low, high] = [rows * around, rows * around + 1]
  positions.set([0, 0, heights[0]], low * 3)
  positions.set([0, 0, heights[rows - 1]], high * 3)
  const triangles: number[] = []
  for (let k = 0; k < around; k++) {
    const n = (k + 1) % around
    triangles.push(low, n, k, high, (rows - 1) * around + k, (rows - 1) * around + n)
    for (let row = 0; row < rows - 1; row++) {
      const [a, b, c, d] = [row * around + k, row * around + n, (row + 1) * around + n, (row + 1) * around + k]
      triangles.push(a, b, c, a, c, d)
    }
  }
  return new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: positions, triVerts: Uint32Array.from(triangles) }))
}

/** The outside of a surface that isn't closed, measured out from the axis. Sharp edges come out a little soft. */
function rebuilt(api: ManifoldApi, bodies: MeshArrays[], keep: Keep): Manifold | null {
  const { max } = boundsOf(bodies)
  const all: MeshArrays = { positions: Float32Array.from(bodies.flatMap((b) => Array.from(b.positions))), indices: Uint32Array.from(bodies.flatMap((b, i) => { const by = bodies.slice(0, i).reduce((n, x) => n + x.positions.length / 3, 0); return Array.from(b.indices, (v) => v + by) })) }
  const rows = Math.min(300, Math.max(40, Math.ceil(max[2])))
  const heights = Array.from({ length: rows + 1 }, (_, i) => (max[2] * i) / rows)
  // Measured just inside the ends, where there is something to hit.
  const { last } = measureRadially(all, heights.map((z) => Math.min(Math.max(z, max[2] * 1e-4), max[2] * (1 - 1e-4)) + 1e-5), 360)
  if (fillGaps(last, 360) > rows * 0.1) return null
  const solid = keep(solidOf(api, heights, last, 360))
  return valid(solid) ? solid : null
}

const loopsOf = (section: CrossSection) => section.toPolygons().map((loop) => loop as [number, number][])
const areaOf = (loop: [number, number][]) => loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0) / 2

/** The middle of the biggest outline in a slice, and how far the nearest part of that outline is from a point. */
function outlineAt(solid: Manifold, height: number, keep: Keep) {
  const loops = loopsOf(keep(solid.slice(height)))
  if (loops.length === 0) return null
  const loop = loops.reduce((a, b) => (areaOf(b) > areaOf(a) ? b : a))
  const area = areaOf(loop)
  const middle = [0, 1].map((k) => loop.reduce((sum, p, i) => { const q = loop[(i + 1) % loop.length]; return sum + (p[k] + q[k]) * (p[0] * q[1] - q[0] * p[1]) }, 0) / (6 * area))
  return { area, middle, loop }
}

/**
 * How much of the top is only the rounding of its rim: down to where the outside has turned upright. 0 for a sharp rim, or
 * for a pot that goes on spreading further down than a rim would.
 */
function rimRounding(solid: Manifold, top: number, keep: Keep): number {
  const across = (down: number) => Math.sqrt((outlineAt(solid, top - down, keep)?.area ?? 0) / Math.PI)
  const step = 0.25
  if ((across(step) - across(0.02)) / step < 1) return 0
  for (let down = step; down <= RIM; down += step) {
    if ((across(down + step) - across(down)) / step < 0.18) return down
  }
  return 0
}

/**
 * Turns a model, already placed (mm, Z up, on z = 0), into the solid a mould is made round: the outside of the pot with
 * its hollow filled in, its opening flat, and the middle of the opening on the axis. The hollow under its foot stays.
 * Throws with a plain reason when no mould could be made of it.
 */
export function preparePot(api: ManifoldApi, bodies: MeshArrays[], name: string): Prepared {
  const s = scope()
  const { keep } = s
  const notes: string[] = []
  try {
    const size = boundsOf(bodies).max
    if (size[2] < POT_SIZE.minHeight || Math.max(size[0], size[1]) * 2 < 10) throw new Error(`This is only ${size[2].toFixed(1)} mm tall. Check the units, and which way is up.`)
    if (size[2] > POT_SIZE.maxHeight * 1.5 || Math.max(size[0], size[1]) * 2 > POT_SIZE.maxDiameter * 1.5) throw new Error(`This is ${(size[0] * 2).toFixed(0)} × ${(size[1] * 2).toFixed(0)} × ${size[2].toFixed(0)} mm, which is too big for a mould. Check the units.`)

    // --- One closed solid.
    const solids = bodies.map((b) => {
      const whole = closed(api, b, keep)
      if (whole) return whole
      const lidded = capped(api, b)
      return lidded && closed(api, lidded, keep)
    })
    let solid: Manifold | null
    if (solids.every((x) => x)) solid = keep(api.Manifold.union(solids as Manifold[]))
    else {
      solid = rebuilt(api, bodies, keep)
      notes.push('The surface in this file has gaps, so its outside has been measured and made again. Sharp edges may be a little softer, and a handle won’t come out right.')
    }
    if (!solid || !valid(solid)) throw new Error('The surface in this file has gaps that can’t be closed. Export it again as one closed solid.')
    const separate = solid.decompose().map(keep)
    if (separate.length > 1) {
      solid = separate.reduce((a, b) => (b.volume() > a.volume() ? b : a))
      if (solid.volume() < 0.98 * separate.reduce((sum, x) => sum + x.volume(), 0)) notes.push('This file has several separate shapes in it. Only the biggest is used.')
    }

    // --- Something flat to stand on.
    const lift = (x: Manifold) => keep(x.translate([0, 0, -x.boundingBox().min[2]]))
    solid = lift(solid)
    const [touching, above] = [0.01, FLAT_FOOT].map((z) => keep(solid!.slice(z)).area())
    if (touching < 0.9 * above) solid = lift(keep(solid.trimByPlane([0, 0, 1], FLAT_FOOT)))

    // --- Fill the hollow. The rim may be rounded, or not quite level, so look a little lower each time.
    let top = solid.boundingBox().max[2]
    let opened = 0
    let pieces = spaces(api, solid, 0, top - 0.02, keep)
    const hollowIn = (from: typeof pieces) => from.some((x) => x.top && !x.outside)
    for (const down of [0.25, 0.5, 1, 1.5, 2, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30, 40, 50, 60, 75]) {
      if (hollowIn(pieces) || down > top * LOWEST_OPENING) break
      const lower = spaces(api, solid, 0, top - down, keep)
      if (hollowIn(lower)) [pieces, opened] = [lower, down]
    }
    const fill = pieces.filter((x) => !x.outside && !(x.bottom && !x.top)).map((x) => x.piece)
    if (pieces.some((x) => !x.outside && x.top && x.bottom)) notes.push('The hole through the foot has been filled in. Make it in the clay, once the pot is out of the mould.')
    const cutTo = top - Math.max(opened, 0.02)
    solid = keep(api.Manifold.union([keep(solid.trimByPlane([0, 0, -1], -cutTo)), ...fill]))

    // --- A flat rim.
    if (opened > RIM) {
      top = cutTo
      notes.push(`The rim isn’t level, so the pot has been cut off flat at ${cutTo.toFixed(0)} mm. A lip, a wavy edge or a handle that rises above the rim has to be made by hand.`)
    } else {
      const down = Math.max(top - cutTo, rimRounding(solid, cutTo, keep) + (top - cutTo))
      const edge = keep(solid.slice(top - down - 0.01))
      const collar = keep(keep(api.Manifold.extrude(edge, down + 0.01)).translate([0, 0, top - down - 0.01]))
      solid = keep(api.Manifold.union([keep(solid.trimByPlane([0, 0, -1], down - top)), collar]))
      if (down > 0.3) notes.push('The rounded rim has been made square, because a round one would lock into the plaster. Sponge it round again in the clay.')
    }

    // --- The axis goes through the middle of the opening.
    const rim = outlineAt(solid, top - 0.02, keep)
    if (!rim) throw new Error('There is no opening at the top. Check which way is up.')
    solid = keep(solid.translate([-rim.middle[0], -rim.middle[1], 0]))
    const opening = Math.min(...rim.loop.map(([x, y], i) => {
      const [u, v] = rim.loop[(i + 1) % rim.loop.length]
      const [dx, dy] = [u - x, v - y]
      return Math.abs((rim.middle[0] - x) * dy - (rim.middle[1] - y) * dx) / Math.max(Math.hypot(dx, dy), 1e-9)
    }))
    if (opening < LEAST_OPENING) throw new Error(`The opening at the top is only about ${(2 * opening).toFixed(0)} mm across, which is too small to pour slip through. Check which way is up.`)

    // --- A foot wide enough for a round foot part. A rounded one is cut off flat a little further up.
    const under = (at: number) => measureRadially(toArrays(solid!), [at], 180).first.reduce((a, b) => Math.min(a, b), Infinity)
    let foot = under(0.03)
    for (let cut = 0.25; foot < LEAST_FOOT && cut <= Math.min(5, top * 0.05); cut += 0.25)
      if (under(cut) >= LEAST_FOOT) {
        solid = lift(keep(solid.trimByPlane([0, 0, 1], cut)))
        top -= cut
        foot = under(0.03)
        notes.push(`The foot is so round that ${cut.toFixed(1)} mm has been cut off to make it stand flat.`)
      }
    if (foot < LEAST_FOOT) throw new Error('This pot has no single flat foot under the middle of its opening, so a mould can’t be made for it. It may stand on separate feet, or lean too far to one side. Check which way is up.')

    // --- Small enough to save.
    let tolerance = 0.01
    let light = keep(solid.simplify(tolerance))
    for (const looser of [0.02, 0.05, 0.1, 0.2, 0.4]) {
      if (light.numTri() <= MOST_TRIANGLES) break
      tolerance = looser
      light = keep(solid.simplify(looser))
    }
    if (light.numTri() > MOST_TRIANGLES * 1.5) throw new Error('This shape has too much fine detail. Simplify it in the program it came from, and export it again.')
    if (tolerance > 0.1) notes.push(`The surface has been simplified by up to ${tolerance} mm.`)
    const main = light.decompose().map(keep).reduce((a, b) => (b.volume() > a.volume() ? b : a))
    const mesh = toArrays(main)

    // --- Its outline, for the drawing and the sizes.
    const rows = Math.max(40, Math.ceil(top))
    const measured = measureRadially(mesh, Array.from({ length: rows + 1 }, (_, i) => Math.min(Math.max((top * i) / rows, 0.02), top - 0.03)), 120)
    if (measured.first.some((r) => r === 0 || r === undefined || Number.isNaN(r))) throw new Error('There is a hole in the side of this pot, or it leans too far to one side, so a mould can’t be made round it.')
    const outline: Profile = Array.from({ length: rows + 1 }, (_, row) => [measured.first.subarray(row * 120, (row + 1) * 120).reduce((m, r) => Math.max(m, r), 0), (top * row) / rows])
    const { min, max } = main.boundingBox()
    const packed: PackedMesh = packMesh(mesh)
    return { mesh, notes, pot: { name, mesh: packed, outline: thin(outline, 0.02), width: max[0] - min[0], depth: max[1] - min[1], scalePercent: 100, turnDegrees: 0 } }
  } finally {
    s.free()
  }
}
