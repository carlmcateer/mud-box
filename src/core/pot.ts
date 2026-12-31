import { curveShape, sampleCurve, scaleNodes, type CurveNode } from './curve'
import { castsHandle, handleFoot, cupHandleNodes, cupHandlePoints, handleJoins, stretchHandle } from './cupHandle'
import { BOX_SIZES, CUP_HANDLE, defaultCupHandle, defaultTexture, FOOT, handlePointsFor, MIN_ROUND_FADE, POINTS, RING_POINTS, ringFrom, sideCount } from './defaults'
import { importedOutline, measureImported } from './importedPot'
import { buildProfile, outlineNodes, outlinePoints, radiusAt, thin, type ProfileTable } from './profile'
import { cupProfile, footRecess, maxRadius, taperedProfile, type Profile } from './shape'
import { edgeWeight, goesInward, textureReach } from './textures'
import { makeWall, type Wall } from './wall'
import { aboveSeam, belowSeam, clampSeam, restingBase, seamAt, withPointAt } from './seam'
import type { ControlPoint, CupHandle, FootRingPoint, MouldType, PotDesign, Project, TaperedCupParams, TestCupParams, TextureSettings } from './types'

/** How much bigger the mould's cavity is than the fired pot. */
export const castScale = (shrinkagePercent: number) => 1 / (1 - shrinkagePercent / 100)

/** How far the solid's outline may stray from the drawn curve, mm. */
const OUTLINE_TOLERANCE = 0.02

/** The pot as the mould builders need it. */
export interface CastPot {
  /** Where a two-part mould splits, or a base ends, cast mm up. The wall has a row exactly there. */
  seam?: number
  /** The outer wall, foot to rim. */
  wall: Wall
  footDiameter: number
  /** The hollow inside the foot ring, from its flat middle down to the ring. Empty for a flat underside. */
  recess: Profile
  /** The foot ring asked for doesn't fit this foot, so it has been made smaller. */
  footRingCut: boolean
  /** Its curve widened on the way up, which would lock, so it has been straightened. */
  footRingStraightened: boolean
}

export const FOLDED = 'The outline folds back down on itself. Move the points so that it keeps rising.'

/** The texture as the mould makes it. With a round foot part, the texture has to be gone by the foot. */
export const builtTexture = (t: TextureSettings, mouldType: MouldType, base = false): TextureSettings =>
  sideCount(mouldType) > 0 && !base && t.footFadeHeight < MIN_ROUND_FADE ? { ...t, footFadeHeight: MIN_ROUND_FADE } : t

/** The foot ring's points as nodes, with x inwards from the edge of the foot. */
export const ringNodes = (points: FootRingPoint[]): CurveNode[] => points.map(({ inset, height, ...shape }) => ({ x: inset, y: height, ...shape }))

/** The outline, the hollow under the foot, or the centre line of the cup's handle. */
export type CurveId = 'outline' | 'ring' | 'handle'
/** How many points each may have. */
export const CURVE_LIMITS: Record<CurveId, { min: number; max: number }> = { outline: POINTS, ring: RING_POINTS, handle: CUP_HANDLE.points }
/** Any curve's points as nodes in the Profile view, measured from the axis. */
export const nodesOf = (pot: Pick<PotDesign, 'points' | 'footRing' | 'handle'>, curve: CurveId): CurveNode[] => (curve === 'outline' ? outlineNodes(pot.points) : curve === 'handle' ? cupHandleNodes(pot) : flip(ringNodes(pot.footRing.points), pot.points[0].radius))

