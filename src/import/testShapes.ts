import type { Manifold } from 'manifold-3d'
import { scope } from '../core/casting'
import { revolve, type Profile } from '../core/shape'
import type { MeshArrays } from '../core/types'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import type { RawModel } from './mesh'

// Pots for the tests, as other programs would save them.

/** A soup of loose triangles, as in an STL: nothing says which corners are shared. */
export function soup({ positions, indices }: MeshArrays): MeshArrays {
  return { positions: Float32Array.from(Array.from(indices).flatMap((v) => Array.from(positions.subarray(v * 3, v * 3 + 3)))), indices: Uint32Array.from(indices, (_, i) => i) }
}

/** A pot with a wall and a hollow foot, turned from its outline. */
function thrown(api: ManifoldApi, outline: Profile, wall = 4, footRing = true): Manifold {
  const s = scope()
  const inside: Profile = outline.map(([r, z], i): [number, number] => [r - wall, i === 0 ? wall + 3 : z]).filter(([, z], i) => i === 0 || z > wall + 3)
  const top = outline[outline.length - 1][1]
  const hollow = s.keep(revolve(api, [...inside, [inside[inside.length - 1][0], top + 1]]))
  const solid = s.keep(revolve(api, outline))
  const under = s.keep(s.keep(api.Manifold.cylinder(4, outline[0][0] - 5, outline[0][0] - 7, 96)).translate([0, 0, -1]))
  const made = api.Manifold.difference([solid, hollow, ...(footRing ? [under] : [])])
  s.free()
  return made
}

const ball = (radius: number, from: number, to: number): Profile => Array.from({ length: 41 }, (_, i) => { const a = (from + ((to - from) * i) / 40) * (Math.PI / 180); return [radius * Math.cos(a), radius * (Math.sin(a) - Math.sin((from * Math.PI) / 180))] })

export const SHAPES = {
  /** Widens all the way up. */
  tapered: (api: ManifoldApi) => thrown(api, [[28, 0], [42, 90]]),
  /** Widest in the middle, and narrower at both ends. */
  jar: (api: ManifoldApi) => thrown(api, ball(50, -55, 50)),
  /** Out, in, and out again. */
  vase: (api: ManifoldApi) => thrown(api, Array.from({ length: 61 }, (_, i): [number, number] => [34 + 9 * Math.sin((i / 60) * 2 * Math.PI), 2 * i])),
  /** A straight mug with a handle, turned to an odd angle. */
  mug: (api: ManifoldApi, degrees = 33) => {
    const s = scope()
    const { keep } = s
    const inside = keep(keep(api.Manifold.cylinder(200, 38, 38, 128)).translate([0, 0, -1]))
    const ring = keep(keep(keep(api.Manifold.revolve(keep(keep(api.CrossSection.circle(6, 32)).translate([24, 0])), 64)).rotate([90, 0, 0])).translate([44, 0, 48]))
    const whole = keep(keep(thrown(api, [[38, 0], [42, 95]])).add(keep(ring.subtract(inside))))
    const made = whole.rotate([0, 0, degrees])
    s.free()
    return made
  },
  /** A square beaker. */
  square: (api: ManifoldApi) => {
    const s = scope()
    const { keep } = s
    const block = (a: number, height: number, z: number) => keep(keep(api.Manifold.cube([a, a, height])).translate([-a / 2, -a / 2, z]))
    const made = block(64, 90, 0).subtract(block(56, 90, 6))
    s.free()
    return made
  },
} satisfies Record<string, (api: ManifoldApi, degrees?: number) => Manifold>

export function modelOf(api: ManifoldApi, shape: keyof typeof SHAPES): RawModel {
  const solid = SHAPES[shape](api)
  const mesh = soup(toArrays(solid))
  solid.delete()
  return { name: `${shape}.stl`, bodies: [mesh], knowsUnits: false }
}
