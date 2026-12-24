/** The Profile view's guides: where each one is, and what the pointer snaps to. Fired mm. */
import type { ControlPoint, Guide } from './types'

/** Where a guide lies: level at a height, upright at a distance from the axis, or leaning through a place. */
export type GuideLine = { id: string } & ({ kind: 'height'; y: number } | { kind: 'radius'; x: number } | { kind: 'angle'; x: number; y: number; dx: number; dy: number })

/** The edges of the pot that guides are measured from. */
export interface GuideRefs {
  foot: number
  rim: number
  height: number
}
export const guideRefs = (points: ControlPoint[]): GuideRefs => ({ foot: points[0].radius, rim: points[points.length - 1].radius, height: points[points.length - 1].height })

export const MAX_GUIDES = 40
/** What each kind can be measured from, besides another guide of its kind. */
export const GUIDE_FROM: Record<Guide['kind'], string[]> = { height: ['base', 'rim'], radius: ['base', 'foot', 'rim'], angle: ['foot', 'rim'] }

const edge = (g: Pick<Guide, 'kind' | 'from'>, refs: GuideRefs) =>
  g.kind === 'height' ? (g.from === 'rim' ? refs.height : 0) : g.from === 'rim' ? refs.rim : g.from === 'foot' ? refs.foot : 0

/** The guide this one is measured from, if any. */
const parentOf = (g: Guide, guides: Guide[]) => (GUIDE_FROM[g.kind].includes(g.from) ? undefined : guides.find((o) => o.id === g.from && o.kind === g.kind))

/** This guide and the ones it is measured from, in order. Stops at a loop. */
function chain(g: Guide, guides: Guide[]): Guide[] {
  const out = [g]
  for (let next = parentOf(g, guides); next && !out.includes(next); next = parentOf(next, guides)) out.push(next)
  return out
}

/** Where a level or upright guide is, from the table or the axis; an angled one, along the table line. */
export function guidePosition(g: Guide, guides: Guide[], refs: GuideRefs): number {
  const all = chain(g, guides)
  return edge(all[all.length - 1], refs) + all.reduce((sum, o) => sum + o.distance, 0)
}

export function guideLine(g: Guide, guides: Guide[], refs: GuideRefs): GuideLine {
  const at = guidePosition(g, guides, refs)
  if (g.kind === 'height') return { id: g.id, kind: 'height', y: at }
  if (g.kind === 'radius') return { id: g.id, kind: 'radius', x: at }
  const lean = (g.degrees * Math.PI) / 180
  return { id: g.id, kind: 'angle', x: at, y: g.from === 'rim' ? refs.height : 0, dx: Math.sin(lean), dy: Math.cos(lean) }
}

/** Whether a guide moves with an edge of the pot. */
export const followsEdge = (g: Guide, guides: Guide[], edges: string[]) => edges.includes(chain(g, guides).at(-1)!.from)

/** Measures a guide from something else without moving it. */
export function measureFrom(g: Guide, from: string, guides: Guide[], refs: GuideRefs): Guide {
  const moved = { ...g, from }
  // Never from a guide that is itself measured from this one.
  if (chain({ ...moved, distance: 0 }, guides).slice(1).some((o) => o.id === g.id)) return g
  if (g.kind === 'angle') return { ...moved, distance: 0 }
  return { ...moved, distance: guidePosition(g, guides, refs) - guidePosition({ ...moved, distance: 0 }, guides, refs) }
}

/** The guides without one of them. Any measured from it stay where they are. */
export function withoutGuide(id: string, guides: Guide[], refs: GuideRefs): Guide[] {
  return guides.filter((g) => g.id !== id).map((g) => (g.from === id ? measureFrom(g, 'base', guides, refs) : g))
}

// --- Snapping ------------------------------------------------------------------------------------------------------

export interface SnapTo {
  /** How near counts, mm. */
  near: number
  /** Grid spacing, or 0 for none. */
  grid: number
  guides: GuideLine[]
  /** Points to line up with, level or upright. */
  points: [number, number][]
}
/** Why a place was chosen: a line to show, through the point it lines up with. */
export type SnapHint = { axis: 'x' | 'y'; at: number; from: [number, number] } | { guide: string }
export interface Snapped {
  x: number
  y: number
  hints: SnapHint[]
}

