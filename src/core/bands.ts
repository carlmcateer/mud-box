import type { MeshArrays, MouldResult } from './types'

/** The convex outline of some points, anticlockwise. */
export function hull(points: [number, number][]): [number, number][] {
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

/** How far a band should stretch, as a multiple of its resting size: enough to hold tight, well short of snapping. */
const STRETCH = { least: 1.5, best: 1.75, most: 2 }

/** Where a mesh crosses the upright plane at this y: points (x, z). */
function slice({ positions: p, indices }: MeshArrays, y: number): [number, number][] {
  const out: [number, number][] = []
  for (let i = 0; i < indices.length; i += 3)
    for (let k = 0; k < 3; k++) {
      const [a, b] = [indices[i + k] * 3, indices[i + ((k + 1) % 3)] * 3]
      const [u, v] = [p[a + 1] - y, p[b + 1] - y]
      if (u > 0 === v > 0) continue
      const w = u / (u - v)
      out.push([p[a] + (p[b] - p[a]) * w, p[a + 2] + (p[b + 2] - p[a + 2]) * w])
    }
  return out
}

/** How wide a band is, about, mm: what it needs beside the opening. */
const BAND_WIDTH = 10
/**
 * A two-part mould's bands go over the top and under the bottom, `out` mm each side of the axis, clear of the opening.
 * `loop` is the way round, (x, z) in cup space. Null for any other mould.
 */
export function bandsOver(result: Pick<MouldResult, 'parts'>): { out: number; loop: [number, number][] } | null {
  const top = result.parts.find((p) => p.name === 'top-half')?.plaster.positions
  if (!top) return null
  let high = -Infinity
  for (let i = 2; i < top.length; i += 3) high = Math.max(high, top[i])
  // The flat top: a ring from the opening out to the bevel.
  let [opening, edge] = [Infinity, 0]
  for (let i = 0; i < top.length; i += 3) if (top[i + 2] > high - 0.01) {
    opening = Math.min(opening, Math.hypot(top[i], top[i + 1]))
    edge = Math.max(edge, top[i + 1])
  }
  const out = opening + Math.min(BAND_WIDTH, (edge - opening) / 2)
  return { out, loop: hull(result.parts.flatMap((p) => slice(p.plaster, out + 0.013))) }
}

/** Rubber bands to hold a mould together, mm. Null for a one-piece mould, which needs none. */
export interface Bands {
  /** Three round the sides, near the top, the middle and the bottom; or two over a top and a bottom half. */
  count: number
  /** Round the outside of the closed mould, the way the bands go. */
  around: number
  /** Across the band at rest, lying in a circle: the best size, and the range that works. To the nearest 5 mm. */
  diameter: number
  range: [number, number]
}

export function rubberBands(result: Pick<MouldResult, 'parts'>): Bands | null {
  const sides = result.parts.filter((p) => p.name.startsWith('side-'))
  const over = bandsOver(result)
  if (!sides.length && !over) return null
  const loop = over ? over.loop : hull(sides.flatMap(({ plaster: { positions: p } }) => Array.from({ length: p.length / 3 }, (_, i): [number, number] => [p[i * 3], p[i * 3 + 1]])))
  const around = loop.reduce((sum, [x, y], i) => sum + Math.hypot(loop[(i + 1) % loop.length][0] - x, loop[(i + 1) % loop.length][1] - y), 0)
  const across = (stretch: number) => Math.round(around / stretch / Math.PI / 5) * 5
  return { count: over ? 2 : 3, around, diameter: across(STRETCH.best), range: [across(STRETCH.most), across(STRETCH.least)] }
}
