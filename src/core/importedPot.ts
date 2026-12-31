import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { OVERCUT, scope } from './casting'
import { FOOT } from './defaults'
import { unpackMesh } from './meshCode'
import type { ProfileTable } from './profile'
import { measureRadially } from './radial'
import { revolve, type Profile } from './shape'
import type { ImportedPot, MeshArrays } from './types'
import type { Wall } from './wall'

/**
 * A pot from a file. Its plaster is cast round the real solid, so corners and handles stay exact. The grid in its `Wall`
 * is measured from it and only gives clearances: what the boards are hollowed inside, and how far the plaster must reach.
 */
export interface ImportedBody {
  /** Solid, in cast mm and turned to where the seams want it. */
  mesh: MeshArrays
  /** Its size in fired mm is this much of it. */
  scale: number
  /** The hollow under the foot is kept only this far out, for a round foot part to form. Null keeps all of it. */
  hollowWithin: number | null
  /** Some of that hollow is further out, and is filled in. */
  hollowCut: boolean
  /** How far out it reaches in each row of the grid, handle and all. */
  reach: Float64Array
  /** How far it reaches across the seam of a two-sided mould, handle and all. */
  acrossSeam: number
  /** Which way its handle points, radians from +x, or null without one. */
  handle: number | null
}

/** Points round each row: some lie on every seam, however many sides there are. */
const AROUND = 240
/** Most height between rows, cast mm. */
const ROW = 1
/** Rows at the ends are measured just inside them, where there is something to hit. */
const INSIDE = 0.03
/** Sides that differ by no more than this are one piece: the facets of an STL, mm. */
const ALIKE = 0.12

type Keep = ReturnType<typeof scope>['keep']

/** What isn't pot between two heights, in separate pieces, and what each one opens to. */
export function spaces(api: ManifoldApi, solid: Manifold, from: number, to: number, keep: Keep) {
  const { min, max } = solid.boundingBox()
  const slab = keep(keep(api.Manifold.cube([max[0] - min[0] + 4, max[1] - min[1] + 4, to - from])).translate([min[0] - 2, min[1] - 2, from]))
  return keep(slab.subtract(solid)).decompose().map((piece) => {
    keep(piece)
    const box = piece.boundingBox()
    return { piece, outside: box.min[0] < min[0] - 1, top: box.max[2] > to - 1e-3, bottom: box.min[2] < from + 1e-3 }
  })
}

/** The last mesh unpacked, and the last one scaled and turned: both take a moment, and only other settings change most times. */
let unpacked: { data: string; mesh: MeshArrays } | null = null
let placed: { data: string; scale: number; turn: number; mesh: MeshArrays } | null = null

function placedMesh({ mesh, turnDegrees }: ImportedPot, scale: number): MeshArrays {
  if (placed && placed.data === mesh.data && placed.scale === scale && placed.turn === turnDegrees) return placed.mesh
  if (!unpacked || unpacked.data !== mesh.data) {
    const whole = unpackMesh(mesh)
    if (!whole) throw new Error('The imported shape is damaged. Import its file again.')
    unpacked = { data: mesh.data, mesh: whole }
  }
  const { positions: p, indices } = unpacked.mesh
  const positions = new Float32Array(p.length)
  const [cos, sin] = [Math.cos((turnDegrees * Math.PI) / 180) * scale, Math.sin((turnDegrees * Math.PI) / 180) * scale]
  for (let i = 0; i < p.length; i += 3) {
    positions[i] = p[i] * cos - p[i + 1] * sin
    positions[i + 1] = p[i] * sin + p[i + 1] * cos
    positions[i + 2] = p[i + 2] * scale
  }
  placed = { data: mesh.data, scale, turn: turnDegrees, mesh: { positions, indices } }
  return placed.mesh
}

/** The silhouette in fired mm, without a handle. */
export function importedOutline({ outline, scalePercent }: ImportedPot): ProfileTable {
  const curve = outline.map(([r, z]): [number, number] => [(r * scalePercent) / 100, (z * scalePercent) / 100])
  return { curve, height: curve[curve.length - 1][1], maxRadius: Math.max(...curve.map(([r]) => r)), rises: true }
}

export interface MeasuredPot {
  wall: Wall & { body: ImportedBody }
  /** The round foot part's: what fits inside the edge of the foot. */
  footDiameter: number
  /** A round hollow at least as big as the one under the foot, from its flat middle down. */
  recess: Profile
}

/** What only depends on the shape's own mesh, kept from one build to the next. */
let measured: { mesh: MeshArrays; sides: number; seam: number | undefined; roundFoot: boolean; pot: MeasuredPot } | null = null

