import { BOX_SIZES, defaultTexture, FOOT, POINTS } from './defaults'
import { buildProfile, fitPoints, radiusAt, thin, type ProfileTable } from './profile'
import { cupProfile, maxRadius, taperedProfile } from './shape'
import { edgeWeight, goesInward, textureReach } from './textures'
import { makeWall, type Wall } from './wall'
import type { ControlPoint, PotDesign, Project, TaperedCupParams, TestCupParams } from './types'

/** How much bigger the mould's cavity is than the fired pot. */
export const castScale = (shrinkagePercent: number) => 1 / (1 - shrinkagePercent / 100)

/** How far the solid's outline may stray from the drawn curve, mm. */
const OUTLINE_TOLERANCE = 0.02

/** The pot as the mould builders need it. */
export interface CastPot {
  /** The outer wall, foot to rim. */
  wall: Wall
  foot: FootSize
  /** The foot ring asked for doesn't fit this foot, so it has been made smaller. */
  footRingCut: boolean
}
export type FootSize = Pick<TestCupParams, 'footDiameter' | 'footRingDepth' | 'footRingWidth'>

export const FOLDED = 'The outline folds back down on itself. Move the points so that it keeps rising.'

/** The largest foot ring, up to the one asked for, that leaves pot round it and above it. In the pot's own mm. */
export function fitFootRing(pot: Pick<PotDesign, 'footRingDepth' | 'footRingWidth' | 'texture'>, table: ProfileTable): { depth: number; width: number } {
  const foot = table.curve[0][0]
  const width = Math.min(pot.footRingWidth, foot - 3)
  const inner = foot - width
  let depth = Math.min(pot.footRingDepth, table.height / 4, (inner - 1) / Math.tan(FOOT.recessDraft))
  const cutIn = goesInward(pot.texture.type) ? textureReach(pot.texture) : 0
  // Above a narrow foot the wall may come in over the hollow.
  for (let z = 0; z <= depth; z += 0.25)
    if (radiusAt(table, z) - cutIn * edgeWeight(pot.texture.edgeFadeHeight, z, table.height) - (inner - z * Math.tan(FOOT.recessDraft)) < 2) {
      depth = Math.max(0, z - 0.25)
      break
    }
  return { depth, width }
}

/**
 * The pot at its size in the mould. This is the only place shrinkage is applied: the project holds fired sizes, and
 * everything built from what this returns is in cast mm. The mould's own settings are never scaled.
 */
export function castPot(project: Pick<Project, 'mouldType' | 'potSource' | 'pot' | 'shape' | 'taperedCup' | 'shrinkagePercent'>, detail = 1): CastPot {
  const k = castScale(project.shrinkagePercent)
  if (project.potSource === 'test-cup') {
    const scaled = <T extends TestCupParams | TaperedCupParams>(cup: T) => Object.fromEntries(Object.entries(cup).map(([key, mm]) => [key, mm * k])) as unknown as T
    const shape = scaled(project.shape)
    return { wall: makeWall(project.mouldType === 'one-piece' ? taperedProfile(scaled(project.taperedCup)) : cupProfile(shape)), foot: shape, footRingCut: false }
  }
  const table = buildProfile(project.pot.points)
  if (!table.rises) throw new Error(FOLDED)
  const ring = fitFootRing(project.pot, table)
  // Points on top of each other have no direction, so they'd upset the slope checks.
  const distinct = table.curve.filter(([r, z], i, all) => i === 0 || Math.hypot(r - all[i - 1][0], z - all[i - 1][1]) > 1e-6)
  const { texture, twist } = project.pot
  const pot = { height: table.height, circumference: 2 * Math.PI * table.maxRadius, seams: project.mouldType === 'three-part' }
  return {
    wall: makeWall(thin(distinct.map(([r, z]) => [r * k, z * k]), OUTLINE_TOLERANCE), { texture, twist, pot, scale: k }, detail),
    foot: { footDiameter: 2 * table.curve[0][0] * k, footRingDepth: ring.depth * k, footRingWidth: ring.width * k },
    footRingCut: ring.depth < project.pot.footRingDepth - 0.05 || ring.width < project.pot.footRingWidth - 0.05,
  }
}

