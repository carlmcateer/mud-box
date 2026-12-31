// Adapted from Mud Wire (src/ui/ProfileEditor.tsx there).
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent, type ReactElement } from 'react'
import { handleOf, headingOn, insertNode, isEnd, moveNodes, nearestOn, pullStretch, sampleCurve, scaleHandles, scaleNodes, setHandle, setKind, splitStretch, stretches, type CurveNode, type Side } from '../core/curve'
import { canCastHandle, handleEdges, sweepHandle } from '../core/cupHandle'
import { sideCount } from '../core/defaults'
import { crossings, followsEdge, guideLine, guidePosition, guideRefs, snapPlace, type GuideLine, type SnapHint } from '../core/guides'
import { builtTexture, castScale, firedOutline, fitFootRing, fixedBoxOutline, hasBase, hasSeam, mostSeam, nodesOf, restOf, seamOf, type CurveId } from '../core/pot'
import { catches, clampSeam } from '../core/seam'
import { edgeWeight, goesInward, goesOutward, gradientWeight, textureReach, textureWeight, viewAngle } from '../core/textures'
import type { Attractor, Guide, PointKind } from '../core/types'
import { useStore } from '../state/store'
import { AttractorShape, type Part } from './AttractorShape'
import { DraftingBar, guideLabel, Mini, PickBar } from './DrawBar'
import { niceStep, Rulers } from './Rulers'
import { fitTo, RULER, useDrawingView } from './useDrawingView'

/** The foot ring's curve and points, apart from the outline's. */
const RING_COLOR = '#0d9488'
/** The same for the centre line of the cup's handle. */
const HANDLE_COLOR = '#8b5cf6'
const GUIDE_COLOR = '#c026d3'
/** The gumball's arrows, as in Mud Wire: out from the axis, and up. */
const OUT_COLOR = '#e5484d'
const UP_COLOR = '#3e63dd'

const tenth = (v: number) => Math.round(v * 10) / 10
const isMac = typeof navigator !== 'undefined' && /Mac|iPhone|iPad/.test(navigator.platform)
type XY = [number, number]
const CURVES: CurveId[] = ['outline', 'ring', 'handle']

/** What a drag is doing. Points are always moved from where they were when it began, so nothing adds up. */
type Gesture =
  | { do: 'move'; curve: CurveId; from: CurveNode[]; picks: number[]; lead: XY; only: 'x' | 'y' | null; click?: () => void }
  | { do: 'scale'; curve: CurveId; from: CurveNode[]; picks: number[]; about: XY; axis: 'x' | 'y' }
  | { do: 'handle'; curve: CurveId; from: CurveNode[]; i: number; side: Side }
  /** The radius of a corner, by how far the pointer is from it, less `spare` px. */
  | { do: 'corner'; curve: CurveId; from: CurveNode[]; i: number; spare: number; click?: () => void }
  | { do: 'fullness'; curve: CurveId; from: CurveNode[]; i: number; click?: () => void }
  | { do: 'bend'; curve: CurveId; from: CurveNode[]; i: number; t: number }
  | { do: 'box'; add: boolean }
  | { do: 'pan' }
  | { do: 'guide'; id: string; from: Guide }
  | { do: 'seam'; from: number }
  | { do: 'new-guide'; kind: 'height' | 'radius' }
  | { do: 'attractor'; part: Part; from: Attractor }

/** What a drag shows as it goes: a reading by the pointer, what it snapped to, or the box. */
interface Live {
  label?: { at: XY; text: string }
  hints?: SnapHint[]
  box?: { x0: number; y0: number; x1: number; y1: number }
}