/** `castScale` is cast mm per fired mm, `seam` is in cast mm, and `roundFoot` is set when a round part forms the foot. */
export function measureImported(imported: ImportedPot, castScale: number, sides: number, seam: number | undefined, roundFoot: boolean): MeasuredPot {
  const scale = (castScale * imported.scalePercent) / 100
  const mesh = placedMesh(imported, scale)
  if (measured && measured.mesh === mesh && measured.sides === sides && measured.seam === seam && measured.roundFoot === roundFoot) return measured.pot
  const height = imported.outline[imported.outline.length - 1][1] * scale
  const spans = seam === undefined ? [[0, height]] : [[0, seam], [seam, height]]
  const heights = [0, ...spans.flatMap(([from, to]) => { const n = Math.max(1, Math.ceil((to - from) / ROW)); return Array.from({ length: n }, (_, i) => (i === n - 1 ? to : from + ((to - from) * (i + 1)) / n)) })]
  const { first, last, handle } = measureRadially(mesh, heights.map((z) => Math.min(Math.max(z, INSIDE), height - INSIDE)), AROUND)
  const rows = heights.length
  const points = new Float64Array(rows * AROUND * 3)
  const row = (from: Float64Array, i: number) => from.subarray(i * AROUND, (i + 1) * AROUND)
  const least = (x: Float64Array) => x.reduce((a, b) => Math.min(a, b), Infinity)
  const most = (x: Float64Array) => x.reduce((a, b) => Math.max(a, b), 0)
  heights.forEach((z, i) => {
    for (let k = 0; k < AROUND; k++) {
      const angle = (2 * Math.PI * k) / AROUND
      points.set([first[i * AROUND + k] * Math.cos(angle), first[i * AROUND + k] * Math.sin(angle), z], (i * AROUND + k) * 3)
    }
  })
  let [outer, acrossSeam] = [0, 0]
  for (let i = 0; i < mesh.positions.length; i += 3) {
    outer = Math.max(outer, Math.hypot(mesh.positions[i], mesh.positions[i + 1]))
    acrossSeam = Math.max(acrossSeam, Math.abs(mesh.positions[i + 1]))
  }
  let sidesMatch = true
  const turn = sides > 1 ? AROUND / sides : AROUND
  for (const from of [first, last])
    for (let i = 0; i < from.length && sidesMatch; i++) {
      const start = i - (i % AROUND)
      if (Math.abs(from[i] - from[start + ((i - start + turn) % AROUND)]) > ALIKE) sidesMatch = false
    }
  const under = underFoot(mesh)
  const footDiameter = 2 * under.foot
  const within = roundFoot ? under.foot - FOOT.minRing : null
  const hollowOut = within === null ? least(row(first, 0)) - FOOT.minRing : within
  const body: ImportedBody = { mesh, scale, hollowWithin: within, hollowCut: within !== null && under.widest > within + 0.05, reach: Float64Array.from(heights, (_, i) => most(row(last, i))), acrossSeam, handle }
  const pot: MeasuredPot = {
    wall: {
      plain: heights.map((z, i) => [most(row(first, i)), z]),
      textured: true,
      around: AROUND,
      rows,
      points,
      inner: heights.map((z, i) => [least(row(first, i)), z]),
      outer,
      rim: most(row(first, rows - 1)),
      sidesMatch,
      body,
    },
    footDiameter,
    recess: under.depth > 0 ? [[Math.min(under.flat, hollowOut), under.depth], [Math.max(1, Math.min(under.widest, hollowOut)), 0]] : [],
  }
  measured = { mesh, sides, seam, roundFoot, pot }
  return pot
}

