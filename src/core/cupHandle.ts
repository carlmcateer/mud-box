import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { scope, type Vec3 } from './casting'
import { sampleCurve, type CurveNode } from './curve'
import { CUP_HANDLE } from './defaults'
import { buildProfile, radiusAt, thin, type ProfileTable } from './profile'
import type { CupHandle, CupHandlePoint, HandleSectionPoint, HandleSize, MouldType, PotDesign, Project } from './types'

type XY = [number, number]

/** Only two sides pull straight away from the seam that the handle lies on. */
export const castsHandle = (project: Pick<Project, 'mouldType' | 'potSource' | 'pot'>) => project.pot.handle.enabled && project.potSource === 'profile' && project.mouldType === 'three-part'
export const canCastHandle = (mouldType: MouldType) => mouldType === 'three-part'

// --- The centre line -------------------------------------------------------------------------------------------------

/** The line between the two joins, as the distance from the axis at a height. The points are measured from it. */
function reference(table: ProfileTable, points: Pick<CupHandlePoint, 'height'>[]): (height: number) => number {
  const at = (p: Pick<CupHandlePoint, 'height'>) => Math.min(Math.max(p.height, 0), table.height)
  const [z0, z1] = [at(points[0]), at(points[points.length - 1])]
  const [r0, r1] = [radiusAt(table, z0), radiusAt(table, z1)]
  return (height) => (z1 - z0 < 1e-6 ? r1 : r0 + ((r1 - r0) * (Math.min(Math.max(height, z0), z1) - z0)) / (z1 - z0))
}

/** The centre line's points as nodes in the Profile view, measured from the axis. Fired mm. */
export function cupHandleNodes(pot: Pick<PotDesign, 'points' | 'handle'>): CurveNode[] {
  const table = buildProfile(pot.points)
  const from = reference(table, pot.handle.points)
  const last = pot.handle.points.length - 1
  return pot.handle.points.map(({ height, out, ...shape }, i) => {
    const y = i === 0 || i === last ? Math.min(height, table.height) : height
    return { x: from(y) + out, y, ...shape }
  })
}
/** And back. Its ends stay on the wall, at whatever height they are. */
export function cupHandlePoints(pot: Pick<PotDesign, 'points'>, nodes: CurveNode[]): CupHandlePoint[] {
  const table = buildProfile(pot.points)
  const ends = nodes.map(({ y }) => ({ height: y }))
  const from = reference(table, ends)
  return nodes.map(({ x, y, ...shape }, i) => ({ height: Math.max(0, y), out: i === 0 || i === nodes.length - 1 ? 0 : x - from(y), ...shape }))
}

/** The handle's points moved with the pot when its height changes. */
export function stretchHandle(handle: CupHandle, k: number): CupHandle {
  const h = (v: CupHandlePoint['handleIn']) => v && { across: v.across, up: v.up * k }
  return { ...handle, points: handle.points.map((p) => ({ ...p, height: p.height * k, handleIn: h(p.handleIn), handleOut: h(p.handleOut) })) }
}

// --- The section -----------------------------------------------------------------------------------------------------

export const sectionNodes = (section: HandleSectionPoint[]): CurveNode[] => section.map(({ through, across, ...shape }) => ({ x: across, y: through, ...shape }))
export const sectionPoints = (nodes: CurveNode[]): HandleSectionPoint[] => nodes.map(({ x, y, ...shape }) => ({ through: y, across: x, ...shape }))

/**
 * Half of the section as it is made, as (across, through) from 0 to 1 and -1 to 1, from the fingers' side to the outside.
 * It only ever gets thinner away from the seam, whatever was drawn, or its half of the plaster couldn't pull off.
 */
