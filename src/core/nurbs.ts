/**
 * Minimal NURBS curve evaluation (clamped, uniform knots) for 2D profiles.
 * Points use x = radius, y = height.
 */
export interface WeightedPoint {
  x: number
  y: number
  w: number
}

/** Clamped uniform knot vector for n control points of degree p. */
export function clampedKnots(n: number, p: number): number[] {
  const knots: number[] = []
  const inner = n - p - 1
  for (let i = 0; i <= p; i++) knots.push(0)
  for (let i = 1; i <= inner; i++) knots.push(i / (inner + 1))
  for (let i = 0; i <= p; i++) knots.push(1)
  return knots
}

function findSpan(last: number, p: number, u: number, U: number[]): number {
  if (u >= U[last + 1]) return last
  if (u <= U[p]) return p
  let lo = p
  let hi = last + 1
  let mid = (lo + hi) >> 1
  while (u < U[mid] || u >= U[mid + 1]) {
    if (u < U[mid]) hi = mid
    else lo = mid
    mid = (lo + hi) >> 1
  }
  return mid
}

/** Evaluate a NURBS curve at parameter u ∈ [0, 1] using de Boor's algorithm. */
export function evalNurbs(pts: WeightedPoint[], p: number, U: number[], u: number): [number, number] {
  const k = findSpan(pts.length - 1, p, u, U)
  const d: [number, number, number][] = []
  for (let j = 0; j <= p; j++) {
    const P = pts[j + k - p]
    d.push([P.x * P.w, P.y * P.w, P.w])
  }
  for (let r = 1; r <= p; r++) {
    for (let j = p; j >= r; j--) {
      const i = j + k - p
      const denom = U[i + p - r + 1] - U[i]
      const a = denom === 0 ? 0 : (u - U[i]) / denom
      const A = d[j - 1]
      const B = d[j]
      d[j] = [(1 - a) * A[0] + a * B[0], (1 - a) * A[1] + a * B[1], (1 - a) * A[2] + a * B[2]]
    }
  }
  const [X, Y, W] = d[p]
  return [X / W, Y / W]
}

/** Sample a curve (degree min(3, n-1)) into `samples` points. */
export function sampleNurbs(pts: WeightedPoint[], samples: number): [number, number][] {
  if (pts.length === 0) return []
  if (pts.length === 1) return [[pts[0].x, pts[0].y]]
  const p = Math.min(3, pts.length - 1)
  const U = clampedKnots(pts.length, p)
  const out: [number, number][] = []
  for (let i = 0; i <= samples; i++) out.push(evalNurbs(pts, p, U, i / samples))
  return out
}