/** The pot's outline as drawn, in fired mm. `rises` is false if it folds back. */
export function firedOutline(project: Pick<Project, 'mouldType' | 'potSource' | 'pot' | 'shape' | 'taperedCup'>): ProfileTable {
  if (project.potSource === 'profile') return buildProfile(project.pot.points)
  const curve = project.mouldType === 'one-piece' ? taperedProfile(project.taperedCup) : cupProfile(project.shape)
  return { curve, height: curve[curve.length - 1][1], maxRadius: maxRadius(curve), rises: true }
}

/** The plaster round the pot in the fixed box size chosen, seen from the front, in cast mm. Null when it is made to fit. */
export function fixedBoxOutline(mouldType: Project['mouldType'], m: Project['mould'], castHeight: number): { halfWidth: number; bottom: number; top: number } | null {
  const box = BOX_SIZES.find((b) => b.name === m.boxSize)
  if (!box) return null
  if (mouldType === 'one-piece') return { halfWidth: box.width / 2, bottom: castHeight + m.galleryHeight - box.depth, top: castHeight + m.galleryHeight }
  const bottom = m.footStyle === 'inset' ? -m.plasterThickness : -FOOT.discHeight
  return { halfWidth: box.width / 2, bottom, top: bottom + box.height }
}

/** Limits on the whole pot, fired mm. */
export const POT_SIZE = { minHeight: 20, maxHeight: 300, minDiameter: 20, maxDiameter: 250 }

/**
 * Scales the points to a new height or widest diameter, or both together with `locked`. It stops short of a size that
 * would pinch the foot or rim, or go past the limits, rather than bend the shape.
 */
export function resizePoints(points: ControlPoint[], to: { height: number } | { diameter: number }, locked: boolean): ControlPoint[] {
  const { height, maxRadius: widest } = buildProfile(points)
  const wanted = 'height' in to ? to.height / height : to.diameter / 2 / widest
  const tallK = [POT_SIZE.minHeight / height, POT_SIZE.maxHeight / height]
  const wideK = [Math.max(POT_SIZE.minDiameter / 2 / widest, POINTS.endRadius / Math.min(points[0].radius, points[points.length - 1].radius)), POT_SIZE.maxDiameter / 2 / widest]
  const limits = locked ? [tallK, wideK] : ['height' in to ? tallK : wideK]
  const k = Math.min(Math.max(wanted, ...limits.map((l) => l[0])), ...limits.map((l) => l[1]))
  const [up, out] = [locked || 'height' in to ? k : 1, locked || 'diameter' in to ? k : 1]
  return points.map((p) => ({ ...p, height: p.height * up, radius: p.radius * out }))
}

/** The tapered cup is a rounded corner and a straight wall: a point on the corner, and the rest in line up the wall. */
function taperedPoints(cup: TaperedCupParams): ControlPoint[] {
  const [foot, rim] = [cup.footDiameter / 2, cup.rimDiameter / 2]
  const wall = (height: number) => ({ height, radius: foot + ((rim - foot) * height) / cup.height, weight: 1 })
  const near = Math.min(cup.footRadius, cup.height / 8)
  return [{ height: 0, radius: taperedProfile(cup)[0][0], weight: 1 }, wall(0), wall(near * 1.5), wall(near * 4), wall((near * 4 + cup.height) / 2), wall(cup.height)]
}

/** A drawn pot close to the built-in cup in use. */
export function cupAsPot(project: Pick<Project, 'mouldType' | 'shape' | 'taperedCup'>): PotDesign {
  const round = (v: number) => Math.round(v * 10) / 10
  const points = (project.mouldType === 'one-piece' ? taperedPoints(project.taperedCup) : fitPoints(cupProfile(project.shape), 7)).map((p) => ({ height: Math.max(0, round(p.height)), radius: round(p.radius), weight: 1 }))
  return { points, footRingDepth: project.shape.footRingDepth, footRingWidth: project.shape.footRingWidth, texture: defaultTexture(), twist: { degrees: 0, easing: 'linear' } }
}
