import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { blockOutline, chamferFor, footOutline, OVERCUT, scope, type Footprint } from './casting'
import { airDepth, BASE_KEY, MIN_FLOOR_UNDER_KEY } from './defaults'
import { pourOverFoot } from './pours'
import { belowSeam } from './seam'
import { recessDepth, type CastPot } from './pot'
import { wallSolid } from './wall'
import type { MouldSettings } from './types'

/**
 * The bottom of a mould with sides, when it is more than the foot: a **base** that takes in the pot up to a level seam,
 * with the sides standing on it. It is poured like a one-piece mould of what is below the seam, foot up, and comes off
 * first, straight down.
 *
 * A pyramid on it at each upright seam goes up between two sides. Each side board carries half of the hollow for one, so
 * the walls are the ones any other side uses.
 */
export interface BaseKeys {
  /** How far the hollows go up into the sides. */
  height: number
  /** The hollows, which the raised keys fit with a gap, and the keys grown by a skin that relief cuts must leave. In cup space. */
  hollows: Manifold[]
  raised: Manifold[]
  dips: Manifold[]
}

/** The keys at `angles` round the pot's axis, each with room from `from` to `to`. The first is smaller if the base must only fit one way round. */
export function baseKeys(api: ManifoldApi, m: MouldSettings, seam: number, places: { angle: number; from: number; to: number }[], slope: number, oneWay: boolean, keep: ReturnType<typeof scope>['keep']): BaseKeys {
  const { Manifold } = api
  const K = BASE_KEY
  // A side pulls off along the middle of its share, so the ends of a key must lean out from a sloping seam by more than it slopes.
  const taper = Math.max(0.7, 1.2 * Math.tan(slope))
  const made = places.flatMap(({ angle, from, to }, i) => {
    const room = to - from
    const width = Math.min(K.width, (room - 0.5) / (2 * taper)) * (oneWay && i === 0 ? 0.65 : 1)
    if (width < K.least) return []
    const half = Math.min(room, Math.max(K.length, 2 * taper * width + 0.5)) / 2
    const [shoulder, height] = [half - taper * width, K.rise * width]
    const solid = keep(Manifold.hull([[-half, 0, 0], [half, 0, 0], ...[-shoulder, shoulder].flatMap((x): [number, number, number][] => [[x, -width, 0], [x, width, 0], [x, 0, height]])]))
    // It runs on down past the seam, so that it cuts cleanly through the sides' end.
    const under = keep(Manifold.hull([-OVERCUT, 0].flatMap((z) => [[-half, 0], [half, 0], ...[-shoulder, shoulder].flatMap((x) => [[x, -width], [x, width]])].map(([x, y]): [number, number, number] => [x, y, z]))))
    const post = keep(solid.add(under))
    return [{ height, at: (up: number, top = Infinity) => {
      const cut = top === Infinity ? post : keep(post.trimByPlane([0, 0, -1], -top))
      return keep(keep(cut.translate([(from + to) / 2, 0, seam + up])).rotate([0, 0, (angle * 180) / Math.PI]))
    } }]
  })
  const gap = Math.SQRT2 * Math.min(m.keyClearance, 0.6)
  return {
    height: Math.max(0, ...made.map((k) => k.height)),
    hollows: made.map((k) => k.at(0)),
    raised: made.map((k) => keep(k.at(-gap, k.height - K.blunt).trimByPlane([0, 0, 1], seam))),
    dips: made.map((k) => k.at(Math.SQRT2 * m.reliefSkin)),
  }
}

/** How far the base's flat top runs from the pot's axis, which is `across` from the middle of the block, at an angle. */
export function topReach(m: MouldSettings, foot: Footprint, across: number, angle: number): number {
  const chamfer = chamferFor(m, foot)
  const edge = blockOutline(foot, chamfer, chamfer)
  const [c, s] = [Math.cos(angle), Math.sin(angle)]
  return Math.min(...edge.map(([x0, y0], i) => {
    const [x1, y1] = edge[(i + 1) % edge.length]
    // Along the outside of this flat, which every other point is inside.
    const [nx, ny] = [y1 - y0, x0 - x1]
    const towards = nx * c + ny * s
    return towards > 1e-9 ? (nx * (x0 - across) + ny * y0) / towards : Infinity
  })) - 1
}

/** The base's block: as wide as the sides together, and `depth` deep. */
export const baseBlock = (m: MouldSettings, half: number, sideDepth: number, depth: number, count: number, shared: boolean): Footprint =>
  ({ halfWidth: half, zMin: -sideDepth, zMax: sideDepth, depth, squareEnds: false, shared, outline: footOutline(m.blockShape, count) })

/** The base's plaster and its board. `across` is where the pot's axis is, if not in the middle of the block. */
export function buildBase(api: ManifoldApi, m: MouldSettings, { wall, recess, seam }: Pick<CastPot, 'wall' | 'recess'> & { seam: number }, foot: Footprint, keys: BaseKeys, across: number, keep: ReturnType<typeof scope>['keep']) {
  // In a fixed box the walls' height may not depend on the design, so there the floor always has room for the biggest keys and any air valve.
  const deep = foot.shared ? BASE_KEY.width * BASE_KEY.rise : keys.height
  const least = Math.max(m.boxFloorThickness, deep + MIN_FLOOR_UNDER_KEY)
  // A shallow base leaves little of the pot above the board for the air valve.
  const needed = airDepth(m.airSocketDiameter) - (seam - recessDepth(recess))
  const floor = m.airRelease ? Math.max(least, foot.shared ? airDepth(m.airSocketDiameter) - 1 : needed) : least
  const settings = m.airRelease && floor < needed ? { ...m, airRelease: false } : m
  return { floor, ...pourOverFoot(api, settings, { wall, recess, former: keep(wallSolid(api, wall, recess)), inner: [...recess, ...belowSeam(wall.inner, seam)], top: seam, foot, floor, keys: { raised: keys.raised, hollows: [], dips: keys.dips }, across, cutsToo: false }, keep) }
}