export function fitSection(section: HandleSectionPoint[]): { half: XY[]; changed: boolean } {
  const drawn = sampleCurve(sectionNodes(section)).points.map(([x, y]): XY => [Math.min(Math.max(x / 100, 0), 1), Math.min(Math.max(y / 100, -1), 1)])
  const widest = drawn.reduce((best, p, i) => (p[0] > drawn[best][0] + 1e-9 ? i : best), 0)
  const made = drawn.map((p): XY => [...p])
  // Out to the edge, each point at least as far across as the one before. Then back from there, at least as far through.
  for (let i = 1; i <= widest; i++) made[i][0] = Math.max(made[i][0], made[i - 1][0])
  for (let i = made.length - 2; i > widest; i--) made[i][0] = Math.max(made[i][0], made[i + 1][0])
  for (let i = widest - 1; i >= 0; i--) made[i][1] = Math.min(made[i][1], made[i + 1][1])
  for (let i = widest + 1; i < made.length; i++) made[i][1] = Math.max(made[i][1], made[i - 1][1])
  const changed = made.some(([x, y], i) => Math.hypot(x - drawn[i][0], y - drawn[i][1]) > 0.02)
  const distinct = made.filter((p, i) => i === 0 || Math.hypot(p[0] - made[i - 1][0], p[1] - made[i - 1][1]) > 1e-6)
  return { half: thin(distinct, 0.004), changed }
}

// --- The sweep -------------------------------------------------------------------------------------------------------

/** One place along the handle: on its centre line, the way it is going, and half its size there without the flares. */
interface Station {
  at: XY
  /** Unit vector to the outside, square to the centre line. */
  out: XY
  halfThick: number
  halfWide: number
  /** Along the line from the lower join, mm: negative or past the end where it runs on into the pot. */
  along: number
}

export interface HandleSweep {
  half: XY[]
  stations: Station[]
  /** Length of the centre line between the joins. */
  length: number
  /** The pot's height. */
  top: number
  /** How far the lower and the upper flare reach along the wall, and up the handle. */
  flares: [number, number]
  /** The pot's plain wall at a height: its radius, and how square to the axis it faces there (the cosine of its slope). */
  wall: (z: number) => { radius: number; square: number }
}

const smooth = (u: number) => u * u * (3 - 2 * u)
const mix = (a: HandleSize, b: HandleSize, u: number): HandleSize => ({ width: a.width + (b.width - a.width) * smooth(u), thickness: a.thickness + (b.thickness - a.thickness) * smooth(u) })
/** The handle's size without its flares, at a share of its length up from the lower join. Fired mm. */
export const handleSizeAt = ({ top, middle, bottom }: Pick<CupHandle, 'top' | 'middle' | 'bottom'>, u: number): HandleSize => (u < 0.5 ? mix(bottom, middle, Math.max(0, u) * 2) : mix(middle, top, Math.min(1, u) * 2 - 1))
/** Least turn between two stations at a corner, and the furthest apart they may be on a straight, mm. */
const TURN = Math.PI / 12
const STEP = 3
/** The most of the pot's radius that a flare may widen the handle to, on each side of the seam. */
const WIDEST = 0.85
/** Least share of the way in that the handle takes when it runs on into the pot. */
const INWARD = 0.45

