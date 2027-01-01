import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { CLIP, PRY, PRY_BAR } from './defaults'

type Vec3 = [number, number, number]

/**
 * The key that goes into the pry slots, on the end of a clip's grip or a pry bar that stops at `end`: two solids, each given as the
 * rings it is lofted through. `at` gives the corners of a section `out` along it, `half` its width and `thick`. It lies on the bed,
 * and is flared where it joins.
 */
export const pryKey = (end: number, at: (out: number, half: number, thick: number) => Vec3[]): Vec3[][][] => {
  const half = PRY.keyWidth / 2
  const thick = (out: number) => PRY.keyRoot + ((PRY.keyTip - PRY.keyRoot) * out) / PRY.keyLength
  return [
    [at(end - 4, half, PRY.keyRoot), at(end, half, PRY.keyRoot), at(end + PRY.keyLength - 1, half, thick(PRY.keyLength - 1)), at(end + PRY.keyLength, half - 1, PRY.keyTip)],
    [at(end - 4, half + 1, PRY.keyRoot), at(end, half + 1, PRY.keyRoot), at(end + 0.9, half - 0.5, thick(1))],
  ]
}

/** Length of a pry bar, from the end of its blade to the tip of its key. */
export const PRY_BAR_LENGTH = PRY_BAR.blade + PRY_BAR.handle + PRY.keyLength

/**
 * A pry bar as it prints: lying along x on its flat side, blade first, centred. Its blade is the plain end of a clip's grip, and its
 * key a clip's key, so it does what a clip does with a longer, rounder handle. It is made from constants alone: nothing about it
 * may depend on the design or the settings, because one pair is for every mould.
 */
export function pryBar(api: ManifoldApi): Manifold {
  const { Manifold } = api
  const held: Manifold[] = []
  const tmp = (x: Manifold) => (held.push(x), x)
  const from = -PRY_BAR_LENGTH / 2
  const { bevel } = CLIP
  const loft = (rings: Vec3[][]) => tmp(Manifold.hull(rings.flat()))
  const slab = (x: number, half: number, low: number, high: number): Vec3[] => [[x, -half, low], [x, half, low], [x, half, high], [x, -half, high]]
  const [wide, thick] = [CLIP.gripHeight / 2, CLIP.gripThickness]
  const [x0, x1] = [from, from + PRY_BAR.blade]
  const blade = loft([...[x0 + bevel, x1].flatMap((x) => [slab(x, wide - bevel, 0, thick), slab(x, wide, bevel, thick - bevel)]), slab(x0, wide - bevel, bevel, thick - bevel)])
  /** A section of the handle: flat on the bed, and half an ellipse over it, whose middle is as high as the key's. */
  const section = (x: number, width: number, height: number): Vec3[] => {
    const arc = Array.from({ length: PRY_BAR.around + 1 }, (_, i): Vec3 => {
      const a = (Math.PI * i) / PRY_BAR.around
      return [x, (width / 2) * Math.cos(a), bevel + (height - bevel) * Math.sin(a)]
    })
    return [[x, width / 2 - bevel, 0], ...arc, [x, bevel - width / 2, 0]]
  }
  const { shape, step } = PRY_BAR
  const handle: Manifold[] = []
  const at = (out: number) => {
    const i = Math.max(1, shape.findIndex(([x]) => x >= out - 1e-9))
    const [[xa, wa, ta], [xb, wb, tb]] = [shape[i - 1], shape[i]]
    const u = (out - xa) / (xb - xa)
    const e = u * u * (3 - 2 * u)
    return section(from + PRY_BAR.blade + out, wa + (wb - wa) * e, ta + (tb - ta) * e)
  }
  const rows = Array.from({ length: Math.round(PRY_BAR.handle / step) + 1 }, (_, i) => at(i * step))
  for (let i = 1; i < rows.length; i++) handle.push(loft([rows[i - 1], rows[i]]))
  // The blade's square corners run out into the handle, so that it doesn't start to crack there.
  handle.push(loft([slab(x1, wide - bevel, 0, thick), slab(x1, wide, bevel, thick - bevel), at(wide + 2)]))
  const end = from + PRY_BAR.blade + PRY_BAR.handle
  const key = pryKey(end, (x, half, high) => [[x, -half, 0], [x, half, 0], [x, half, high], [x, -half, high]]).map(loft)
  const bar = Manifold.union([blade, ...handle, ...key])
  held.forEach((x) => x.delete())
  return bar
}