/** The pot with one curve's nodes changed. Rounded to a thousandth of a mm, so sums leave no crumbs. */
export function withNodes(pot: PotDesign, curve: CurveId, nodes: CurveNode[]): PotDesign {
  const tidy = (v: number) => Math.round(v * 1000) / 1000
  const round = (n: CurveNode): CurveNode => {
    const h = (v: CurveNode['handleIn']) => v && { across: tidy(v.across), up: tidy(v.up) }
    return { ...n, x: tidy(n.x), y: tidy(n.y), handleIn: h(n.handleIn), handleOut: h(n.handleOut) }
  }
  if (curve === 'outline') return { ...pot, points: outlinePoints(nodes.map(round)) }
  if (curve === 'handle') return { ...pot, handle: { ...pot.handle, points: cupHandlePoints(pot, nodes).map((p) => ({ ...p, height: tidy(p.height), out: tidy(p.out), handleIn: p.handleIn && { across: tidy(p.handleIn.across), up: tidy(p.handleIn.up) }, handleOut: p.handleOut && { across: tidy(p.handleOut.across), up: tidy(p.handleOut.up) } })) } }
  return { ...pot, footRing: { ...pot.footRing, points: flip(nodes, pot.points[0].radius).map(round).map(({ x, y, ...shape }) => ({ height: y, inset: x, ...shape })) } }
}
/** The handle for a pot whose height has changed from `before`: one that has not been touched suits the new height, and any other keeps its place on the wall if `stretch` is set. */
export function handleFor(before: PotDesign, after: PotDesign, stretch: boolean): CupHandle {
  const [was, now] = [before, after].map((p) => p.points[p.points.length - 1].height)
  const { handle } = before
  if (Math.abs(was - now) < 1e-6) return after.handle
  const untouched = handlePointsFor(was)
  if (handle.points.length === untouched.length && untouched.every((p, i) => { const q = handle.points[i]; return q.height === p.height && q.out === p.out && q.kind === p.kind && !q.straight && !q.handleIn && !q.handleOut })) return { ...after.handle, points: handlePointsFor(now) }
  return stretch ? stretchHandle(after.handle, now / was) : after.handle
}
/** Measured in from the foot's edge instead of out from the axis, or back. */
const flip = (nodes: CurveNode[], foot: number) => {
  const h = (v: CurveNode['handleIn']) => v && { across: 0 - v.across, up: v.up }
  return nodes.map((n) => ({ ...n, x: foot - n.x, handleIn: h(n.handleIn), handleOut: h(n.handleOut) }))
}

export interface FittedRing {
  /** From the ring's inner edge up to the flat middle, (radius, height). Empty for none. */
  curve: Profile
  cut: boolean
  straightened: boolean
}

/**
 * The foot ring's curve, in the pot's own mm, as near to the one drawn as the foot has room for. It never widens on the
 * way up, or it would lock into the plaster, and it leaves pot round it and above it.
 */
export function fitFootRing(pot: Pick<PotDesign, 'footRing' | 'texture'>, table: ProfileTable, sides = 0): FittedRing {
  if (!pot.footRing.enabled) return { curve: [], cut: false, straightened: false }
  const foot = table.curve[0][0]
  const reach = goesInward(pot.texture.type) ? textureReach(pot.texture, foot, sides) : 0
  const cutIn = (z: number) => reach * edgeWeight(pot.texture, z, table.height)
  // Thinner than the ring's least width, it would crumble.
  const shift = Math.max(0, FOOT.minRing + cutIn(0) - pot.footRing.points[0].inset)
  let [narrowest, straightened, squeezed] = [Infinity, false, shift > 0.05]
  const drawn = sampleCurve(ringNodes(pot.footRing.points)).points.map(([inset, z]): [number, number] => {
    const r = foot - inset - shift
    if (r > narrowest + 0.05) straightened = true
    if (r < 1 && foot - inset >= 1) squeezed = true
    narrowest = Math.max(1, Math.min(narrowest, r))
    return [narrowest, z]
  })
  const deepest = drawn.reduce((m, [, z]) => Math.max(m, z), 0)
  const most = Math.min(1, table.height / 4 / Math.max(deepest, 1e-6))
  // Above a narrow foot the wall may come in over the hollow.
  const clear = (k: number) => drawn.every(([r, z]) => radiusAt(table, z * k) - cutIn(z * k) - r >= 2)
  let k = most
  while (k > 0.02 && !clear(k)) k -= 0.02
  const cut = squeezed || k < 0.99
  if (k <= 0.02 || deepest * k < 0.1) return { curve: [], cut: cut && deepest >= 0.1, straightened }
  return { curve: drawn.map(([r, z]) => [r, z * k]), cut, straightened }
}

/** How deep a hollow goes, and the height of its flat middle. */
export const recessDepth = (recess: Profile) => recess.reduce((m, [, z]) => Math.max(m, z), 0)

/** How deep a drawn foot ring's curve goes, fired mm. */
export const ringDepth = (points: FootRingPoint[]) => recessDepth(sampleCurve(ringNodes(points)).points)

const distinct = (curve: Profile) => curve.filter(([r, z], i, all) => i === 0 || Math.hypot(r - all[i - 1][0], z - all[i - 1][1]) > 1e-6)

/**
 * The pot at its size in the mould. This is the only place shrinkage is applied: the project holds fired sizes, and
 * everything built from what this returns is in cast mm. The mould's own settings are never scaled.
 */
