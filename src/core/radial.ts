import type { MeshArrays } from './types'

/** A mesh measured out from the axis: `around` angles, starting at +x, at each height. */
export interface Radial {
  heights: number[]
  around: number
  /** Out to where you first leave the solid: the pot's body, without a handle. 0 where nothing was hit. */
  first: Float64Array
  /** Out to the furthest surface, handle and all. */
  last: Float64Array
  /** Which way a handle points, radians from +x, or null without one. */
  handle: number | null
}

/** Two hits closer than this are one: a line that runs through the edge two triangles share. */
const SAME = 1e-3

/** Slices a mesh at each height and measures along lines out from the axis. With `nearest`, `first` is simply the first surface met, way in or out. */
export function measureRadially({ positions: p, indices }: MeshArrays, heights: number[], around: number, nearest = false): Radial {
  const [first, last] = [new Float64Array(heights.length * around), new Float64Array(heights.length * around)]
  const hits: number[][] = Array.from({ length: heights.length * around }, () => [])
  const step = (2 * Math.PI) / around
  const line = (row: number, [ax, ay]: number[], [bx, by]: number[]) => {
    let from = Math.atan2(ay, ax)
    let span = Math.atan2(by, bx) - from
    if (span > Math.PI) span -= 2 * Math.PI
    if (span < -Math.PI) span += 2 * Math.PI
    if (span < 0) [from, span] = [from + span, -span]
    const [ex, ey] = [bx - ax, by - ay]
    for (let k = Math.ceil(from / step - 1e-9); k * step <= from + span + 1e-9; k++) {
      const [dx, dy] = [Math.cos(k * step), Math.sin(k * step)]
      const across = dx * ey - dy * ex
      if (Math.abs(across) < 1e-12) continue
      const r = (ax * ey - ay * ex) / across
      if (r > 0) hits[row * around + (((k % around) + around) % around)].push(r)
    }
  }
  // Rows in order of height, so that each triangle finds its own.
  const lowest = (z: number) => {
    let [lo, hi] = [0, heights.length]
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (heights[mid] < z) lo = mid + 1
      else hi = mid
    }
    return lo
  }
  for (let t = 0; t < indices.length; t += 3) {
    const v = [0, 1, 2].map((k) => [p[indices[t + k] * 3], p[indices[t + k] * 3 + 1], p[indices[t + k] * 3 + 2]])
    const [low, high] = [Math.min(v[0][2], v[1][2], v[2][2]), Math.max(v[0][2], v[1][2], v[2][2])]
    for (let row = lowest(low); row < heights.length && heights[row] <= high; row++) {
      const z = heights[row]
      const cut: number[][] = []
      for (let k = 0; k < 3; k++) {
        const [a, b] = [v[k], v[(k + 1) % 3]]
        // A corner exactly at this height counts as above it, so a slice never comes apart there.
        if (a[2] >= z === b[2] >= z) continue
        const u = (z - a[2]) / (b[2] - a[2])
        cut.push([a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u])
      }
      if (cut.length === 2) line(row, cut[0], cut[1])
    }
  }
  const apart = hits.map((found) => found.sort((a, b) => a - b).filter((r, k) => k === 0 || r - found[k - 1] > SAME))
  if (nearest) {
    apart.forEach((r, i) => ([first[i], last[i]] = [r[0] ?? 0, r[r.length - 1] ?? 0]))
    return { heights, around, first, last, handle: null }
  }
  heights.forEach((_, row) => {
    const mine = apart.slice(row * around, (row + 1) * around)
    // Whether the axis is inside the solid at this height. A line that only grazes an edge counts wrongly, so most of them decide.
    const inside = mine.filter((r) => r.length % 2 === 1).length * 2 > mine.length
    mine.forEach((r, k) => {
      if (r.length === 0) return
      // From inside the solid the first hit is the way out. From a hollow it is the way in.
      first[row * around + k] = r[inside ? 0 : Math.min(1, r.length - 1)]
      last[row * around + k] = r[r.length - 1]
    })
    // A gap most of the way round is a groove under the foot. The pot's side is outside it.
    if (mine.filter((_, k) => last[row * around + k] - first[row * around + k] > GAP).length > 0.6 * around) mine.forEach((_, k) => (first[row * around + k] = last[row * around + k]))
  })
  return { heights, around, first, last, handle: bridgeHandle(first, last, around) }
}

/** A gap behind something this wide, mm, makes it a handle. */
const GAP = 1
/** How much further round than its loop a handle may spread where it joins the wall, degrees. */
const JOIN = 15

/**
 * Where a handle joins the wall there is no gap behind it, so the way out of the solid is through the handle. Its loop
 * shows which way it points; there, the wall carries on straight from one side of the handle to the other.
 */
function bridgeHandle(first: Float64Array, last: Float64Array, around: number): number | null {
  const behind = Array.from({ length: around }, () => false)
  first.forEach((r, i) => (behind[i % around] ||= last[i] - r > GAP))
  if (!behind.includes(true)) return null
  const [x, y] = behind.reduce(([x, y], is, k) => (is ? [x + Math.cos((2 * Math.PI * k) / around), y + Math.sin((2 * Math.PI * k) / around)] : [x, y]), [0, 0])
  const points = Math.atan2(y, x)
  const spread = Math.ceil((JOIN * around) / 360)
  const handle = behind.map((_, k) => Array.from({ length: 2 * spread + 1 }, (_, j) => behind[(k + j - spread + around) % around]).includes(true))
  // Loops all the way round leave no wall to go by.
  if (!handle.includes(false)) return points
  for (let k = 0; k < around; k++) {
    if (!handle[k] || handle[(k + around - 1) % around]) continue
    let width = 1
    while (handle[(k + width) % around]) width++
    for (let row = 0; row < first.length; row += around) {
      const [a, b] = [first[row + ((k + around - 1) % around)], first[row + ((k + width) % around)]]
      if (a === 0 || b === 0) continue
      for (let j = 0; j < width; j++) {
        const i = row + ((k + j) % around)
        first[i] = Math.min(first[i], a + ((b - a) * (j + 1)) / (width + 1))
      }
    }
  }
  return points
}

/** Fills places where nothing was hit from their neighbours round the pot, then from the rows next to them. Gives back how many rows were empty. */
export function fillGaps(radii: Float64Array, around: number): number {
  const rows = radii.length / around
  const full: boolean[] = []
  for (let row = 0; row < rows; row++) {
    const known = Array.from({ length: around }, (_, k) => k).filter((k) => radii[row * around + k] > 0)
    full.push(known.length > 0)
    if (known.length === 0 || known.length === around) continue
    known.forEach((k, i) => {
      const next = known[(i + 1) % known.length]
      const gap = (next - k + around) % around || around
      const [a, b] = [radii[row * around + k], radii[row * around + next]]
      for (let j = 1; j < gap; j++) radii[row * around + ((k + j) % around)] = a + ((b - a) * j) / gap
    })
  }
  const empty = full.filter((x) => !x).length
  if (empty === rows) return empty
  full.forEach((ok, row) => {
    if (ok) return
    let by = 1
    while (!full[row - by] && !full[row + by]) by++
    const from = full[row - by] ? row - by : row + by
    radii.copyWithin(row * around, from * around, (from + 1) * around)
  })
  return empty
}
