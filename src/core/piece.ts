import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castPot, castScale } from './pot'
import { REVOLVE_SEGMENTS } from './shape'
import type { Profile } from './shape'
import type { MeshArrays, Project } from './types'
import { wallSolid, type Wall } from './wall'

/** Wall thickness of the pot in the preview, fired mm. It only changes the picture: real slip decides it by time. */
export const PIECE_WALL = { default: 5, min: 1, max: 15 }

/** Radius of the rim's edges in the preview, fired mm, as if they had been sponged round. It only changes the picture too. */
export const PIECE_RIM = { default: 2, min: 0, max: 6 }
const RIM_STEPS = 10

/** The wall with its top edge rounded inwards by `r`, following whatever texture runs up to the rim. */
function roundRim(wall: Wall, r: number): Wall {
  const top = wall.plain[wall.plain.length - 1][1]
  const start = top - r
  const arc = Array.from({ length: RIM_STEPS + 1 }, (_, i) => {
    const angle = (i / RIM_STEPS) * (Math.PI / 2)
    return { z: start + r * Math.sin(angle), by: r * (1 - Math.cos(angle)) }
  })
  if (!wall.textured) return { ...wall, plain: [...wall.plain.filter(([, z]) => z < start - 1e-6), ...arc.map(({ z, by }): [number, number] => [radiusAtHeight(wall.plain, z) - by, z])] }
  const { around: n, points: p } = wall
  const heights = Array.from({ length: wall.rows }, (_, row) => p[row * n * 3 + 2])
  const kept = heights.filter((z) => z < start - 1e-6).length
  const points = new Float64Array((kept + arc.length) * n * 3)
  points.set(p.subarray(0, kept * n * 3))
  arc.forEach(({ z, by }, i) => {
    let row = Math.max(1, kept)
    while (row < wall.rows - 1 && heights[row] < z) row++
    const u = Math.min(1, Math.max(0, (z - heights[row - 1]) / (heights[row] - heights[row - 1] || 1)))
    for (let k = 0; k < n; k++) {
      const [a, b] = [((row - 1) * n + k) * 3, (row * n + k) * 3]
      const [x, y] = [p[a] + (p[b] - p[a]) * u, p[a + 1] + (p[b + 1] - p[a + 1]) * u]
      const keep = 1 - by / Math.hypot(x, y)
      points.set([x * keep, y * keep, z], ((kept + i) * n + k) * 3)
    }
  })
  return { ...wall, rows: kept + arc.length, points }
}

/** The largest radius of an outline at a height. */
function radiusAtHeight(outline: Profile, z: number): number {
  let widest = 0
  outline.forEach(([r1, z1], i) => {
    if (i === 0) return
    const [r0, z0] = outline[i - 1]
    if ((z0 - z) * (z1 - z) <= 1e-12) widest = Math.max(widest, Math.abs(z1 - z0) < 1e-9 ? Math.max(r0, r1) : r0 + ((r1 - r0) * (z - z0)) / (z1 - z0))
  })
  return widest
}

/**
 * The pot as it comes out of the mould: hollow, open at the rim, in cast mm. The inside is smooth, `wallThickness` (fired
 * mm) in from the deepest part of the texture and up from the foot. A wall too thick to leave a hollow gives a solid pot.
 * The rim's edges are rounded by `rimRadius`, or by half the wall if that is less.
 */
export function finishedPiece(api: ManifoldApi, project: Project, wallThickness: number, rimRadius = 0, detail = 1): MeshArrays {
  const { wall, recess } = castPot(project, detail)
  const t = wallThickness * castScale(project.shrinkagePercent)
  const top = wall.inner[wall.inner.length - 1]
  // Just under half the wall, so a sliver of flat is left between the two edges.
  const r = Math.min(rimRadius * castScale(project.shrinkagePercent), t * 0.49, top[0] * 0.4, top[1] * 0.2)
  const rounded = r > 0.05
  // The outline carries on up past the rim, so that the hollow opens there at full width.
  const right = [...recess, ...wall.inner, [top[0], top[1] + 3 * t]].filter(([r]) => r > 1e-6)
  const free: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T) => {
    free.push(x)
    return x
  }
  try {
    const outline = keep(new api.CrossSection([[...right, ...[...right].reverse().map(([r, z]) => [-r, z])] as [number, number][]]))
    const inside = keep(outline.offset(-t, 'Round', 2, 64))
    let pot: Manifold = keep(wallSolid(api, rounded ? roundRim(wall, r) : wall, recess))
    if (!inside.isEmpty()) {
      const hollow = [keep(api.Manifold.revolve(inside, REVOLVE_SEGMENTS))]
      if (rounded) {
        const ring = inside.toPolygons().reduce((a, b) => (b.length > a.length ? b : a))
        const closed = [...ring, ring[0]] as Profile
        const flare = Array.from({ length: RIM_STEPS + 1 }, (_, i): [number, number] => {
          const angle = (i / RIM_STEPS) * (Math.PI / 2)
          const z = top[1] - r + r * Math.sin(angle)
          return [radiusAtHeight(closed, z) + r * (1 - Math.cos(angle)), z]
        })
        const outward = keep(new api.CrossSection([[[0, top[1] - r], ...flare, [flare[RIM_STEPS][0], top[1] + 1], [0, top[1] + 1]]] as [number, number][][]))
        hollow.push(keep(api.Manifold.revolve(outward, REVOLVE_SEGMENTS)))
      }
      pot = keep(api.Manifold.difference([pot, ...hollow]))
    }
    return toArrays(pot)
  } finally {
    for (const x of free) x.delete()
  }
}