export function castPot(project: Pick<Project, 'mouldType' | 'seamHeight' | 'potSource' | 'pot' | 'imported' | 'shape' | 'taperedCup' | 'shrinkagePercent' | 'mould'>, detail = 1): CastPot {
  const k = castScale(project.shrinkagePercent)
  if (project.potSource === 'test-cup') {
    const scaled = <T extends TestCupParams | TaperedCupParams>(cup: T) => Object.fromEntries(Object.entries(cup).map(([key, mm]) => [key, mm * k])) as unknown as T
    const shape = scaled(project.shape)
    const onePiece = project.mouldType === 'one-piece'
    const plain = onePiece ? taperedProfile(scaled(project.taperedCup)) : cupProfile(shape)
    const seam = hasSeam(project) ? seamOf(project) * k : undefined
    // The built-in tapered cup has a flat foot.
    return { ...(seam === undefined ? {} : { seam }), wall: makeWall(seam === undefined ? plain : withPointAt(plain, seam)), footDiameter: shape.footDiameter, recess: onePiece ? [] : footRecess(shape), footRingCut: false, footRingStraightened: false }
  }
  if (project.potSource === 'import' && project.imported) {
    const seam = hasSeam(project) ? seamOf(project) * k : undefined
    const sides = sideCount(project.mouldType)
    const { wall, footDiameter, recess } = measureImported(project.imported, k, sides, seam, sides > 0 && seam === undefined)
    return { ...(seam === undefined ? {} : { seam }), wall, footDiameter, recess, footRingCut: false, footRingStraightened: false }
  }
  const table = buildProfile(project.pot.points)
  if (!table.rises) throw new Error(FOLDED)
  const texture = builtTexture(project.pot.texture, project.mouldType, hasBase(project))
  const ring = fitFootRing({ ...project.pot, texture }, table, sideCount(project.mouldType))
  // Points on top of each other have no direction, so they'd upset the slope checks.
  const cast = (curve: Profile) => thin(distinct(curve).map(([r, z]) => [r * k, z * k]), OUTLINE_TOLERANCE)
  const pot = { height: table.height, circumference: 2 * Math.PI * table.maxRadius, sides: sideCount(project.mouldType), ...(castsHandle(project) ? { joins: handleJoins(project.pot) } : {}) }
  const split = hasSeam(project) ? seamOf(project) : null
  // Each half is thinned by itself, so that the seam stays exactly on the outline.
  const outline = split === null ? cast(table.curve) : [...cast(belowSeam(table.curve, split)), ...cast(aboveSeam(table.curve, split)).slice(1)]
  return {
    ...(split === null ? {} : { seam: split * k }),
    wall: makeWall(outline, { texture, twist: project.pot.twist, pot, scale: k }, detail),
    footDiameter: 2 * table.curve[0][0] * k,
    recess: ring.curve.length > 0 ? cast(ring.curve).reverse() : [],
    footRingCut: ring.cut,
    footRingStraightened: ring.straightened,
  }
}

/** The pot's outline as drawn, in fired mm. `rises` is false if it folds back. */
export function firedOutline(project: Pick<Project, 'mouldType' | 'potSource' | 'pot' | 'imported' | 'shape' | 'taperedCup'>): ProfileTable {
  if (project.potSource === 'import' && project.imported) return importedOutline(project.imported)
  if (project.potSource !== 'test-cup') return buildProfile(project.pot.points)
  const curve = project.mouldType === 'one-piece' ? taperedProfile(project.taperedCup) : cupProfile(project.shape)
  return { curve, height: curve[curve.length - 1][1], maxRadius: maxRadius(curve), rises: true }
}

type Seamed = Pick<Project, 'mouldType' | 'mould' | 'potSource' | 'pot'>
/** A base must end this far below the handle, and be at least this deep, fired mm. */
const UNDER_HANDLE = 3
const LEAST_BASE = 5
/** The highest a base may go: the handle lies on the upright seam between the sides, so the base stays below it. */
export const mostSeam = (project: Seamed) => (project.mouldType !== 'two-part' && castsHandle(project) ? handleFoot(project.pot) - UNDER_HANDLE : Infinity)
/** The bottom of the mould is a base that ends at a level seam, with the sides on it. A handle that starts right at the foot leaves no room for one. */
export const hasBase = (project: Seamed) => sideCount(project.mouldType) > 0 && project.mould.footStyle === 'seam' && mostSeam(project) >= LEAST_BASE
/** The mould has a level seam to move: a two-part one, or one with a base. */
export const hasSeam = (project: Seamed) => project.mouldType === 'two-part' || hasBase(project)

type WithSeam = Seamed & Parameters<typeof firedOutline>[0] & Pick<Project, 'seamHeight'>
/** Where the seam goes until it is moved, and goes back to, fired mm. */
export function restOf(project: WithSeam): number {
  const { curve, height } = firedOutline(project)
  return project.mouldType === 'two-part' ? seamAt(null, curve) : clampSeam(restingBase(curve), height, mostSeam(project))
}
/** Where a two-part mould of this design splits, or its base ends, fired mm up. */
export const seamOf = (project: WithSeam) => (project.seamHeight === null ? restOf(project) : clampSeam(project.seamHeight, firedOutline(project).height, mostSeam(project)))

