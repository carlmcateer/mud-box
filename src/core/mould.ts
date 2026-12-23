import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { MIN_FLOOR_UNDER_KEY } from './defaults'
import { cupProfile, cupSolid, maxRadius } from './shape'
import type { MouldResult, PartName, Project } from './types'

/** How far cutting tools reach past a face they must cut through, so no two faces are coplanar. */
const OVERCUT = 1
const KEY_SEGMENTS = 64

export interface KeyGeometry {
  /** Key centres on the parting face (x, z), cup space. */
  centres: [number, number][]
  /** Radius of the sphere whose cap forms the hollow, and the y of its centre (below the parting face). */
  sphereRadius: number
  sphereCentreY: number
}

export interface MouldSolids {
  shape: Manifold
  /** Plaster block outer bounds in cup space. */
  block: { min: [number, number, number]; max: [number, number, number] }
  keys: KeyGeometry
  parts: {
    name: PartName
    /** +1: the part lies on the +y side of the parting plane (side A); -1: the -y side (side B). */
    side: 1 | -1
    plaster: Manifold
    box: Manifold
    boxPrint: Manifold
    floorThickness: number
  }[]
}

/**
 * Key layout. A key is a spherical cap: radius `keyRadius` where it meets the parting face, `keyDepth` deep.
 * Side A's plaster gets the hollows; side B's gets bumps on the same centres, smaller by `keyClearance` all round.
 */
export function keyGeometry(project: Project, radius: number): KeyGeometry {
  const { plasterThickness: t, keyRadius: r, keyDepth: d, keyInset } = project.mould
  const h = project.shape.height
  const x = radius + t - keyInset
  const zLow = -t + keyInset
  const zHigh = h - keyInset
  const sphereRadius = (r * r + d * d) / (2 * d)
  return {
    centres: [
      [-x, zLow],
      [x, zLow],
      [-x, zHigh],
      [x, zHigh],
    ],
    sphereRadius,
    sphereCentreY: d - sphereRadius,
  }
}

/**
 * Builds the 2-part mould as manifolds. The caller owns every returned manifold and must delete them.
 *
 * Cup space: Z up, foot at z = 0, axis through the origin; the parting plane is y = 0.
 * The plaster block surrounds the piece by `plasterThickness` beside it and below the foot, and is flush with the
 * rim at the top, so the rim opening is the pour hole for now (stage 3 adds a proper one).
 */
