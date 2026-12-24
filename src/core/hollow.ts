import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import type { Vec3 } from './casting'
import { HOLLOW, SEAL } from './defaults'
import { REVOLVE_SEGMENTS, type Profile } from './shape'

/** Height between rows of the hollow's profile, mm. */
const STEP = 0.5
/** The most its inside narrows on the way up as it prints, a little inside 45°. */
const LEAN = 0.98

/** Where the finger holes go: across from the axis, and along it. */
export interface Grips {
  gap: number
  bar: number
  hole: [number, number]
  along: [number, number]
}

/** How far a cross-section, drawn on both sides of the axis, reaches at each height. Where it steps, the least of the two. */
function reachOf(section: CrossSection, heights: number[]): number[] {
  const loops = section.toPolygons()
  const at = (z: number) => {
    let r = 0
    for (const loop of loops)
      loop.forEach(([x0, z0], i) => {
        const [x1, z1] = loop[(i + 1) % loop.length]
        if (z0 > z !== z1 > z) r = Math.max(r, x0 + ((x1 - x0) * (z - z0)) / (z1 - z0))
      })
    return r
  }
  return heights.map((z) => Math.min(at(z - 0.01), at(z), at(z + 0.01)))
}

/** Drops the rows that lie on a line between their neighbours, so the solid has fewer faces. */
function tidy(rows: Profile): Profile {
  const kept: Profile = [rows[0]]
  let from = 0
  for (let i = 2; i < rows.length; i++) {
    const [[r0, z0], [r1, z1]] = [rows[from], rows[i]]
    if (rows.slice(from + 1, i).every(([r, z]) => Math.abs(r - (r0 + ((r1 - r0) * (z - z0)) / (z1 - z0))) < 0.02)) continue
    from = i - 1
    kept.push(rows[from])
  }
  return [...kept, rows[rows.length - 1]]
}

/**
 * Where two bars down the middle of the back leave room for finger holes behind them: the longest place where the hollow
 * is wide enough, nearest the middle. Null if the pot is too narrow for a finger.
 */
export function gripsFor(heights: number[], radii: number[]): Grips | null {
  const [low, high] = [heights[0] + HOLLOW.ends, heights[heights.length - 1] - HOLLOW.ends]
  for (const least of HOLLOW.finger.least)
    for (let long = HOLLOW.finger.length; long >= HOLLOW.finger.shortest; long -= 5)
      for (const { gap, bar } of HOLLOW.grips) {
        let best: { room: number; from: number } | null = null
        for (let from = low; from + long <= high + 1e-6; from += 2) {
          const room = Math.min(...radii.filter((_, i) => heights[i] >= from && heights[i] <= from + long)) - gap / 2 - bar - 1
          const off = (at: number) => Math.abs(at + long / 2 - (low + high) / 2)
          if (room >= least && (!best || off(from) < off(best.from))) best = { room, from }
        }
        if (best) return { gap, bar, hole: [gap / 2 + bar, gap / 2 + bar + Math.min(best.room, HOLLOW.finger.width)], along: [best.from, best.from + long] }
      }
  return null
}

/**
 * What to cut out of a side board to leave its pot as a shell `shell` thick that bends, all in cast space: the pot's axis
 * is z, and the board's top y = 0. The inside follows the pot, but never closes in faster than 45° on the way up from the
 * rim, which it prints standing on. The plate stays right across its back but for a gap down the middle, with a raised
 * bar on each side and finger holes behind them: squeezed together, they draw the shell in from the plaster. Shallow
 * notches along the inside of the shell let it bend. They stop short of its ends, where the bead's groove is.
 * `profile` is the pot's inside edge, running on past both ends. `slope` is how far up the parting faces rise.
 */
