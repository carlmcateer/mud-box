import type { MouldResult } from './types'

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
/** Bands a mould needs: near the top, the middle and the bottom. */
export const BAND_COUNT = 3

/** Rubber bands to hold a mould's sides together, mm. Null for a one-piece mould, which needs none. */
export interface Bands {
  /** Round the outside of the closed mould. */
  around: number
  /** Across the band at rest, lying in a circle: the best size, and the range that works. To the nearest 5 mm. */
  diameter: number
  range: [number, number]
}

export function rubberBands(result: Pick<MouldResult, 'parts'>): Bands | null {
  const sides = result.parts.filter((p) => p.name.startsWith('side-'))
  if (!sides.length) return null
  const points: [number, number][] = []
  for (const { plaster } of sides) for (let i = 0; i < plaster.positions.length; i += 3) points.push([plaster.positions[i], plaster.positions[i + 1]])
  const loop = hull(points)
  const around = loop.reduce((sum, [x, y], i) => sum + Math.hypot(loop[(i + 1) % loop.length][0] - x, loop[(i + 1) % loop.length][1] - y), 0)
  const across = (stretch: number) => Math.round(around / stretch / Math.PI / 5) * 5
  return { around, diameter: across(STRETCH.best), range: [across(STRETCH.most), across(STRETCH.least)] }
}