export function buildMouldSolids(api: ManifoldApi, project: Project): MouldSolids {
  const { Manifold } = api
  const m = project.mould
  const h = project.shape.height
  const t = m.plasterThickness
  const w = m.boxWallThickness
  const temp: Manifold[] = []
  const tmp = (x: Manifold) => (temp.push(x), x)

  const profile = cupProfile(project.shape)
  const radius = maxRadius(profile)
  const half = radius + t
  const shape = cupSolid(api, profile)
  const shapeCut = tmp(cupSolid(api, profile, OVERCUT))
  const keys = keyGeometry(project, radius)

  /** Axis-aligned box from min to max corner. */
  const box = (min: [number, number, number], max: [number, number, number]) =>
    tmp(Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]]).translate(min))

  // Key tools: the caps that become hollows in A and bumps on B, both clipped to y >= 0.
  const capSlab = box([-half, 0, -t], [half, m.keyDepth + OVERCUT, h])
  const hollows = keys.centres.map(([x, z]) =>
    tmp(tmp(Manifold.sphere(keys.sphereRadius, KEY_SEGMENTS).translate([x, keys.sphereCentreY, z])).intersect(capSlab)),
  )
  const bumps = keys.centres.map(([x, z]) =>
    tmp(
      tmp(Manifold.sphere(keys.sphereRadius - m.keyClearance, KEY_SEGMENTS).translate([x, keys.sphereCentreY, z])).intersect(
        capSlab,
      ),
    ),
  )

  const plasterA = Manifold.difference([box([-half, 0, -t], [half, half, h]), shapeCut, ...hollows])
  const plasterB = Manifold.union([tmp(Manifold.difference(box([-half, -half, -t], [half, 0, h]), shapeCut)), ...bumps])

  // Side B's floor holds the key dips, so it is thick enough to leave a floor under them and the box still sits flat.
  const floorA = m.boxFloorThickness
  const floorB = Math.max(m.boxFloorThickness, m.keyDepth - m.keyClearance + MIN_FLOOR_UNDER_KEY)

  /**
   * The box is a shell around the plaster part (walls on four sides, floor at the parting face, open on the far
   * side) minus the plaster. What is left is the floor, the walls, the half-piece standing on the floor and the
   * key features, as one solid, and its cavity is exactly the plaster part.
   */
  const makeBox = (plaster: Manifold, side: 1 | -1, floor: number) => {
    const outerY = side * half
    const shell =
      side > 0 ? box([-half - w, -floor, -t - w], [half + w, half, h + w]) : box([-half - w, -half, -t - w], [half + w, floor, h + w])
    // Let the plaster reach past the open side so the box top is cut cleanly open.
    const lid = side > 0 ? box([-half, outerY - 0.01, -t], [half, outerY + OVERCUT, h]) : box([-half, outerY - OVERCUT, -t], [half, outerY + 0.01, h])
    const cavity = tmp(plaster.add(lid))
    const solid = shell.subtract(cavity)
    // Lay it floor-down on the bed: rotate the floor normal (-side · y) to -z, then centre it and stand it on z = 0.
    const turned = tmp(solid.rotate([side * 90, 0, 0]))
    const bb = turned.boundingBox()
    const print = turned.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]])
    return { solid, print }
  }

  const boxA = makeBox(plasterA, 1, floorA)
  const boxB = makeBox(plasterB, -1, floorB)
  for (const x of temp) x.delete()

  return {
    shape,
    block: { min: [-half, -half, -t], max: [half, half, h] },
    keys,
    parts: [
      { name: 'side-a', side: 1, plaster: plasterA, box: boxA.solid, boxPrint: boxA.print, floorThickness: floorA },
      { name: 'side-b', side: -1, plaster: plasterB, box: boxB.solid, boxPrint: boxB.print, floorThickness: floorB },
    ],
  }
}

/** Number of separate solids in a manifold. */
export function pieceCount(m: Manifold): number {
  const pieces = m.decompose()
  for (const p of pieces) p.delete()
  return pieces.length
}

/** Frees every manifold in a MouldSolids. */
export function deleteSolids(s: MouldSolids): void {
  s.shape.delete()
  for (const p of s.parts) {
    p.plaster.delete()
    p.box.delete()
    p.boxPrint.delete()
  }
}

/** Builds the mould and returns plain arrays (for the worker, the views and the exports). */
export function buildMould(api: ManifoldApi, project: Project): MouldResult {
  const solids = buildMouldSolids(api, project)
  try {
    const warnings: string[] = []
    const parts = solids.parts.map((p) => {
      for (const [what, s] of [
        ['plaster', p.plaster],
        ['box', p.box],
      ] as const) {
        if (s.status() !== 'NoError') warnings.push(`The ${p.name} ${what} is not a valid solid (${s.status()}).`)
        else if (pieceCount(s) !== 1) warnings.push(`The ${p.name} ${what} came out in more than one piece.`)
      }
      const bb = p.boxPrint.boundingBox()
      return {
        name: p.name,
        plaster: toArrays(p.plaster),
        box: toArrays(p.box),
        boxPrint: toArrays(p.boxPrint),
        boxSize: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]) as [number, number, number],
        plasterVolume: p.plaster.volume(),
      }
    })
    return { shape: toArrays(solids.shape), parts, warnings }
  } finally {
    deleteSolids(solids)
  }
}