/** The handle's centre line and sizes, in cast mm: `scale` times the fired ones. */
export function sweepHandle(pot: Pick<PotDesign, 'points' | 'handle'>, scale = 1, detail = 1): HandleSweep {
  const { handle } = pot
  const table = buildProfile(pot.points)
  const line = thin(sampleCurve(cupHandleNodes(pot)).points, 0.01).map(([x, z]): XY => [x * scale, z * scale])
  const alongs = line.reduce<number[]>((all, p, i) => [...all, i === 0 ? 0 : all[i - 1] + Math.hypot(p[0] - line[i - 1][0], p[1] - line[i - 1][1])], [])
  const length = alongs[alongs.length - 1]
  const angleOf = (i: number) => Math.atan2(line[i + 1][1] - line[i][1], line[i + 1][0] - line[i][0])
  const turnBetween = (a: number, b: number) => Math.atan2(Math.sin(b - a), Math.cos(b - a))
  const flares: [number, number] = [handle.bottomFlare * scale, handle.topFlare * scale]
  const stations: Station[] = []
  const add = (at: XY, angle: number, along: number) => {
    const { width, thickness } = handleSizeAt(handle, along / length)
    stations.push({ at, out: [Math.sin(angle), -Math.cos(angle)], halfThick: (thickness * scale) / 2, halfWide: (width * scale) / 2, along })
  }
  /** On into the pot from an end, so that the whole of the section is inside it. */
  const runOn = (end: 0 | 1) => {
    const [i, way] = end === 0 ? [0, -1] : [line.length - 1, 1]
    const angle = angleOf(end === 0 ? 0 : line.length - 2)
    // The way it goes in: as the line was, but never along the wall.
    let [dx, dz] = [Math.cos(angle) * way, Math.sin(angle) * way]
    if (dx > -INWARD) [dx, dz] = [-INWARD, Math.sign(dz || way) * Math.sqrt(1 - INWARD ** 2)]
    const { width, thickness } = handleSizeAt(handle, end)
    // Far enough for the sides of a wide one, where the wall curves away from it.
    const radius = line[i][0]
    const across = Math.min((width * scale) / 2 + flares[end], WIDEST * radius)
    const deep = Math.min(Math.max((thickness * scale) / 2 + flares[end], radius - Math.sqrt(radius ** 2 - across ** 2)) + 6 * scale, (0.6 * radius) / -dx)
    const at: XY = [line[i][0] + dx * deep, line[i][1] + dz * deep]
    return { at, angle: Math.atan2(dz * way, dx * way), along: end === 0 ? -deep : length + deep }
  }
  const [first, last] = [runOn(0), runOn(1)]
  add(first.at, first.angle, first.along)
  const angles = [first.angle, ...line.slice(1).map((_, i) => angleOf(i)), last.angle]
  /** Which way the section faces on the way in to a point and on the way out: the same, but for a sharp corner, which is rounded off by turning it on the spot. */
  const faces = line.map((_, i) => {
    const [a, turn] = [angles[i], turnBetween(angles[i], angles[i + 1])]
    const steps = Math.floor(Math.abs(turn) / TURN)
    return steps === 0 ? [a + turn / 2] : Array.from({ length: steps + 1 }, (_, k) => a + (turn * k) / steps)
  })
  line.forEach((p, i) => {
    for (const angle of faces[i]) add(p, angle, alongs[i])
    if (i === line.length - 1) return
    // Enough stations for the sizes to blend smoothly.
    const [from, to] = [alongs[i], alongs[i + 1]]
    const marks = Array.from({ length: Math.ceil((length / STEP) * detail) }, (_, k) => (k * STEP) / detail)
    for (const s of marks.filter((s) => s > from + 0.02 && s < to - 0.02)) {
      const u = (s - from) / (to - from)
      const [a, b] = [faces[i][faces[i].length - 1], faces[i + 1][0]]
      add([p[0] + (line[i + 1][0] - p[0]) * u, p[1] + (line[i + 1][1] - p[1]) * u], a + turnBetween(a, b) * u, s)
    }
  })
  add(last.at, last.angle, last.along)
  const wall = (z: number) => {
    const at = Math.min(Math.max(z / scale, 0), table.height)
    const slope = (radiusAt(table, Math.min(at + 0.2, table.height)) - radiusAt(table, Math.max(at - 0.2, 0))) / 0.4
    return { radius: radiusAt(table, at) * scale, square: 1 / Math.hypot(1, slope) }
  }
  return { half: fitSection(handle.section).half, stations, length, top: table.height * scale, flares, wall }
}

/** Where the handle meets the wall, for a texture to keep out of. Fired mm. */
export function handleJoins(pot: Pick<PotDesign, 'points' | 'handle'>): { height: number; up: number; across: number }[] {
  const { stations, length, flares } = sweepHandle(pot)
  return [0, length].map((along, end) => {
    const s = stations.find((x) => x.along === along)!
    // It takes up more of the wall when it meets it at a slant.
    return { height: s.at[1], up: Math.min(s.halfThick / Math.max(Math.abs(s.out[1]), 0.3), 40) + flares[end] + 1, across: s.halfWide + flares[end] + 1 }
  })
}

/** A section of the handle as points round it, from the fingers' side: flat across the centre line, or bent to follow the wall in a flare. */
interface Ring {
  points: Vec3[]
  /** Where it is, unless it is part of a flare. */
  station?: Station
}
/** How many sections make a flare. */
const FLARE_STEPS = 9

/**
 * The handle's surface, from inside the pot at the lower join to inside it at the upper one, `inset` within the outside of
 * the clay all over. Null where nothing is left. A flare is a quarter circle between the wall and the handle, so it runs
 * out into the wall wherever that curves away. Each of its sections is as far from the wall all the way round.
 */