/** The foot from underneath: how far its edge is from the axis at its nearest, and the hollow inside it. */
function underFoot({ positions: p, indices }: MeshArrays): { foot: number; depth: number; flat: number; widest: number } {
  // What a line from below hits first at each place under the foot.
  const { first } = measureRadially({ positions: p, indices }, [INSIDE], 720)
  const foot = first.reduce((a, b) => Math.min(a, b), Infinity)
  // The hollow's middle: the lowest face over the axis that faces down.
  let depth = Infinity
  const across = (ax: number, ay: number, bx: number, by: number) => ax * by - ay * bx
  for (let t = 0; t < indices.length; t += 3) {
    const [a, b, c] = [indices[t] * 3, indices[t + 1] * 3, indices[t + 2] * 3]
    const [u, v, w] = [across(p[b], p[b + 1], p[c], p[c + 1]), across(p[c], p[c + 1], p[a], p[a + 1]), across(p[a], p[a + 1], p[b], p[b + 1])]
    if (u > 0 || v > 0 || w > 0) continue
    const sum = u + v + w
    if (sum > -1e-9) continue
    depth = Math.min(depth, (u * p[a + 2] + v * p[b + 2] + w * p[c + 2]) / sum)
  }
  if (!Number.isFinite(depth) || depth < 0.1) return { foot, depth: 0, flat: 0, widest: 0 }
  // Radii of the hollow's side at a few heights: the first surface out from the axis, below its middle.
  const levels = Array.from({ length: 12 }, (_, i) => INSIDE + ((depth - 2 * INSIDE) * i) / 11)
  const side = measureRadially({ positions: p, indices }, levels, 360, true).first
  const at = (i: number) => side.subarray(i * 360, (i + 1) * 360)
  return { foot, depth, flat: at(11).reduce((a, b) => Math.min(a, b), Infinity), widest: side.reduce((a, b) => Math.max(a, b), 0) }
}

/** The solids of the last body asked for. They belong here, so a caller must copy one, and never delete it. */
let solids: { body: MeshArrays; within: number | null; pot: Manifold; filled: Manifold; hollow: Manifold | null } | null = null

function solidsOf(api: ManifoldApi, { mesh, hollowWithin }: ImportedBody) {
  if (solids && solids.body === mesh && solids.within === hollowWithin) return solids
  const s = scope()
  const { keep } = s
  try {
    const whole = keep(new api.Manifold(new api.Mesh({ numProp: 3, vertProperties: mesh.positions, triVerts: mesh.indices })))
    const under = spaces(api, whole, 0, whole.boundingBox().max[2] + 1, keep).filter((x) => !x.outside && x.bottom).map((x) => x.piece)
    const all = under.length > 0 ? keep(api.Manifold.union(under)) : null
    const column = all && hollowWithin !== null ? keep(keep(api.Manifold.cylinder(all.boundingBox().max[2] + 2, hollowWithin, hollowWithin, 128)).translate([0, 0, -1])) : null
    const kept = all && column ? keep(all.intersect(column)) : all
    const filled = all ? whole.add(all) : whole.translate([0, 0, 0])
    const made = { body: mesh, within: hollowWithin, filled, pot: kept ? filled.subtract(kept) : filled.translate([0, 0, 0]), hollow: kept && !kept.isEmpty() ? kept.translate([0, 0, 0]) : null }
    if (solids) for (const x of [solids.pot, solids.filled, solids.hollow]) x?.delete()
    solids = made
    return made
  } finally {
    s.free()
  }
}

/** The body joined to what `wallSolid` puts round below its foot and above its rim. With a disc below, the hollow under the foot is filled in, for the foot part to form. */
export function bodySolid(api: ManifoldApi, wall: Wall & { body: ImportedBody }, below: Profile, above: Profile): Manifold {
  const { pot, filled } = solidsOf(api, wall.body)
  const disc = below.length > 0 && below[0][1] < 0
  const s = scope()
  const height = wall.plain[wall.rows - 1][1]
  // Joined on by a plug inside the pot, so that no two faces only touch.
  const inside = (row: number) => Math.max(1, wall.inner[row][0] - 1)
  const parts = [
    ...(disc ? [s.keep(revolve(api, [...below, [below[below.length - 1][0], 0], [Math.min(inside(0), below[below.length - 1][0]), 0], [Math.min(inside(0), below[below.length - 1][0]), OVERCUT]]))] : []),
    ...(above.length > 0 ? [s.keep(revolve(api, [[inside(wall.rows - 1), height - OVERCUT], [inside(wall.rows - 1), height], ...(above[0][1] > height + 1e-6 ? ([[wall.rim, height]] as Profile) : []), ...above]))] : []),
  ]
  const from = disc ? filled : pot
  const made = parts.length > 0 ? api.Manifold.union([from, ...parts]) : from.translate([0, 0, 0])
  s.free()
  return made
}

/** The plaster that stands up into the hollow under the foot, reaching just below the foot to join a round foot part, or null if it is flat. The caller owns it. */
export function hollowSolid(api: ManifoldApi, body: ImportedBody): Manifold | null {
  const { hollow } = solidsOf(api, body)
  if (!hollow) return null
  const s = scope()
  const root = s.keep(s.keep(api.Manifold.extrude(s.keep(hollow.slice(INSIDE)), OVERCUT + INSIDE)).translate([0, 0, -OVERCUT]))
  const made = hollow.add(root)
  s.free()
  return made
}