export function hollowOut(api: ManifoldApi, { profile, shell, zMin, zMax, floor, slope }: { profile: Profile; shell: number; zMin: number; zMax: number; floor: number; slope: number }): { cut: Manifold; grips: Grips | null } {
  const { Manifold, CrossSection } = api
  const held: { delete(): void }[] = []
  const tmp = <T extends { delete(): void }>(x: T): T => (held.push(x), x)
  const count = Math.ceil((zMax - zMin + 2) / STEP)
  const heights = Array.from({ length: count + 1 }, (_, i) => zMin - 1 + ((zMax - zMin + 2) * i) / count)
  const section = tmp(new CrossSection([[...profile, ...[...profile].reverse().map(([r, z]): [number, number] => [-r, z])]]))
  const leaning = (radii: number[]) => radii.reduce<number[]>((out, r, i) => [...out, i === 0 ? r : Math.min(r, out[i - 1] + LEAN * (heights[i] - heights[i - 1]))], [])
  const inside = (skin: number) => leaning(reachOf(tmp(section.offset(-skin, 'Round', 2, 64)), heights))
  // Thicker at both ends, for the bead's groove, and back to the shell at 45°.
  const rims = inside(Math.max(shell, 2 * SEAL.in))
  const radii = inside(shell).map((r, i) => Math.min(r, rims[i] + LEAN * Math.max(0, Math.min(heights[i] - zMin, zMax - heights[i]) - SEAL.along)))
  /** Turned about the axis, in as many pieces as there are stretches wide enough to be worth hollowing. */
  const turned = (rs: number[]) => {
    const runs: Profile[] = []
    rs.forEach((r, i) => {
      if (r < HOLLOW.narrowest) return
      if (i === 0 || rs[i - 1] < HOLLOW.narrowest) runs.push([])
      runs[runs.length - 1].push([r, heights[i]])
    })
    return runs.filter((run) => run.length > 1).map((run) => {
      const rows = tidy(run)
      return tmp(Manifold.revolve(tmp(new CrossSection([[[0, rows[0][1]], ...rows, [0, rows[rows.length - 1][1]]]])), REVOLVE_SEGMENTS))
    })
  }
  const box = (a: Vec3, b: Vec3) => tmp(tmp(Manifold.cube([b[0] - a[0], b[1] - a[1], b[2] - a[2]])).translate(a))
  const far = 500
  const above = box([-far, 0, zMin - 2], [far, far, zMax + 2])
  const core = turned(radii).map((x) => tmp(x.intersect(above)))

  const { depth, width, clear } = HOLLOW.notch
  // Each notch deepens from nothing at both ends, at 45°.
  const deeper = inside(shell - Math.min(depth, shell - HOLLOW.notch.leaves)).map((r, i) => Math.min(r, radii[i] + LEAN * Math.max(0, Math.min(heights[i] - zMin - clear, zMax - clear - heights[i]))))
  const open = Math.PI / 2 - slope
  const angles = slope > 0 ? [0, 0.6, -0.6] : [0, 1 / 3, -1 / 3, 2 / 3, -2 / 3]
  const deep = tmp(Manifold.union(turned(deeper)))
  const notches = angles.map((a) => tmp(deep.intersect(tmp(box([-width / 2, 0, zMin - 1], [width / 2, far, zMax + 1]).rotate([0, 0, (a * open * 180) / Math.PI])))))

  const grips = gripsFor(heights, radii)
  const { gap, bar } = grips ?? HOLLOW.grips[HOLLOW.grips.length - 1]
  const [g, ease] = [gap / 2, HOLLOW.ease]
  const bars = [1, -1].map((side) => {
    const [top, e] = [HOLLOW.rise, 2.5]
    const ring = (z: number) => ([[g, -1], [g, top - e], [g + e, top], [g + bar - e, top], [g + bar, top - e], [g + bar, -1]] as const).map(([x, y]): Vec3 => [side * x, y, z])
    return tmp(Manifold.hull([...ring(zMin - 3), ...ring(zMax + 3)]))
  })
  const cuts = [tmp(Manifold.difference([tmp(Manifold.union([...core, ...notches])), ...bars])), box([-g, -floor - 1, zMin - 2], [g, 0.5, zMax + 2])]
  if (grips) {
    const [z0, z1] = grips.along
    const [y0, y1] = [-floor - 1, -floor + ease]
    /** An outline in (x, z) pointed at both ends, so it closes at 45° as it prints, and wider at the back. */
    const flared = (outline: (more: number) => [number, number][], y: number) => {
      const at = (more: number, h: number) => outline(more).map(([x, z]): Vec3 => [x, h, z])
      return [tmp(Manifold.hull([...at(0, y0), ...at(0, y)])), tmp(Manifold.hull([...at(ease + 1, y0), ...at(0, y1)]))]
    }
    for (const side of [1, -1]) {
      const [a, b] = grips.hole
      const hole = (more: number): [number, number][] => {
        const [x0, x1] = [a - more, b + more]
        const half = (x1 - x0) / 2
        const mid = side * (x0 + half)
        return [[mid, z0 - more], [side * x1, z0 - more + half], [side * x1, z1 + more - half], [mid, z1 + more], [side * x0, z1 + more - half], [side * x0, z0 - more + half]]
      }
      cuts.push(...flared(hole, 0.5))
    }
    const lip = (more: number): [number, number][] => [[-g, z0], [g, z0], [g + more, z0 + more], [g + more, z1 - more], [g, z1], [-g, z1], [-g - more, z1 - more], [-g - more, z0 + more]]
    cuts.push(flared(lip, y1)[1])
  }
  const cut = Manifold.union(cuts)
  held.forEach((x) => x.delete())
  return { cut, grips }
}