function surface({ half, stations, length, flares, wall }: HandleSweep, inset = 0): (Ring | null)[] {
  // Every point has its mirror image across the seam.
  const mirrored = (points: Vec3[]): Vec3[] => [...points, ...points.slice(1, -1).reverse().map(([x, y, z]): Vec3 => [x, -y, z])]
  const place = (s: Station, [across, through]: XY, more: number): Vec3 => {
    const t = through * (s.halfThick - inset + more)
    const widest = Math.max(WIDEST * wall(s.at[1]).radius, s.halfWide) - inset
    return [s.at[0] + s.out[0] * t, across * Math.min(s.halfWide - inset + more, widest), s.at[1] + s.out[1] * t]
  }
  const flat = (s: Station, more = 0): Ring | null => (s.halfThick - inset < 0.4 || s.halfWide - inset < 0.4 ? null : { points: mirrored(half.map((p) => place(s, p, more))), station: s })
  const from = ([x, y, z]: Vec3) => {
    const { radius, square } = wall(z)
    return (Math.hypot(x, y) - radius + inset) * square
  }
  const at = (along: number): Station => {
    const i = Math.min(Math.max(stations.findIndex((s) => s.along >= along), 1), stations.length - 1)
    const [a, b] = [stations[i - 1], stations[i]]
    const u = b.along - a.along < 1e-9 ? 1 : Math.min(Math.max((along - a.along) / (b.along - a.along), 0), 1)
    const blend = (p: number, q: number) => p + (q - p) * u
    const [ox, oz] = [blend(a.out[0], b.out[0]), blend(a.out[1], b.out[1])]
    const l = Math.hypot(ox, oz) || 1
    return { at: [blend(a.at[0], b.at[0]), blend(a.at[1], b.at[1])], out: [ox / l, oz / l], halfThick: blend(a.halfThick, b.halfThick), halfWide: blend(a.halfWide, b.halfWide), along }
  }
  /** The sections of the flare at an end, from the wall out, and how far along the handle they go. */
  const flare = (end: 0 | 1): { rings: Ring[]; reach: number } | null => {
    const f = flares[end] + inset
    const on = (s: number) => at(end === 0 ? s : length - s)
    if (flares[end] < 0.05 || !flat(on(0))) return null
    const [start, most] = [end === 0 ? stations[0].along : length - stations[stations.length - 1].along, 0.45 * length]
    const lines = half.map((p) => {
      let s = start
      return Array.from({ length: FLARE_STEPS + 1 }, (_, k): [Vec3, number] => {
        const turn = (k / FLARE_STEPS) * (Math.PI / 2)
        const [more, away] = [f * (1 - Math.sin(turn)), f * (1 - Math.cos(turn))]
        const short = (x: number) => from(place(on(x), p, more)) < away
        let next = s
        while (next < most && short(next)) next += 0.5
        // The two flares of a short handle meet half way.
        const last = most - (FLARE_STEPS - k) * 0.02
        if (next >= last) {
          s = Math.max(s, last)
          let [low, high] = [0, f]
          for (let i = 0; i < 20; i++) {
            const e = (low + high) / 2
            const d = Math.min(Math.max(from(place(on(s), p, e)), 0), f)
            if (e < f - Math.sqrt(Math.max(0, f * f - (f - d) ** 2))) low = e
            else high = e
          }
          return [place(on(s), p, low), s]
        }
        let low = Math.max(s, next - 0.5)
        for (let i = 0; i < 14; i++) short((low + next) / 2) ? (low = (low + next) / 2) : (next = (low + next) / 2)
        s = Math.max(s, next)
        return [place(on(s), p, more), s]
      })
    })
    const rings = Array.from({ length: FLARE_STEPS + 1 }, (_, k): Ring => ({ points: mirrored(lines.map((l) => l[k][0])) }))
    return { rings, reach: Math.max(...lines.map((l) => l[FLARE_STEPS][1])) }
  }
  const [low, high] = [flare(0), flare(1)]
  const between = stations.filter((s) => (!low || s.along > low.reach + 0.1) && (!high || s.along < length - high.reach - 0.1))
  return [
    ...(low ? [flat(stations[0], flares[0] + inset), ...low.rings] : []),
    ...between.map((s) => flat(s)),
    ...(high ? [...high.rings.reverse(), flat(stations[stations.length - 1], flares[1] + inset)] : []),
  ]
}