interface Choice {
  at: number
  hint: SnapHint | null
  /** Guides hold more firmly than points, and points than the grid. */
  firm: boolean
}

/** The best place near (x, y): guides first, then level with or above another point, then the grid. */
export function snapPlace(x: number, y: number, to: SnapTo): Snapped {
  const pick = (v: number, lines: { at: number; id: string }[], along: 0 | 1): Choice => {
    const closest = <T extends { at: number }>(list: T[]) => list.filter((l) => Math.abs(l.at - v) <= to.near).sort((a, b) => Math.abs(a.at - v) - Math.abs(b.at - v))[0]
    const guide = closest(lines)
    if (guide) return { at: guide.at, hint: { guide: guide.id }, firm: true }
    const point = closest(to.points.map((p) => ({ at: p[along], from: p })))
    if (point) return { at: point.at, hint: { axis: along === 0 ? 'x' : 'y', at: point.at, from: point.from }, firm: true }
    return { at: to.grid > 0 ? Math.round(v / to.grid) * to.grid : v, hint: null, firm: false }
  }
  const across = pick(x, to.guides.flatMap((g) => (g.kind === 'radius' ? [{ at: g.x, id: g.id }] : [])), 0)
  const up = pick(y, to.guides.flatMap((g) => (g.kind === 'height' ? [{ at: g.y, id: g.id }] : [])), 1)
  const plain = { x: across.at, y: up.at, hints: [across.hint, up.hint].filter((h) => h !== null) }

  // A leaning guide: where it crosses what was found, or the nearest place on it.
  let best: { x: number; y: number; id: string; off: number; dx: number; dy: number; gx: number; gy: number } | null = null
  for (const g of to.guides) {
    if (g.kind !== 'angle') continue
    const t = (x - g.x) * g.dx + (y - g.y) * g.dy
    const [px, py] = [g.x + t * g.dx, g.y + t * g.dy]
    const off = Math.hypot(px - x, py - y)
    if (off <= to.near && (!best || off < best.off)) best = { x: px, y: py, id: g.id, off, dx: g.dx, dy: g.dy, gx: g.x, gy: g.y }
  }
  if (!best) return plain
  const onIt = { guide: best.id }
  const atHeight = Math.abs(best.dy) > 1e-6 ? best.gx + ((up.at - best.gy) * best.dx) / best.dy : null
  const atRadius = Math.abs(best.dx) > 1e-6 ? best.gy + ((across.at - best.gx) * best.dy) / best.dx : null
  if (up.firm && atHeight !== null && Math.abs(atHeight - x) <= to.near * 2) return { x: atHeight, y: up.at, hints: [onIt, up.hint!] }
  if (across.firm && atRadius !== null && Math.abs(atRadius - y) <= to.near * 2) return { x: across.at, y: atRadius, hints: [onIt, across.hint!] }
  // Heights on the grid still count along the line.
  if (atHeight !== null && Math.abs(atHeight - x) <= to.near * 2) return { x: atHeight, y: up.at, hints: [onIt] }
  return { x: best.x, y: best.y, hints: [onIt] }
}

/** The places where guides cross a curve. */
export function crossings(curve: [number, number][], guides: GuideLine[]): { x: number; y: number; guide: string }[] {
  const out: { x: number; y: number; guide: string }[] = []
  for (const g of guides) {
    const side = ([x, y]: [number, number]) => (g.kind === 'height' ? y - g.y : g.kind === 'radius' ? x - g.x : (x - g.x) * g.dy - (y - g.y) * g.dx)
    for (let i = 1; i < curve.length; i++) {
      const [a, b] = [side(curve[i - 1]), side(curve[i])]
      if (a === b || a * b > 0 || (a === 0 && i > 1)) continue
      const t = a / (a - b)
      out.push({ x: curve[i - 1][0] + t * (curve[i][0] - curve[i - 1][0]), y: curve[i - 1][1] + t * (curve[i][1] - curve[i - 1][1]), guide: g.id })
    }
  }
  return out
}