/** The pot from the side, cut through its axis, in fired mm. The points on the right shape it. */
export function ProfileEditor() {
  const project = useStore((s) => s.project)
  const { picked, pickedCurve, pickedStretch, pickedGuide, selectedAttractor, drafting } = useStore()
  const { pick, pickStretch, pickGuide, clearPicks, editCurve, deletePicked, addGuide, setGuide, removeGuide, selectAttractor, setAttractor, setSeamHeight } = useStore.getState()
  const { mouldType, potSource, pot, imported, shape, taperedCup, shrinkagePercent, mould, seamHeight, guides } = project
  const drawn = potSource === 'profile'
  const base = hasBase(project)
  const texture = useMemo(() => builtTexture(pot.texture, mouldType, base), [pot.texture, mouldType, base])
  const attractors = drawn ? texture.attractors : []
  const outline = useMemo(() => firedOutline({ mouldType, potSource, pot, imported, shape, taperedCup }), [mouldType, potSource, pot, imported, shape, taperedCup])
  const scale = castScale(shrinkagePercent)
  const foot = outline.curve[0][0]
  /** How high the seam of a two-part mould or the top of a base is, where it goes back to, and the highest it may go. */
  const [seam, rest, highest] = useMemo(() => (hasSeam(project) ? [seamOf(project), restOf(project), mostSeam(project)] : [null, 0, Infinity]), [project])
  const twoPart = mouldType === 'two-part'
  /** The curves as nodes, and how their rounded corners came out. */
  const nodes = useMemo(() => ({ outline: drawn ? nodesOf(pot, 'outline') : [], ring: drawn && pot.footRing.enabled ? nodesOf(pot, 'ring') : [], handle: drawn && pot.handle.enabled ? nodesOf(pot, 'handle') : [] }), [drawn, pot])
  const corners = useMemo(() => ({ outline: outline.corners ?? new Map(), ring: nodes.ring.length > 1 ? sampleCurve(nodes.ring).corners : new Map(), handle: nodes.handle.length > 1 ? sampleCurve(nodes.handle).corners : new Map() }), [outline, nodes])
  /** The handle as thick as it will be: its outside edge, then its inside one. */
  const grip = useMemo((): XY[][] => {
    if (nodes.handle.length < 2) return []
    return handleEdges(sweepHandle(pot))
  }, [pot, nodes])
  const gripReach = Math.max(0, ...grip.flat().map(([x]) => x))
  const reach = drawn ? textureReach(texture, outline.maxRadius, sideCount(mouldType)) : 0
  /** The hollow as it will be made. */
  const ring = useMemo(() => (drawn && outline.rises ? fitFootRing({ ...pot, texture }, outline, sideCount(mouldType)) : null), [drawn, pot, texture, outline, mouldType])
  const hollow = ring?.curve ?? []
  const fixedBox = fixedBoxOutline(mouldType, mould.footStyle === 'seam' && !base ? { ...mould, footStyle: 'inset' } : mould, outline.height * scale, (seam ?? 0) * scale)
  const refs = drawn ? guideRefs(pot.points) : { foot, rim: outline.curve[outline.curve.length - 1][0], height: outline.height }
  const lines = drafting.guidesShown ? guides.map((g) => ({ g, line: guideLine(g, guides, refs) })) : []

  const svgRef = useRef<SVGSVGElement>(null)
  const bar = useRef<HTMLDivElement>(null)
  const markers = { x: useRef<HTMLElement>(null), y: useRef<HTMLElement>(null) }
  const gesture = useRef<{ g: Gesture; x: number; y: number; clientX: number; clientY: number; lastX: number; lastY: number; moved: boolean } | null>(null)
  const [live, setLive] = useState<Live | null>(null)
  /** Where a right-click opened the options, px from the view's corner. */
  const [menu, setMenu] = useState<{ px: number; py: number; x: number; y: number; t: number } | null>(null)
  /** An arrow of the gumball that was clicked, waiting for a distance. */
  const [typing, setTyping] = useState<'x' | 'y' | null>(null)
  const [typeGuide, setTypeGuide] = useState(false)
  const space = useRef(false)
  const touches = useRef(new Map<number, XY>())

  // Room for the pot, its size in the mould, every handle, and a fixed box.
  const ends = attractors.flatMap((a) => [[a.distanceFromAxis, a.height], ...(a.kind === 'plane' ? [[a.secondDistanceFromAxis, a.secondHeight]] : [])])
  const top = Math.max(outline.height * scale, fixedBox?.top ?? 0, ...nodes.outline.map((p) => p.y), ...ends.map(([, z]) => z), 10)
  const below = Math.max(0, -(fixedBox?.bottom ?? 0), ...ends.map(([, z]) => -z))
  const side = Math.max((outline.maxRadius + reach) * scale, fixedBox?.halfWidth ?? 0, ...nodes.outline.map((p) => p.x), ...ends.map(([x]) => Math.abs(x)), 10)
  // A fixed box moves over for a handle, and a handle reaches further on its own side.
  const casts = grip.length > 0 && canCastHandle(mouldType)
  const boxShift = fixedBox && casts ? Math.max(0, gripReach - outline.maxRadius) * scale / 2 : 0
  const right = Math.max(side, gripReach * scale, (fixedBox?.halfWidth ?? 0) + boxShift)
  const pad = Math.max(top + below, side + right) * 0.05
  const view = useDrawingView(svgRef, (size) => fitTo({ x: -side - pad, y: -top - pad, w: side + right + 2 * pad, h: top + below + 2 * pad }, size), gesture.current !== null)
  const { box, size, px } = view
  const ringTop = Math.max(0, ...nodes.ring.map((p) => p.y))

  const toPot = (e: { clientX: number; clientY: number }): XY => {
    const r = svgRef.current!.getBoundingClientRect()
    return [box.x + (e.clientX - r.left) * px, -(box.y + (e.clientY - r.top) * px)]
  }
  const inFrame = (e: { clientX: number; clientY: number }): XY => {
    const r = svgRef.current!.getBoundingClientRect()
    return [e.clientX - r.left, e.clientY - r.top]
  }
  const toFrame = ([x, y]: XY): XY => [(x - box.x) / px, (-y - box.y) / px]

  // --- Snapping ----------------------------------------------------------------------------------------------------

  /** A place as near as the pointer can set it: to 0.1 mm, or finer when zoomed in. */
  const fine = (v: number) => (px < 0.03 ? Math.round(v * 100) / 100 : tenth(v))
  /** Snaps a place, unless ⌘ or Ctrl is held. `moving` are the picks of a curve that go with it. */
  const snapped = (at: XY, e: { metaKey: boolean; ctrlKey: boolean }, moving?: { curve: CurveId; picks: number[] }, options: { grid?: boolean; except?: string; also?: XY[] } = {}) => {
    if (e.metaKey || e.ctrlKey) return { x: fine(at[0]), y: fine(at[1]), hints: [] as SnapHint[] }
    const last = nodes.outline.length - 1
    // A guide measured from an edge that is moving would run away from it.
    const edges = moving?.curve === 'outline' ? [...(moving.picks.includes(0) ? ['foot'] : []), ...(moving.picks.includes(last) ? ['rim'] : [])] : []
    const s = snapPlace(at[0], at[1], {
      near: 7 * px,
      grid: drafting.grid && options.grid !== false ? drafting.gridSize : 0,
      guides: lines.filter(({ g }) => g.id !== options.except && !followsEdge(g, guides, edges)).map(({ line }) => line),
      points: drafting.align ? [...CURVES.flatMap((c) => nodes[c].flatMap((n, i): XY[] => (moving?.curve === c && moving.picks.includes(i) ? [] : [[n.x, n.y]]))), ...(options.also ?? [])] : [],
    })
    // Not on anything: no finer than the pointer can be placed.
    const free = (v: number, was: number) => (v === was ? fine(v) : v)
    return { x: free(s.x, at[0]), y: free(s.y, at[1]), hints: s.hints }
  }

  // --- Dragging ----------------------------------------------------------------------------------------------------

  const begin = (e: PointerEvent<Element>, g: Gesture) => {
    e.stopPropagation()
    svgRef.current!.setPointerCapture(e.pointerId)
    const [x, y] = toPot(e)
    gesture.current = { g, x, y, clientX: e.clientX, clientY: e.clientY, lastX: e.clientX, lastY: e.clientY, moved: false }
    setLive({})
  }
  /** True for a press that should do something here: not the right button, a two-finger touch or a view being moved. */
  const takes = (e: PointerEvent<Element>) => {
    // Leave any number field first: that keeps what was typed, and Delete then removes the point.
    if (document.activeElement instanceof HTMLElement) document.activeElement.blur()
    setMenu(null)
    setTyping(null)
    setTypeGuide(false)
    if (e.pointerType === 'touch') {
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      if (touches.current.size > 1) {
        begin(e, { do: 'pan' })
        return false
      }
    }
    if (e.button === 1 || (e.button === 0 && space.current)) {
      e.preventDefault()
      begin(e, { do: 'pan' })
      return false
    }
    return e.button === 0 && !(isMac && e.ctrlKey)
  }

  const pointDown = (e: PointerEvent<Element>, curve: CurveId, i: number) => {
    if (!takes(e)) return
    const from = nodes[curve]
    if (e.altKey) {
      pick(curve, [i])
      const next: Record<PointKind, PointKind> = { sharp: 'rounded', rounded: 'smooth', smooth: 'sharp' }
      const click = () => !isEnd(from, i) && editCurve(curve, (n) => setKind(n, [i], next[n[i].kind]))
      return begin(e, from[i].kind === 'smooth' || isEnd(from, i) ? { do: 'fullness', curve, from, i, click } : { do: 'corner', curve, from, i, spare: 0, click })
    }
    const mine = pickedCurve === curve ? picked : []
    const has = mine.includes(i)
    const picks = has ? mine : e.shiftKey ? [...mine, i] : [i]
    if (!has) pick(curve, picks)
    begin(e, { do: 'move', curve, from, picks, lead: [from[i].x, from[i].y], only: null, click: () => has && pick(curve, e.shiftKey ? mine.filter((k) => k !== i) : [i]) })
  }

  const setLabel = (at: XY, text: string, hints: SnapHint[] = []) => setLive({ label: { at, text }, hints })
  const reading = (x: number, y: number) => `R ${+x.toFixed(2)} · Z ${+y.toFixed(2)}`

  const cornerAt = (from: CurveNode[], i: number) => {
    const s = stretches(from)
    const [a, b] = [headingOn(s[i - 1], 1), headingOn(s[i], 0)]
    const [bx, by] = [b[0] - a[0], b[1] - a[1]]
    const l = Math.hypot(bx, by)
    // The way into the corner, half way between its two sides.
    return { turn: Math.min(2 * Math.asin(Math.min(l / 2, 1)), 2.97), into: (l < 1e-3 ? [0, 0] : [bx / l, by / l]) as XY }
  }

  const drag = (e: PointerEvent<Element>) => {
    const now = gesture.current
    if (!now) return
    if (touches.current.has(e.pointerId)) {
      const before = [...touches.current.values()]
      touches.current.set(e.pointerId, [e.clientX, e.clientY])
      const after = [...touches.current.values()]
      if (before.length === 2) {
        const [mid, gap] = [(t: XY[]): XY => [(t[0][0] + t[1][0]) / 2, (t[0][1] + t[1][1]) / 2], (t: XY[]) => Math.hypot(t[0][0] - t[1][0], t[0][1] - t[1][1])]
        view.panBy(mid(after)[0] - mid(before)[0], mid(after)[1] - mid(before)[1])
        const [cx, cy] = inFrame({ clientX: mid(after)[0], clientY: mid(after)[1] })
        view.zoomAt(cx, cy, gap(before) / Math.max(gap(after), 1))
        return
      }
    }
    if (!now.moved && Math.hypot(e.clientX - now.clientX, e.clientY - now.clientY) < 3) return
    now.moved = true
    const { g } = now
    const at = toPot(e)
    let [dx, dy] = [at[0] - now.x, at[1] - now.y]
    switch (g.do) {
      case 'pan':
        view.panBy(e.clientX - now.lastX, e.clientY - now.lastY)
        ;[now.lastX, now.lastY] = [e.clientX, e.clientY]
        return
      case 'move': {
        // The handle's ends only slide on the wall.
        const onWall = g.curve === 'handle' && g.picks.every((i) => isEnd(g.from, i))
        const only = onWall ? 'y' : g.only ?? (e.shiftKey ? (Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y') : null)
        if (only === 'x') dy = 0
        if (only === 'y') dx = 0
        const s = snapped([g.lead[0] + dx, g.lead[1] + dy], e, g)
        ;[dx, dy] = [only === 'y' ? 0 : s.x - g.lead[0], only === 'x' ? 0 : s.y - g.lead[1]]
        editCurve(g.curve, () => moveNodes(g.from, g.picks, dx, dy))
        const placed = onWall && g.picks.length === 1 ? nodesOf(useStore.getState().project.pot, 'handle')[g.picks[0]] : null
        const to: XY = placed ? [placed.x, placed.y] : [g.lead[0] + dx, Math.max(0, g.lead[1] + dy)]
        // Only what it can still move towards counts.
        const hints = s.hints.filter((h) => !only || 'guide' in h || h.axis === only)
        return setLabel(to, g.picks.length > 1 ? `${dx < 0 ? '−' : '+'}${+Math.abs(dx).toFixed(2)} out · ${dy < 0 ? '−' : '+'}${+Math.abs(dy).toFixed(2)} up` : reading(...to), hints)
      }
      case 'scale': {
        const k = Math.max(0.05, 1 + (g.axis === 'x' ? e.clientX - now.clientX : now.clientY - e.clientY) / 150)
        editCurve(g.curve, () => scaleNodes(g.from, g.picks, g.axis === 'x' || e.shiftKey ? k : 1, g.axis === 'y' || e.shiftKey ? k : 1, g.about))
        return setLabel(at, `${Math.round(k * 100)}%`)
      }
      case 'handle': {
        const n = g.from[g.i]
        let to = snapped(at, e, undefined, { grid: false, also: [[n.x, n.y]] })
        if (e.shiftKey) to = Math.abs(at[0] - n.x) > Math.abs(at[1] - n.y) ? { ...to, y: n.y } : { ...to, x: n.x }
        editCurve(g.curve, () => setHandle(g.from, g.i, g.side, [to.x - n.x, to.y - n.y]))
        const lean = (Math.atan2(to.x - n.x, to.y - n.y) * 180) / Math.PI
        return setLabel([to.x, to.y], `${+Math.hypot(to.x - n.x, to.y - n.y).toFixed(1)} mm · ${Math.round(lean)}°`, to.hints)
      }
      case 'corner': {
        const n = g.from[g.i]
        const { turn, into } = cornerAt(g.from, g.i)
        if (turn < 0.02) return setLabel([n.x, n.y], 'No corner here yet')
        const far = g.spare > 0 ? (at[0] - n.x) * into[0] + (at[1] - n.y) * into[1] : Math.hypot(at[0] - n.x, at[1] - n.y)
        const wanted = Math.max(0, far - g.spare * px) / Math.tan(turn / 2)
        const step = e.metaKey || e.ctrlKey ? 0.1 : 0.5
        const with_ = (cornerRadius: number) => g.from.map((q, k): CurveNode => (k === g.i ? { ...q, kind: 'rounded', cornerRadius } : q))
        // No bigger than fits, so it doesn't run on out of sight.
        const fits = sampleCurve(with_(200)).corners.get(g.i)?.radius ?? 200
        const radius = Math.min(Math.round(wanted / step) * step, Math.floor(fits * 10) / 10, 200)
        editCurve(g.curve, () => (radius < 0.05 ? setKind(g.from, [g.i], 'sharp') : with_(radius)))
        return setLabel([n.x, n.y], radius < 0.05 ? 'Sharp' : `Corner ${+radius.toFixed(1)} mm`)
      }
      case 'fullness': {
        const k = Math.min(Math.max(Math.exp((e.clientX - now.clientX - (e.clientY - now.clientY)) / 140), 0.1), 4)
        editCurve(g.curve, () => scaleHandles(g.from, g.i, k))
        return setLabel([g.from[g.i].x, g.from[g.i].y], `Fullness ${Math.round(k * 100)}%`)
      }
      case 'bend':
        editCurve(g.curve, () => pullStretch(g.from, g.i, g.t, dx, dy))
        return setLabel(at, 'Bend')
      case 'box':
        return setLive({ box: { x0: now.x, y0: now.y, x1: at[0], y1: at[1] } })
      case 'new-guide': {
        // It starts once it has left the ruler.
        const [fx, fy] = inFrame(e)
        if (g.kind === 'height' ? fy < RULER.top : fx < RULER.left) return
        const id = addGuide({ kind: g.kind, from: 'base', distance: g.kind === 'height' ? tenth(at[1]) : tenth(Math.max(0, at[0])), degrees: 0, asDiameter: false })
        if (!id) return
        useStore.getState().setDrafting({ guidesShown: true })
        now.g = { do: 'guide', id, from: useStore.getState().project.guides.find((o) => o.id === id)! }
        return
      }
      case 'guide': {
        const { from } = g
        const s = snapped(at, e, undefined, { except: g.id })
        if (from.kind === 'angle') {
          const lean = Math.tan((from.degrees * Math.PI) / 180)
          return setGuide(g.id, { distance: tenth(from.distance + dx - dy * lean) })
        }
        const origin = guidePosition({ ...from, distance: 0 }, guides, refs)
        const to = from.kind === 'height' ? s.y : s.x
        setGuide(g.id, { distance: Math.round((to - origin) * 1000) / 1000 })
        return setLive({ hints: s.hints.filter((h) => !('guide' in h) && h.axis === (from.kind === 'height' ? 'y' : 'x')) })
      }
      case 'seam': {
        const s = snapped([outline.maxRadius, g.from + dy], e, undefined, { also: [[outline.maxRadius, rest]] })
        const to = clampSeam(s.y, outline.height, highest)
        setSeamHeight(to)
        // Held short of an end, it isn't on what it snapped to.
        const hints = to === s.y ? s.hints.filter((h) => 'guide' in h ? lines.some(({ line }) => line.id === h.guide && line.kind === 'height') : h.axis === 'y') : []
        return setLabel([Math.max(at[0], box.x + 60 * px), to], `Seam ${+to.toFixed(2)} mm`, hints)
      }
      case 'attractor': {
        const { part, from } = g
        const first = { distanceFromAxis: tenth(from.distanceFromAxis + dx), height: tenth(from.height + dy) }
        const second = { secondDistanceFromAxis: tenth(from.secondDistanceFromAxis + dx), secondHeight: tenth(from.secondHeight + dy) }
        return setAttractor(from.id, part === 'first' ? first : part === 'second' ? second : { ...first, ...second })
      }
    }
  }

  const drop = (e: PointerEvent<Element>, finished = true) => {
    touches.current.delete(e.pointerId)
    const now = gesture.current
    gesture.current = null
    setLive(null)
    if (!now || !finished) return
    const { g } = now
    if (!now.moved) {
      if ('click' in g) g.click?.()
      if (g.do === 'move' && g.only) setTyping(g.only)
      if (g.do === 'box' && !g.add) clearPicks()
      return
    }
    if (g.do === 'guide') {
      // Back onto its ruler: gone.
      const [fx, fy] = inFrame(e)
      if (g.from.kind === 'radius' ? fx < RULER.left : fy < RULER.top) removeGuide(g.id)
    }
    if (g.do === 'box') {
      const [x, y] = toPot(e)
      const inside = (c: CurveId) => nodes[c].flatMap((n, i) => (n.x >= Math.min(x, now.x) && n.x <= Math.max(x, now.x) && n.y >= Math.min(y, now.y) && n.y <= Math.max(y, now.y) ? [i] : []))
      // One curve at a time: the outline, unless only the ring's points are in the box, or more of the handle's.
      const add = g.add && picked.length > 0
      const counts = { outline: inside('outline').length, ring: inside('ring').length, handle: inside('handle').length }
      const curve = add ? pickedCurve : counts.handle > Math.max(counts.outline, counts.ring) ? 'handle' : counts.outline > 0 ? 'outline' : 'ring'
      pick(curve, [...(add ? picked : []), ...inside(curve)])
    }
  }

  // --- Clicks and keys ---------------------------------------------------------------------------------------------

  /** Which curve a place is nearer to, and where on it. */
  const nearest = ([x, y]: XY) => {
    const wall = { curve: 'outline' as CurveId, ...nearestOn(nodes.outline, x, y) }
    const grips = nodes.handle.length < 2 ? null : { curve: 'handle' as CurveId, ...nearestOn(nodes.handle, x, y) }
    const o = grips && grips.distance < wall.distance ? grips : wall
    if (nodes.ring.length < 2) return o
    const r = { curve: 'ring' as CurveId, ...nearestOn(nodes.ring, x, y) }
    return x < foot && r.distance < o.distance ? r : o
  }
  const nearNode = ([x, y]: XY, within: number) => {
    let best: { curve: CurveId; i: number; d: number } | null = null
    for (const curve of CURVES) nodes[curve].forEach((n, i) => { const d = Math.hypot(n.x - x, n.y - y); if (d < within && (!best || d < best.d)) best = { curve, i, d } })
    return best as { curve: CurveId; i: number; d: number } | null
  }

  const addAt = (e: { clientX: number; clientY: number; metaKey: boolean; ctrlKey: boolean }) => {
    const [x, y] = toPot(e)
    // On the seam, away from the pot's outline: it follows the shape again.
    if (seam !== null && Math.abs(y - seam) < 6 * px && (!drawn || nearest([Math.abs(x), y]).distance > 10 * px)) return setSeamHeight(null)
    if (!drawn || nearNode([x, y], 12 * px)) return
    const at: XY = [Math.abs(x), y]
    const n = nearest(at)
    if (n.distance <= 10 * px) {
      // On the line: exactly where a guide crosses it, or at a height on the grid, if that is close.
      const curve = stretches(nodes[n.curve]).flatMap((s) => Array.from({ length: 41 }, (_, i): XY => { const t = i / 40, u = 1 - t; return [0, 1].map((k) => u * u * u * s[0][k] + 3 * u * u * t * s[1][k] + 3 * u * t * t * s[2][k] + t * t * t * s[3][k]) as XY }))
      const level = (id: string, height: number): GuideLine => ({ id, kind: 'height', y: height })
      const closest = (to: GuideLine[], within: number) => crossings(curve, to).map((c) => ({ ...c, d: Math.hypot(c.x - at[0], c.y - at[1]) })).filter((c) => c.d <= within).sort((a, b) => a.d - b.d)[0]
      const free = e.metaKey || e.ctrlKey
      const found = free ? undefined : (closest(lines.map((l) => l.line), 12 * px) ?? (drafting.grid ? closest([level('grid', Math.round(n.y / drafting.gridSize) * drafting.gridSize)], Math.max(10 * px, drafting.gridSize)) : undefined))
      const place = found ? nearestOn(nodes[n.curve], found.x, found.y) : n
      if (place.t <= 1e-3 || place.t >= 1 - 1e-3) return
      return editCurve(n.curve, (list) => splitStretch(list, place.stretch, place.t), [place.stretch + 1])
    }
    if (y <= 0) return
    const s = snapped(at, e)
    const added = insertNode(nodes[n.curve], s.x, s.y)
    editCurve(n.curve, () => added.nodes, [added.at])
  }

  const openMenu = (e: { clientX: number; clientY: number; preventDefault: () => void }) => {
    e.preventDefault()
    if (!drawn) return
    const at = toPot(e)
    const node = nearNode(at, 14 * px)
    const n = nearest(at)
    const across = (l: GuideLine) => (l.kind === 'height' ? Math.abs(at[1] - l.y) : l.kind === 'radius' ? Math.abs(at[0] - l.x) : Math.abs((at[0] - l.x) * l.dy - (at[1] - l.y) * l.dx))
    const guide = lines.find(({ line }) => across(line) < 7 * px)
    if (node) (pickedCurve === node.curve && picked.includes(node.i)) || pick(node.curve, [node.i])
    else if (n.distance < 9 * px) pickStretch(n.curve, n.stretch)
    else if (guide) pickGuide(guide.g.id)
    else clearPicks()
    const [fx, fy] = inFrame(e)
    setMenu({ px: fx, py: fy, x: at[0], y: at[1], t: n.t })
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null
      if (el?.closest?.('input, textarea, select, dialog, [role="dialog"]')) return
      const s = useStore.getState()
      if (e.key === ' ' && !el?.closest?.('button, a, summary')) {
        e.preventDefault()
        space.current = true
        return
      }
      if (gesture.current) return
      if ((e.key === 'Delete' || e.key === 'Backspace') && (s.picked.length > 0 || s.pickedGuide !== null || s.selectedAttractor !== null)) {
        e.preventDefault()
        deletePicked()
      }
      if (e.key === 'Escape') {
        setMenu(null)
        setTyping(null)
        clearPicks()
      }
      if ((e.metaKey || e.ctrlKey) && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'a' && nodes.outline.length > 0) {
        e.preventDefault()
        const curve = nodes[s.pickedCurve].length > 0 && (s.picked.length > 0 || s.pickedStretch !== null) ? s.pickedCurve : 'outline'
        pick(curve, nodes[curve].map((_, i) => i))
      }
      const way = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]
      if (way && s.picked.length > 0 && !e.metaKey && !e.ctrlKey && !el?.closest?.('[role="tab"], [role="radio"]')) {
        e.preventDefault()
        const by = e.shiftKey ? 5 : 0.5
        editCurve(s.pickedCurve, (n) => moveNodes(n, s.picked, way[0] * by, way[1] * by))
      }
    }
    const onUp = (e: KeyboardEvent) => {
      if (e.key === ' ') space.current = false
    }
    window.addEventListener('keydown', onKey)
    window.addEventListener('keyup', onUp)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('keyup', onUp)
    }
  }, [nodes, editCurve, deletePicked, clearPicks, pick])

  // --- Drawing -----------------------------------------------------------------------------------------------------

  const grid = useMemo(() => {
    const out: ReactElement[] = []
    const { x, y, w, h } = box
    // The grid you snap to, as long as its lines aren't too close to see.
    const least = 7 * px
    const small = drafting.grid && drafting.gridSize >= least ? drafting.gridSize : 0
    const big = Math.max(niceStep(55 * px), small)
    for (const [step, opacity] of [...(small > 0 && small < big ? [[small, 0.45]] : []), [big, 1]]) {
      const d: string[] = []
      for (let i = Math.ceil(x / step); i * step <= x + w; i++) d.push(`M${i * step},${y}V${y + h}`)
      for (let i = Math.ceil(y / step); i * step <= y + h; i++) d.push(`M${x},${i * step}H${x + w}`)
      out.push(<path key={step} d={d.join('')} fill="none" className="stroke-line" opacity={opacity} vectorEffect="non-scaling-stroke" />)
    }
    return out
  }, [box.x, box.y, box.w, box.h, px, drafting.grid, drafting.gridSize])

  const line = (sign: number, k = 1) => `M${outline.curve.map(([r, z]) => `${sign * r * k},${-z * k}`).join('L')}`
  const around = (k: number, extra: (z: number) => number = () => 0) => {
    const wall = outline.curve.map(([r, z]): [number, number] => [(r + extra(z)) * k, -z * k])
    return `M${[...wall, ...wall.map(([r, y]): [number, number] => [-r, y]).reverse()].map((p) => p.join(',')).join('L')}Z`
  }
  /** The most the texture stands out at a height, anywhere round the pot. */
  const most = (z: number) => (reach > 0 && goesOutward(texture.type) ? reach * edgeWeight(texture, z, outline.height) * gradientWeight(texture, z, outline.height) : 0)
  const band = useMemo(() => {
    if (reach === 0) return ''
    const size = { height: outline.height, circumference: 0, sides: sideCount(mouldType) }
    const here = outline.curve.map(([radius, height]) => reach * textureWeight(texture, { angle: viewAngle(0), height, radius }, size))
    const out = outline.curve.map(([r, z], i) => `${goesOutward(texture.type) ? r + here[i] : r},${-z}`)
    const back = outline.curve.map(([r, z], i) => `${Math.max(goesInward(texture.type) ? r - here[i] : r, 0)},${-z}`).reverse()
    return `M${[...out, ...back].join('L')}Z`
  }, [outline, texture, reach, mouldType])
  /** Where the wall holds on: it leans in, for a one-piece mould, or goes the wrong way below or above the seam. */
  const leansIn = useMemo(
    () => (seam !== null ? [...catches(outline.curve, seam).bottom, ...(twoPart ? catches(outline.curve, seam).top : [])].map(([a, b]) => `M${a[0]},${-a[1]}L${b[0]},${-b[1]}`).join('') : mouldType === 'one-piece' ? outline.curve.flatMap(([r, z], i, all) => (i > 0 && r < all[i - 1][0] - 1e-6 ? [`M${all[i - 1][0]},${-all[i - 1][1]}L${r},${-z}`] : [])).join('') : ''),
    [outline, mouldType, seam, twoPart],
  )
  /** Right along the curve and across its flat middle. */
  const ringLine = (sign: number) => `M${hollow.map(([r, z]) => `${sign * r},${-z}`).join('L')}`
  const mine = nodes[pickedCurve]
  const picks = picked.filter((i) => mine[i])
  const colorOf = (curve: CurveId) => (curve === 'ring' ? RING_COLOR : curve === 'handle' ? HANDLE_COLOR : 'var(--accent)')
  const busy = live !== null

  /** The middle of what is picked, where the gumball sits. */
  const pivot: XY | null = useMemo(() => {
    if (picks.length === 0) return null
    const [xs, ys] = [picks.map((i) => mine[i].x), picks.map((i) => mine[i].y)]
    return [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2]
  }, [picks, mine])

  /** Handles to drag: for one point, on each side that is a curve. */
  const single = picks.length === 1 ? picks[0] : null
  const handles = single === null ? [] : (['in', 'out'] as const).flatMap((side) => {
    const n = mine[single]
    const next = side === 'out' ? single : single - 1
    if (next < 0 || next >= mine.length - 1 || mine[next].straight || (n.kind === 'rounded' && !isEnd(mine, single))) return []
    const other = mine[side === 'out' ? single + 1 : single - 1]
    // Between two corners there is only a line, unless a handle has bent it.
    const bent = n.handleIn || n.handleOut || other.handleIn || other.handleOut || [single, single + (side === 'out' ? 1 : -1)].some((k) => mine[k].kind === 'smooth' && !isEnd(mine, k))
    const h = bent ? handleOf(mine, single, side) : null
    return h ? [{ side, at: [n.x + h[0], n.y + h[1]] as XY, set: !!(side === 'in' ? n.handleIn : n.handleOut) }] : []
  })
  /** The round handle inside a picked corner. */
  const inside = (() => {
    if (single === null || isEnd(mine, single) || mine[single].kind === 'smooth') return null
    const { turn, into } = cornerAt(mine, single)
    if (turn < 0.05) return null
    const far = (corners[pickedCurve].get(single)?.reach ?? 0) + 20 * px
    return [mine[single].x + into[0] * far, mine[single].y + into[1] * far] as XY
  })()

  const guideColor = (id: string) => (id === pickedGuide || live?.hints?.some((h) => 'guide' in h && h.guide === id) ? 1 : 0.6)
  const [leftEdge, topEdge] = [box.x + RULER.left * px, box.y + RULER.top * px]

  // The bar sits beside what is picked, or at a right-click, and always inside the view.
  useLayoutEffect(() => {
    const el = bar.current
    if (!el) return
    let [x, y]: XY = [0, 0]
    const [w, h] = [el.offsetWidth, el.offsetHeight]
    let seen = true
    if (menu) [x, y] = [menu.px + 6, menu.py + 6]
    else {
      const guide = lines.find(({ g }) => g.id === pickedGuide)?.line
      let at: XY[] = picks.map((i) => [mine[i].x, mine[i].y])
      if (pickedStretch !== null && mine[pickedStretch + 1]) {
        const s = stretches(mine)[pickedStretch]
        at = [[(s[0][0] + 3 * s[1][0] + 3 * s[2][0] + s[3][0]) / 8, (s[0][1] + 3 * s[1][1] + 3 * s[2][1] + s[3][1]) / 8]]
      }
      if (guide) at = [guide.kind === 'height' ? [box.x + box.w * 0.3, guide.y] : guide.kind === 'radius' ? [guide.x, -(box.y + box.h * 0.25)] : [guide.x, guide.y]]
      if (at.length === 0) return
      const spots = at.map(toFrame)
      const bottom = Math.max(...spots.map((s) => s[1]))
      // Zoomed in somewhere else, it would only be in the way.
      seen = !!guide || spots.some((s) => s[0] > RULER.left && s[0] < size.w && s[1] > RULER.top && s[1] < size.h)
      const right = Math.max(...spots.map((s) => s[0]))
      const middle = (Math.min(...spots.map((s) => s[1])) + bottom) / 2
      if (guide || pickedStretch !== null) [x, y] = [right + 14, bottom + 24]
      // Beside the gumball, where there is nothing but the background; under it if the view is too narrow.
      else if (right + 104 + w < size.w - 8) [x, y] = [right + 104, middle - h / 2]
      else {
        ;[x, y] = [right - w / 2, bottom + 34]
        if (y + h > size.h - 48) y = Math.min(...spots.map((s) => s[1])) - h - 90
      }
    }
    x = Math.min(Math.max(x, RULER.left + 6), Math.max(size.w - w - 8, RULER.left + 6))
    y = Math.min(Math.max(y, RULER.top + 6), Math.max(size.h - h - 48, RULER.top + 6))
    el.style.visibility = seen ? 'visible' : 'hidden'
    el.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px)`
  })

  const near = ([x, y]: XY, dx = 0, dy = 0) => `translate(${x + dx * px} ${-y + dy * px}) scale(${px})`

  return (
    <div
      className="relative h-full w-full overflow-hidden"
      onPointerMove={(e) => {
        // Straight to the page: redrawing the pot for every move of the pointer would be a waste.
        const [x, y] = inFrame(e)
        if (markers.x.current) Object.assign(markers.x.current.style, { transform: `translateX(${x}px)`, opacity: '1' })
        if (markers.y.current) Object.assign(markers.y.current.style, { transform: `translateY(${y}px)`, opacity: '1' })
      }}
      onPointerLeave={() => [markers.x, markers.y].forEach((m) => m.current && (m.current.style.opacity = '0'))}
    >
      <svg
        ref={svgRef}
        role="group"
        aria-label="Profile of the pot"
        className="h-full w-full touch-none select-none"
        viewBox={`${box.x} ${box.y} ${box.w} ${box.h}`}
        onDoubleClick={addAt}
        onContextMenu={openMenu}
        onPointerDown={(e) => takes(e) && begin(e, { do: 'box', add: e.shiftKey })}
        onPointerMove={drag}
        onPointerUp={(e) => drop(e)}
        onPointerCancel={(e) => drop(e, false)}
      >
        <g pointerEvents="none">
          {grid}
          <line x1={0} x2={0} y1={box.y} y2={box.y + box.h} className="stroke-muted" strokeDasharray="6 4" vectorEffect="non-scaling-stroke" opacity={0.6} />
          <line x1={box.x} x2={box.x + box.w} y1={0} y2={0} className="stroke-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
          {scale > 1 && <path d={around(scale, most)} fill="none" className="stroke-muted" strokeWidth={1.25} strokeDasharray="5 4" vectorEffect="non-scaling-stroke" opacity={0.7} />}
          {fixedBox && (
            <rect x={boxShift - fixedBox.halfWidth} y={-fixedBox.top} width={2 * fixedBox.halfWidth} height={fixedBox.top - fixedBox.bottom} fill="none" className="stroke-danger" strokeDasharray="4 4" vectorEffect="non-scaling-stroke" opacity={0.6} />
          )}
          {grip.length > 0 && (
            <g opacity={casts ? 1 : 0.4}>
              <path d={`M${[...grip[0], ...[...grip[1]].reverse()].map(([x, y]) => `${x},${-y}`).join('L')}Z`} fill={HANDLE_COLOR} fillOpacity={0.16} />
              {grip.map((side, i) => <path key={i} d={`M${side.map(([x, y]) => `${x},${-y}`).join('L')}`} fill="none" stroke={HANDLE_COLOR} strokeWidth={1.25} vectorEffect="non-scaling-stroke" opacity={0.7} />)}
            </g>
          )}
          {/* What runs on inside the pot isn't there to see. */}
          {grip.length > 0 && <path d={around(1)} className="fill-bg" />}
          <path d={around(1)} className="fill-accent-soft" />
          {band && <path d={band} className="fill-accent" opacity={0.2} />}
          {hollow.length > 0 && (
            <>
              <path d={`M${[...hollow, ...hollow.map(([r, z]): [number, number] => [-r, z]).reverse()].map(([r, z]) => `${r},${-z}`).join('L')}Z`} className="fill-bg" />
              <path d={`M${-hollow[hollow.length - 1][0]},${-hollow[hollow.length - 1][1]}H${hollow[hollow.length - 1][0]}`} fill="none" stroke={RING_COLOR} strokeWidth={1.5} vectorEffect="non-scaling-stroke" />
              <path d={ringLine(-1)} fill="none" className="stroke-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity={0.7} />
              <path d={ringLine(1)} fill="none" stroke={RING_COLOR} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
            </>
          )}
          <path d={line(-1)} fill="none" className="stroke-muted" strokeWidth={1.5} vectorEffect="non-scaling-stroke" opacity={0.7} />
          <path d={line(1)} fill="none" className={outline.rises ? 'stroke-accent' : 'stroke-danger'} strokeWidth={2.5} vectorEffect="non-scaling-stroke" />
          {grip.length > 0 && <path d={stretches(nodes.handle).map((s) => `M${s[0][0]},${-s[0][1]}C${s.slice(1).map(([x, y]) => `${x},${-y}`).join(' ')}`).join('')} fill="none" stroke={HANDLE_COLOR} strokeWidth={2.25} strokeDasharray="7 3 2 3" vectorEffect="non-scaling-stroke" opacity={casts ? 1 : 0.5} />}
          {leansIn && <path d={leansIn} fill="none" className="stroke-danger" strokeWidth={3} strokeLinecap="round" vectorEffect="non-scaling-stroke" />}
        </g>
        {/* The line itself: click to pick a stretch of it, Alt-drag to bend it. */}
        {CURVES.flatMap((curve) =>
          nodes[curve].length < 2 ? [] : stretches(nodes[curve]).map((s, i) => {
            const d = `M${s[0][0]},${-s[0][1]}C${s.slice(1).map(([x, y]) => `${x},${-y}`).join(' ')}`
            const on = pickedCurve === curve && pickedStretch === i
            return (
              <g key={`${curve}-${i}`}>
                {on && <path d={d} fill="none" stroke={colorOf(curve)} strokeWidth={6} strokeLinecap="round" opacity={0.35} vectorEffect="non-scaling-stroke" pointerEvents="none" />}
                <path
                  d={d}
                  fill="none"
                  stroke="transparent"
                  strokeWidth={14}
                  vectorEffect="non-scaling-stroke"
                  className="cursor-pointer"
                  onPointerDown={(e) => {
                    if (!takes(e)) return
                    const from = nodes[curve]
                    pickStretch(curve, i)
                    if (e.altKey) return begin(e, { do: 'bend', curve, from, i, t: nearestOn(from, ...toPot(e)).t })
                    begin(e, { do: 'move', curve, from, picks: [i, i + 1], lead: [from[i].x, from[i].y], only: null })
                  }}
                />
              </g>
            )
          }),
        )}
        {seam !== null && (
          <g>
            <line x1={box.x} x2={box.x + box.w} y1={-seam} y2={-seam} stroke="var(--fg)" strokeWidth={1.5} strokeDasharray="12 4" vectorEffect="non-scaling-stroke" opacity={0.75} pointerEvents="none" />
            <line x1={box.x} x2={box.x + box.w} y1={-seam} y2={-seam} stroke="transparent" strokeWidth={13} vectorEffect="non-scaling-stroke" className="cursor-ns-resize" data-seam={seam} onPointerDown={(e) => takes(e) && begin(e, { do: 'seam', from: seam })} />
            {/* While it is dragged, the reading by the pointer says it. */}
            <g transform={near([box.x + box.w, seam], -8, -6)} pointerEvents="none" opacity={live?.label?.text.startsWith('Seam') ? 0 : 1}>
              <text textAnchor="end" fontSize={11} fill="var(--fg)" stroke="var(--panel)" strokeWidth={3} paintOrder="stroke" className="font-semibold">{`Seam ${+seam.toFixed(1)} mm${seamHeight !== null ? '' : twoPart ? ', at the widest place' : ', follows the shape'}`}</text>
            </g>
          </g>
        )}
        {lines.map(({ g, line }) => {
          const far = 2 * Math.hypot(box.w, box.h)
          const [x1, y1, x2, y2] = line.kind === 'height' ? [box.x, -line.y, box.x + box.w, -line.y] : line.kind === 'radius' ? [line.x, box.y, line.x, box.y + box.h] : [line.x - line.dx * far, -(line.y - line.dy * far), line.x + line.dx * far, -(line.y + line.dy * far)]
          // The label keeps to the edge by the ruler it came from.
          const t = line.kind === 'angle' ? (Math.min(-topEdge, refs.height * 1.12 + 12 * px) - line.y) / Math.max(line.dy, 0.02) : 0
          const at: XY = line.kind === 'height' ? [leftEdge, line.y] : line.kind === 'radius' ? [line.x, -topEdge] : [line.x + line.dx * t, line.y + line.dy * t]
          const down = (e: PointerEvent<Element>) => {
            if (!takes(e)) return
            pickGuide(g.id)
            if (!drafting.guidesLocked) return begin(e, { do: 'guide', id: g.id, from: g })
            e.stopPropagation()
          }
          const words = guideLabel(g, guides)
          const base = g.id === pickedGuide && g.kind !== 'angle' ? guidePosition({ ...g, distance: 0 }, guides, refs) : null
          return (
            <g key={g.id} opacity={guideColor(g.id)}>
              <line {...{ x1, y1, x2, y2 }} stroke={GUIDE_COLOR} strokeWidth={g.id === pickedGuide ? 1.75 : 1} strokeDasharray={g.id === pickedGuide ? undefined : '7 3'} vectorEffect="non-scaling-stroke" pointerEvents="none" />
              <line {...{ x1, y1, x2, y2 }} stroke="transparent" strokeWidth={9} vectorEffect="non-scaling-stroke" className={drafting.guidesLocked ? 'cursor-pointer' : line.kind === 'height' ? 'cursor-ns-resize' : 'cursor-ew-resize'} onPointerDown={down} />
              {base !== null && (
                // The dimension itself, from what it is measured from.
                <g pointerEvents="none">
                  {line.kind === 'height' ? <path d={`M${leftEdge + 92 * px},${-base}V${-line.y}`} stroke={GUIDE_COLOR} strokeWidth={1} vectorEffect="non-scaling-stroke" /> : <path d={`M${base},${topEdge + 40 * px}H${x1}`} stroke={GUIDE_COLOR} strokeWidth={1} vectorEffect="non-scaling-stroke" />}
                  {[base, line.kind === 'height' ? line.y : x1].map((v, k) => <circle key={k} cx={line.kind === 'height' ? leftEdge + 92 * px : v} cy={line.kind === 'height' ? -v : topEdge + 40 * px} r={2.5 * px} fill={GUIDE_COLOR} />)}
                </g>
              )}
              <g
                transform={near(at, 5, line.kind === 'height' ? -4 : 14)}
                className="cursor-text"
                onPointerDown={(e) => {
                  if (!takes(e)) return
                  e.stopPropagation()
                  pickGuide(g.id)
                }}
                // After the press, which would take the keyboard away again.
                onClick={() => setTypeGuide(true)}
              >
                <rect x={-3} y={-11} width={words.length * 5.9 + 6} height={15} rx={3} fill="var(--panel)" opacity={0.85} />
                <text fontSize={10.5} fill={GUIDE_COLOR} className="font-medium">{words}</text>
              </g>
            </g>
          )
        })}
        {attractors.map((a, i) => (
          <AttractorShape
            key={a.id}
            a={a}
            name={`${a.kind === 'point' ? 'Point' : 'Plane'} ${i + 1}`}
            box={box}
            px={px}
            selected={a.id === selectedAttractor}
            faint={reach === 0}
            onGrab={(part, e) => {
              if (!takes(e)) return
              selectAttractor(a.id)
              begin(e, { do: 'attractor', part, from: a })
            }}
          />
        ))}
        {/* What a drag lines up with. */}
        {live?.hints?.map((h, i) =>
          'guide' in h ? null : h.axis === 'x' ? (
            <line key={i} x1={h.at} x2={h.at} y1={box.y} y2={box.y + box.h} className="stroke-warn" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ) : (
            <line key={i} x1={box.x} x2={box.x + box.w} y1={-h.at} y2={-h.at} className="stroke-warn" strokeDasharray="3 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
          ),
        )}
        {pivot && !busy && (
          <Gumball
            transform={near(pivot)}
            up={pickedCurve === 'handle' || picks.some((i) => i > 0)}
            out={!(pickedCurve === 'handle' && picks.every((i) => isEnd(mine, i)))}
            scales={picks.length > 1}
            onGrab={(what, e) => {
              if (!takes(e)) return
              if (what === 'free' || what === 'x' || what === 'y') begin(e, { do: 'move', curve: pickedCurve, from: mine, picks, lead: single === null ? pivot : [mine[single].x, mine[single].y], only: what === 'free' ? null : what })
              else begin(e, { do: 'scale', curve: pickedCurve, from: mine, picks, about: pivot, axis: what === 'scale-x' ? 'x' : 'y' })
            }}
          />
        )}
        {CURVES.flatMap((curve) =>
          nodes[curve].map((n, i) => {
            const on = pickedCurve === curve && picks.includes(i)
            const color = colorOf(curve)
            const look = { fill: on ? color : 'var(--panel)', stroke: on ? 'var(--panel)' : color, strokeWidth: 2 }
            const r = (on ? 6.5 : 5) - (curve === 'outline' ? 0 : 0.5)
            // A corner is square, a rounded one is a square with its corners off, and a smooth point is a dot.
            const corner = isEnd(nodes[curve], i) || n.kind === 'smooth' ? r : n.kind === 'rounded' ? 2.5 : 0
            return (
              <g key={`${curve}-${i}`} transform={near([n.x, n.y])} data-handle-point={curve === 'handle' ? `${i},${n.x},${n.y}` : undefined}>
                {/* The part you grab is bigger than the dot, so it works by touch. */}
                <circle r={curve === 'outline' ? 13 : 11} fill="transparent" className="cursor-grab active:cursor-grabbing" onPointerDown={(e) => pointDown(e, curve, i)} />
                <rect x={-r} y={-r} width={2 * r} height={2 * r} rx={corner} {...look} pointerEvents="none" />
              </g>
            )
          }),
        )}
        {handles.map(({ side, at, set }) => (
          <g key={side}>
            <line x1={mine[single!].x} y1={-mine[single!].y} x2={at[0]} y2={-at[1]} stroke={colorOf(pickedCurve)} strokeWidth={1.25} opacity={set ? 0.9 : 0.5} vectorEffect="non-scaling-stroke" pointerEvents="none" />
            <g transform={near(at)}>
              <circle r={11} fill="transparent" className="cursor-crosshair" onPointerDown={(e) => takes(e) && begin(e, { do: 'handle', curve: pickedCurve, from: mine, i: single!, side })} />
              <rect x={-3.5} y={-3.5} width={7} height={7} transform="rotate(45)" fill={set ? colorOf(pickedCurve) : 'var(--panel)'} stroke={colorOf(pickedCurve)} strokeWidth={1.5} pointerEvents="none" />
            </g>
          </g>
        ))}
        {inside && (
          <g transform={near(inside)}>
            <circle r={12} fill="transparent" className="cursor-pointer" onPointerDown={(e) => takes(e) && begin(e, { do: 'corner', curve: pickedCurve, from: mine, i: single!, spare: 20 })} />
            <circle r={5} fill="var(--panel)" stroke={colorOf(pickedCurve)} strokeWidth={1.75} pointerEvents="none" />
            <circle r={1.6} fill={colorOf(pickedCurve)} pointerEvents="none" />
          </g>
        )}
        {live?.box && (
          <rect x={Math.min(live.box.x0, live.box.x1)} y={-Math.max(live.box.y0, live.box.y1)} width={Math.abs(live.box.x1 - live.box.x0)} height={Math.abs(live.box.y1 - live.box.y0)} className="fill-accent stroke-accent" fillOpacity={0.08} strokeDasharray="4 3" vectorEffect="non-scaling-stroke" pointerEvents="none" />
        )}
        {live?.label && (
          <g transform={near(live.label.at, 14, -16)} pointerEvents="none">
            <rect x={-5} y={-13} width={live.label.text.length * 6.4 + 10} height={18} rx={4} fill="var(--fg)" />
            <text fontSize={11.5} fill="var(--bg)" className="font-medium">{live.label.text}</text>
          </g>
        )}
      </svg>
      <Rulers box={box} size={size} markers={markers} onPull={(kind, e) => drawn && takes(e) && begin(e, { do: 'new-guide', kind })} />
      {(scale > 1 || fixedBox || seam !== null || leansIn || hollow.length > 0 || grip.length > 0) && (
        <div className="pointer-events-none absolute left-11 top-8 hidden flex-wrap md:flex gap-x-3 gap-y-1 rounded-lg border border-line bg-panel/90 px-3 py-1.5 text-[11px] text-muted backdrop-blur">
          <Key mark="h-2 rounded-sm bg-accent">Fired size</Key>
          {scale > 1 && <Key mark="h-0 border-t border-dashed border-muted">Mould size (+{((scale - 1) * 100).toFixed(0)}%)</Key>}
          {hollow.length > 0 && <Key mark="h-0.5 bg-[#0d9488]">Foot ring</Key>}
          {grip.length > 0 && <Key mark="h-0.5 bg-[#8b5cf6]">{casts ? 'Handle' : 'Handle: needs a three-part mould'}</Key>}
          {seam !== null && <Key mark="h-0 border-t border-dashed border-fg">{`Seam: drag it, or double-click to follow the ${twoPart ? 'widest place' : 'shape'}`}</Key>}
          {fixedBox && <Key mark="h-0 border-t border-dashed border-danger">Plaster block</Key>}
          {leansIn && <Key mark="h-0.5 bg-danger">{seam !== null ? (twoPart ? 'Catches on the mould' : 'Catches on the base') : 'Leans in: needs a mould with sides'}</Key>}
        </div>
      )}
      {drawn && !busy && !typing && <PickBar ref={bar} curve={picks.length > 0 || pickedStretch !== null ? pickedCurve : 'outline'} nodes={picks.length > 0 || pickedStretch !== null ? mine : nodes.outline} corners={corners[pickedCurve]} at={menu} typeGuide={typeGuide} onAdded={() => setMenu(null)} onFit={() => { setMenu(null); view.fit() }} />}
      {typing && pivot && (
        <div className="absolute left-0 top-0 z-10 rounded-lg border border-line bg-panel px-2 py-1 shadow-lg" style={{ transform: `translate(${toFrame(pivot)[0] + (typing === 'x' ? 74 : -50)}px, ${toFrame(pivot)[1] + (typing === 'x' ? -14 : -104)}px)` }}>
          <Mini
            label={typing === 'x' ? 'Move out' : 'Move up'}
            unit="mm"
            focus
            value={0}
            onDone={() => setTyping(null)}
            onChange={(by) => {
              editCurve(pickedCurve, (n) => moveNodes(n, picks, typing === 'x' ? by : 0, typing === 'y' ? by : 0))
              setTyping(null)
            }}
          />
        </div>
      )}
      {drawn ? (
        <DraftingBar onFit={view.fit} moved={view.moved} onCloseUp={nodes.ring.length > 0 ? () => {
          // From the axis to just past the foot, with the table near the bottom.
          const w = Math.max(foot * 1.2, (ringTop + 5) * 1.4)
          const h = (w * size.h) / size.w
          view.show({ x: -foot * 0.06, y: -h * 0.72, w, h: h * 0.9 })
        } : null} />
      ) : (
        <div className="pointer-events-none absolute bottom-2 left-1/2 w-max max-w-[88%] -translate-x-1/2 rounded-full border border-line bg-panel/90 px-3 py-1 text-center text-[11px] text-muted shadow-sm">{imported && potSource === 'import' ? 'An imported shape, at its widest all round. Change it in the program it came from.' : 'A built-in cup. To drag its shape, press “Edit as a profile” in the Form tab.'}</div>
      )}
    </div>
  )
}

/** Rhino-style handles at the middle of what is picked: arrows move one way, the square moves freely, boxes scale. */
function Gumball({ transform, up, out, scales, onGrab }: { transform: string; up: boolean; out: boolean; scales: boolean; onGrab: (what: 'x' | 'y' | 'free' | 'scale-x' | 'scale-y', e: PointerEvent<Element>) => void }) {
  const arrow = (what: 'x' | 'y', color: string, turn: number, cursor: string) => (
    <g transform={`rotate(${turn})`} className={cursor} onPointerDown={(e) => onGrab(what, e)}>
      <line x1={17} x2={66} y1={0} y2={0} stroke="transparent" strokeWidth={14} />
      <line x1={17} x2={56} y1={0} y2={0} stroke={color} strokeWidth={2.25} />
      <path d="M55,-5.5L67,0L55,5.5Z" fill={color} />
    </g>
  )
  const scale = (what: 'scale-x' | 'scale-y', x: number, y: number, color: string, cursor: string) => (
    <g className={cursor} onPointerDown={(e) => onGrab(what, e)}>
      <rect x={x - 9} y={y - 9} width={18} height={18} fill="transparent" />
      <rect x={x - 4.5} y={y - 4.5} width={9} height={9} fill="var(--panel)" stroke={color} strokeWidth={2} />
    </g>
  )
  return (
    <g transform={transform}>
      {out && arrow('x', OUT_COLOR, 0, 'cursor-ew-resize')}
      {up && arrow('y', UP_COLOR, -90, 'cursor-ns-resize')}
      {scales && (
        <>
          <rect x={14} y={-30} width={15} height={15} rx={2} fill="var(--accent)" fillOpacity={0.3} stroke="var(--accent)" strokeWidth={1.5} className="cursor-move" onPointerDown={(e) => onGrab('free', e)} />
          {scale('scale-x', 82, 0, OUT_COLOR, 'cursor-ew-resize')}
          {up && scale('scale-y', 0, -82, UP_COLOR, 'cursor-ns-resize')}
          <circle r={3} fill="var(--fg)" pointerEvents="none" />
        </>
      )}
    </g>
  )
}

const Key = ({ mark, children }: { mark: string; children: React.ReactNode }) => (
  <span className="flex items-center gap-1.5">
    <i className={`inline-block w-3 ${mark}`} /> {children}
  </span>
)