/** The two edges of the handle on the seam, as (distance from the axis, height): the outside, then the fingers' side. */
export function handleEdges(sweep: HandleSweep): [XY[], XY[]] {
  const rings = surface(sweep).flatMap((x) => (x ? [x.points] : []))
  return [sweep.half.length - 1, 0].map((i) => rings.map((points): XY => [points[i][0], points[i][2]])) as [XY[], XY[]]
}

/** How far a station's inside and outside edges move on to the next one, along the way it goes. */
const advance = (a: Station, b: Station): [number, number] => {
  const way: XY = [-(a.out[1] + b.out[1]), a.out[0] + b.out[0]]
  const l = Math.hypot(...way) || 1
  return [-1, 1].map((side) => ((b.at[0] + side * b.out[0] * b.halfThick - a.at[0] - side * a.out[0] * a.halfThick) * way[0] + (b.at[1] + side * b.out[1] * b.halfThick - a.at[1] - side * a.out[1] * a.halfThick) * way[1]) / l) as [number, number]
}
/** Where a bend is so tight that the section crosses itself. */
const folds = (a: Station, b: Station) => Math.min(...advance(a, b)) < 0.01

/**
 * The whole handle as a solid, from inside the pot's wall to inside it again, in cup space: Z up, the seam at y = 0. With
 * `inset` it is that much smaller all round: the slip left in a handle too thick to cast solid, or null for none.
 */
export function handleSolid(api: ManifoldApi, sweep: HandleSweep, inset = 0): Manifold | null {
  const { half, top } = sweep
  const { Manifold, Mesh } = api
  const { keep, free } = scope()
  const n = 2 * half.length - 2
  const tube = (run: Ring[]): Manifold => {
    const positions = new Float32Array(run.flatMap((x) => x.points).flat())
    const faces: number[] = []
    for (let i = 0; i < run.length - 1; i++)
      for (let j = 0; j < n; j++) {
        const [a, b, c, d] = [i * n + j, i * n + ((j + 1) % n), (i + 1) * n + ((j + 1) % n), (i + 1) * n + j]
        // Split the other way on the other half, so that the two are exact mirror images.
        faces.push(...(j < half.length - 1 ? [a, c, b, a, d, c] : [a, d, b, b, d, c]))
      }
    // Each end, in strips between a point and its mirror image.
    const mirror = (j: number) => (n - j) % n
    for (const [row, flip] of [[0, true], [run.length - 1, false]] as const)
      for (let j = 0; j < half.length - 1; j++) {
        const [a, b, c, d] = [j, j + 1, mirror(j + 1), mirror(j)].map((k) => row * n + k)
        const strip = [...(a === d ? [] : [[a, b, d]]), ...(b === c ? [] : [[b, c, d]])]
        for (const [x, y, z] of strip) faces.push(...(flip ? [x, y, z] : [x, z, y]))
      }
    return keep(new Manifold(new Mesh({ numProp: 3, vertProperties: positions, triVerts: new Uint32Array(faces) })))
  }
  const parts: Manifold[] = []
  let run: Ring[] = []
  const finish = () => {
    if (run.length > 1) parts.push(tube(run))
    run = []
  }
  for (const ring of surface(sweep, inset)) {
    if (!ring) {
      finish()
      continue
    }
    const before = run[run.length - 1]
    if (before?.station && ring.station && folds(before.station, ring.station)) {
      finish()
      parts.push(keep(Manifold.hull([...before.points, ...ring.points])))
    }
    run.push(ring)
  }
  finish()
  const whole = parts.length > 0 ? keep(keep(Manifold.union(parts)).trimByPlane([0, 0, 1], 0)).trimByPlane([0, 0, -1], -top) : null
  free()
  return whole
}

// --- The half handle that prints on its own --------------------------------------------------------------------------

export interface HalfHandle {
  /** The piece itself, standing in its seat. */
  piece: Manifold
  /** What to cut from the board for it, and the pegs to add. */
  seat: Manifold
  pegs: Manifold | null
  /** What a relief cut in the board must keep out of. */
  column: Manifold
}

