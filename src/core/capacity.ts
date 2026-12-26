import { fitFootRing, POT_SIZE, resizePoints } from './pot'
import { buildProfile } from './profile'
import type { Profile } from './shape'
import type { ControlPoint, PotDesign } from './types'

/** Millilitres in a US fluid ounce. */
export const FLUID_OUNCE = 29.5735
/** Cups are named for what they hold with this much of their height left empty: an "11 oz" mug from a shop holds about 12½ to the brim. */
export const HEADROOM = 0.1

export interface Capacity {
  /** Filled to the brim, ml. */
  brim: number
  /** With room left at the top, ml. */
  usual: number
}

/** Along the wall, mm, and down the inside: fine enough that a cup is within a fraction of a percent. */
const STEP = 0.5

/** Points along a line never more than `STEP` apart. */
function closely(line: Profile): Profile {
  return line.flatMap(([r, z], i): Profile => {
    if (i === 0) return [[r, z]]
    const [r0, z0] = line[i - 1]
    const n = Math.max(1, Math.ceil(Math.hypot(r - r0, z - z0) / STEP))
    return Array.from({ length: n }, (_, k) => [r0 + ((r - r0) * (k + 1)) / n, z0 + ((z - z0) * (k + 1)) / n])
  })
}

/**
 * What a drawn pot holds when its clay is `wall` thick, all in fired sizes. Slip builds up evenly on the plaster, so the
 * inside is the outline set in by the wall, above a floor that follows the hollow of the foot ring: a slice of what
 * `finishedPiece` makes. Texture and the inside of a hollow handle are left out.
 */
export function capacityOf(pot: Pick<PotDesign, 'points' | 'footRing' | 'texture'>, wall: number): Capacity {
  const table = buildProfile(pot.points)
  const { height } = table
  const foot = table.curve[0][0]
  const ring = fitFootRing(pot, table).curve
  // The wall carries on straight past the foot and the rim.
  const outside = closely([[foot, -wall], ...table.curve, [table.curve[table.curve.length - 1][0], height + wall]])
  // From the middle out: the hollow's flat middle, down its side to the ring, and on past the wall.
  const underside = closely([...(ring.length > 0 ? [[0, ring[ring.length - 1][1]] as [number, number], ...[...ring].reverse()] : [[0, 0] as [number, number]]), [table.maxRadius + wall, 0]])
  const inside = (z: number) =>
    outside.reduce((least, [r, at]) => {
      const left = wall * wall - (z - at) ** 2
      return left > 0 ? Math.min(least, r - Math.sqrt(left)) : least
    }, Infinity)
  const floor = (r: number) =>
    underside.reduce((most, [at, z]) => {
      const left = wall * wall - (r - at) ** 2
      return left > 0 ? Math.max(most, z + Math.sqrt(left)) : most
    }, 0)
  const rings = Array.from({ length: Math.ceil(table.maxRadius / STEP) }, (_, i) => floor((i + 0.5) * STEP))
  const highest = Math.max(...rings)
  const slices = Math.max(20, Math.ceil(height))
  const deep = height / slices
  let [brim, usual] = [0, 0]
  for (let i = 0; i < slices; i++) {
    const z = (i + 0.5) * deep
    const r = Math.max(0, inside(z))
    let area = Math.PI * r * r
    if (z - deep / 2 < highest) {
      area = 0
      for (let k = 0; k * STEP < r; k++) {
        const open = Math.min(1, Math.max(0, (z - rings[k]) / deep + 0.5))
        area += open * Math.PI * (Math.min(r, (k + 1) * STEP) ** 2 - (k * STEP) ** 2)
      }
    }
    brim += area * deep
    usual += area * Math.min(deep, Math.max(0, height * (1 - HEADROOM) - i * deep))
  }
  return { brim: brim / 1000, usual: usual / 1000 }
}

/** The points scaled, proportions and all, until the pot holds `ml` with room at the top. It stops at the limits on a pot's size. */
export function resizeToHold(pot: Pick<PotDesign, 'points' | 'footRing' | 'texture'>, ml: number, wall: number): ControlPoint[] {
  const widest = 2 * buildProfile(pot.points).maxRadius
  const at = (diameter: number) => resizePoints(pot.points, { diameter }, true)
  const holds = (diameter: number) => capacityOf({ ...pot, points: at(diameter) }, wall).usual
  let [low, high] = [POT_SIZE.minDiameter, POT_SIZE.maxDiameter]
  let diameter = Math.min(high, Math.max(low, widest))
  // Near the answer it goes as the cube of the size. A thick wall can leave a small pot no room at all, so stay between bounds.
  for (let i = 0; i < 30 && high - low > 0.005; i++) {
    const now = holds(diameter)
    if (Math.abs(now / ml - 1) < 5e-4) break
    if (now < ml) low = diameter
    else high = diameter
    const next = now > 0 ? diameter * Math.cbrt(ml / now) : Infinity
    diameter = next > low && next < high ? next : (low + high) / 2
  }
  return at(diameter)
}