/** The plaster round the pot in the fixed box size chosen, seen from the front, in cast mm. Null when it is made to fit. */
export function fixedBoxOutline(mouldType: Project['mouldType'], m: Project['mould'], castHeight: number, castSeam = 0): { halfWidth: number; bottom: number; top: number } | null {
  const box = BOX_SIZES.find((b) => b.name === m.boxSize)
  if (!box) return null
  if (mouldType === 'one-piece') return { halfWidth: box.width / 2, bottom: castHeight + m.galleryHeight - box.depth, top: castHeight + m.galleryHeight }
  if (mouldType === 'two-part') return { halfWidth: box.width / 2, bottom: castSeam - box.depth, top: castSeam + box.depth }
  if (m.footStyle === 'seam') return { halfWidth: box.width / 2, bottom: castSeam - box.depth, top: castSeam + box.height }
  const bottom = m.footStyle === 'inset' ? -m.plasterThickness : -FOOT.discHeight
  return { halfWidth: box.width / 2, bottom, top: bottom + box.height }
}

/** Limits on the whole pot, fired mm. */
export const POT_SIZE = { minHeight: 20, maxHeight: 300, minDiameter: 20, maxDiameter: 250 }

/**
 * Scales the points to a new height or widest diameter, or both together with `locked`. It stops short of a size that
 * would pinch the foot or rim, or go past the limits, rather than bend the shape. Rounded corners keep their radius
 * unless everything scales together.
 */
export function resizePoints(points: ControlPoint[], to: { height: number } | { diameter: number }, locked: boolean): ControlPoint[] {
  const { height, maxRadius: widest } = buildProfile(points)
  const byHeight = 'height' in to
  const tallK = [POT_SIZE.minHeight / height, POT_SIZE.maxHeight / height]
  const wideK = [Math.max(POT_SIZE.minDiameter / 2 / widest, POINTS.endRadius / Math.min(points[0].radius, points[points.length - 1].radius)), POT_SIZE.maxDiameter / 2 / widest]
  const limits = locked ? [tallK, wideK] : [byHeight ? tallK : wideK]
  const within = (k: number) => Math.min(Math.max(k, ...limits.map((l) => l[0])), ...limits.map((l) => l[1]))
  const scale = (k: number) =>
    outlinePoints(scaleNodes(outlineNodes(points), null, locked || !byHeight ? k : 1, locked || byHeight ? k : 1)).map((p) => (locked ? { ...p, cornerRadius: p.cornerRadius * k } : p))
  let k = within(byHeight ? to.height / height : to.diameter / 2 / widest)
  // A curve that is stretched one way only bulges a little differently, so home in on the size.
  for (let i = 0; i < 40 && !locked; i++) {
    const now = buildProfile(scale(k))
    const miss = byHeight ? to.height / now.height : to.diameter / 2 / now.maxRadius
    if (Math.abs(miss - 1) < 1e-12 || within(k * miss) === k) break
    k = within(k * miss)
  }
  return scale(k)
}

/** The tapered cup exactly: a rounded corner between its flat foot and its straight wall. */
function taperedPoints(cup: TaperedCupParams): ControlPoint[] {
  return [
    { height: 0, radius: taperedProfile(cup)[0][0], ...curveShape('smooth', { straight: true }) },
    { height: 0, radius: cup.footDiameter / 2, ...curveShape('rounded', { straight: true, cornerRadius: cup.footRadius }) },
    { height: cup.height, radius: cup.rimDiameter / 2, ...curveShape() },
  ]
}

/** The other cup, through its foot, belly and rim. */
const cupPoints = (cup: TestCupParams): ControlPoint[] => [[0, cup.footDiameter], [cup.bellyHeight, cup.bellyDiameter], [cup.height, cup.rimDiameter]].map(([height, diameter]) => ({ height, radius: diameter / 2, ...curveShape() }))

/** A drawn pot close to the built-in cup in use. */
export function cupAsPot(project: Pick<Project, 'mouldType' | 'shape' | 'taperedCup'>): PotDesign {
  const points = project.mouldType === 'one-piece' ? taperedPoints(project.taperedCup) : cupPoints(project.shape)
  const ring = ringFrom(project.shape.footRingDepth, project.shape.footRingWidth)
  // The tapered cup's foot is flat.
  const footRing = project.mouldType === 'one-piece' ? { ...ring, enabled: false } : ring
  return { points, footRing, handle: defaultCupHandle(points[points.length - 1].height), texture: defaultTexture(), twist: { degrees: 0, easing: 'linear' } }
}