/**
 * Half of `whole` as a piece that slots into a side board, in side A's cast space with the pot's axis at x = 0: the board's
 * top is y = 0. Its base goes on down into the board and narrows at 45° all round. So it prints without supports lying
 * down, its seat prints without them standing up, and wet plaster presses it home. `pot` is the pot in the board,
 * and `clear` the same grown by the `gap` that is left between the two.
 */
export function halfHandle(api: ManifoldApi, whole: Manifold, { stations, length }: HandleSweep, { pot, clear, gap, floor, skin }: { pot: Manifold; clear: Manifold; gap: number; floor: number; skin: number }): HalfHandle {
  const { Manifold } = api
  const { keep, free } = scope()
  const upper = keep(keep(whole.trimByPlane([0, 1, 0], 0)).subtract(clear))
  // Flat on the seam it is widest. Drawn in (x, -z), with y as the height.
  const lying = keep(upper.rotate([90, 0, 0]))
  const outline = keep(keep(lying.slice(0.001)).simplify(0.01))
  const standing = (x: Manifold) => keep(x.rotate([-90, 0, 0]))
  const layer = (section: CrossSection, from: number, to: number) => keep(keep(Manifold.extrude(section, to - from)).translate([0, 0, from]))
  const thin = Math.min(...stations.map((s) => s.halfThick))
  const keel = Math.max(Math.min(CUP_HANDLE.keel, thin - 2, floor - CUP_HANDLE.floor), 0.8)
  /** From an outline at y = 0 down to `deep`, narrowing at 45° all round. */
  const narrowing = (section: CrossSection, deep: number) => {
    const over = deep + 0.5
    const cones = section.toPolygons().flatMap((loop) =>
      loop.map(([x0, y0], i) => {
        const [x1, y1] = loop[(i + 1) % loop.length]
        const square = Math.atan2(y1 - y0, x1 - x0) + Math.PI / 2
        const round = Array.from({ length: 16 }, (_, k): XY => [over * Math.cos(square + (k * Math.PI) / 8), over * Math.sin(square + (k * Math.PI) / 8)])
        return keep(Manifold.hull([[x0, y0, 0], [x1, y1, 0], ...round.flatMap(([dx, dy]): Vec3[] => [[x0 + dx, y0 + dy, -over], [x1 + dx, y1 + dy, -over]])]))
      }),
    )
    return keep(Manifold.difference([layer(section, -deep, 0), ...cones]))
  }
  const base = narrowing(outline, keel)
  const joined = layer(keep(outline.offset(-0.15, 'Round', 2, 16)), -0.1, 0.2)

  const deep = keel + CUP_HANDLE.rest
  const wide = keep(keep(outline.offset(gap * Math.SQRT2, 'Round', 2, 32)).simplify(0.005))
  const mouth = keep(standing(layer(wide, 0, 1)).subtract(pot))
  const seat = keep(standing(narrowing(wide, deep)).add(mouth))

  const { radius, wall, least, straight, gap: spare, grip } = CUP_HANDLE.pegs
  const more = spare * Math.SQRT2
  const pegs = [0.27, 0.73].flatMap((share) => {
    const s = stations.reduce((best, x) => (Math.abs(x.along - share * length) < Math.abs(best.along - share * length) ? x : best))
    const r = Math.min(radius, s.halfThick - keel - wall - more)
    if (r < least) return []
    const top = Math.max(Math.min(straight, 0.6 * s.halfWide - r), 0.3 - keel)
    const [x, z] = s.at
    const diamond = (d: number, y: number): Vec3[] => [[x - d, y, z], [x + d, y, z], [x, y, z - d], [x, y, z + d]]
    const peg = keep(Manifold.hull([...diamond(r, -deep - 0.5), ...diamond(r, top), [x, top + r, z]]))
    const socket = keep(Manifold.hull([...diamond(r + more, -deep - 1), ...diamond(r + more, top + 0.1), [x, top + r + more + 0.1, z]]))
    const middle = (top - deep) / 2
    // It stays in the socket's corner, and is close to 45° underneath: it is tiny.
    const pip = keep(Manifold.hull([-1, 1].flatMap((way): Vec3[] => [[x + way * (r + more + grip), middle - 0.2, z], [x + way * (r + more + grip), middle + 0.2, z], ...[-1.3, 1.3].flatMap((up): Vec3[] => [[x + way * (r - 1.3), middle - 1, z + up], [x + way * (r - 1.3), middle + 1, z + up]])])))
    return [{ peg: keep(peg.add(pip)), socket }]
  })
  const made = {
    piece: Manifold.difference([keep(Manifold.union([upper, standing(base), standing(joined)])), ...pegs.map((p) => p.socket)]),
    seat: seat.translate([0, 0, 0]),
    pegs: pegs.length > 0 ? Manifold.union(pegs.map((p) => p.peg)) : null,
    column: standing(layer(keep(outline.offset(skin, 'Round', 2, 32)), -floor - 2, 1)).translate([0, 0, 0]),
  }
  free()
  return made
}

// --- Checks ----------------------------------------------------------------------------------------------------------

export interface HandleCheck {
  /** The most room between the handle and the pot, fired mm. */
  room: number
  /** The clay wall that it casts solid with, fired mm. */
  solidAt: number
  /** It goes back up on the way to its upper join, so air can't get out of it. */
  trapsAir: boolean
  /** Part of it was above the rim or below the foot, and is cut off. */
  cut: 'rim' | 'foot' | null
  /** It meets the pot in the middle as well as at its joins. */
  touches: boolean
  /** A bend is tighter than it is thick. */
  creased: boolean
}

/** The heights of the handle's edges, wherever it is outside the pot, fired mm. */
const heightsOf = (sweep: ReturnType<typeof sweepHandle>, table: ProfileTable) => handleEdges(sweep).flat().filter(([x, z]) => x > radiusAt(table, Math.min(Math.max(z, 0), table.height)) - 0.05).map(([, z]) => z)
/** How low on the pot the handle reaches, fired mm. */
export const handleFoot = (pot: Pick<PotDesign, 'points' | 'handle'>) => Math.min(...heightsOf(sweepHandle(pot), buildProfile(pot.points)))

/** What can go wrong with the handle as it is drawn, whether or not it is on. */
export function checkHandle(pot: Pick<PotDesign, 'points' | 'handle'>): HandleCheck {
  const sweep = sweepHandle(pot)
  const { stations, length } = sweep
  const table = buildProfile(pot.points)
  const edge = (s: Station, side: 1 | -1): XY => [s.at[0] + side * s.out[0] * s.halfThick, s.at[1] + side * s.out[1] * s.halfThick]
  const between = stations.filter((s) => s.along >= 0 && s.along <= length)
  const heights = heightsOf(sweep, table)
  const [low, high] = [Math.min(...heights), Math.max(...heights)]
  const gapAt = (s: Station) => {
    const [x, z] = edge(s, -1)
    return x - radiusAt(table, z)
  }
  // Air at a place along its top gets out if it can rise all the way to the wall, at one join or the other.
  const tops = between.map((s) => Math.max(edge(s, 1)[1], edge(s, -1)[1]))
  const lowestSoFar = (zs: number[]) => zs.reduce<number[]>((all, z) => [...all, Math.min(z, all[all.length - 1] ?? Infinity)], [])
  const [fromLower, fromUpper] = [lowestSoFar(tops), lowestSoFar([...tops].reverse()).reverse()]
  const trapsAir = tops.some((z, i) => z > Math.max(fromLower[i], fromUpper[i]) + 0.5)
  const clearOfJoins = between.filter((s) => s.along > pot.handle.bottomFlare + length * 0.2 && s.along < length * 0.8 - pot.handle.topFlare)
  return {
    room: Math.max(0, ...between.map(gapAt)),
    solidAt: Math.max(...[0, 0.25, 0.5, 0.75, 1].map((u) => handleSizeAt(pot.handle, u)).map(({ width, thickness }) => Math.min(width, thickness) / 2)),
    trapsAir,
    cut: high > table.height + 0.3 ? 'rim' : low < -0.3 ? 'foot' : null,
    touches: clearOfJoins.some((s) => gapAt(s) < 1),
    creased: between.some((s, i) => i > 0 && folds(between[i - 1], s)),
  }
}
