import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castingKit, OVERCUT, scope, type Vec3 } from './casting'
import { MIN_FLOOR_UNDER_KEY } from './defaults'
import { cupProfile, cupSolid, maxRadius, minDraft, REVOLVE_SEGMENTS, taperedProfile } from './shape'
import type { MouldResult, PartName, PieceKind, PieceResult, PlacedPiece, Project } from './types'

const KEY_SEGMENTS = 64

export interface KeyGeometry {
  /** Key centres on the parting face (x, z), cup space. */
  centres: [number, number][]
  /** Radius of the sphere whose cap forms the hollow, and the y of its centre (below the parting face). */
  sphereRadius: number
  sphereCentreY: number
}

export interface SideSolids {
  name: PartName
  /** The way plaster is poured on: +1 from +y, -1 from -y (side B). */
  side: 1 | -1
  /** The finished plaster part, and the same part as poured (with the sanding allowance on top). */
  plaster: Manifold
  poured: Manifold
  /** The plate under the plaster, the piece, the keys, the pegs and the relief cuts. */
  board: Manifold
  floorThickness: number
  /** The two U-walls, and the two clips that join them: a jaw and a handle each, as assembled. */
  walls: [Manifold, Manifold]
  clips: [Manifold, Manifold]
  handles: [Manifold, Manifold]
}

export interface MouldSolids {
  /** The piece, in the same space as the sides. */
  shape: Manifold
  /** Bounds of the whole finished mould (before its chamfers), piece included. */
  block: { min: Vec3; max: Vec3 }
  keys: KeyGeometry | null
  /** x of each relief cut's centre line (they run the length of the board, along z). */
  reliefCuts: number[]
  sides: SideSolids[]
  /** Distinct pieces laid out for printing. */
  print: { name: string; kind: PieceKind; count: number; solid: Manifold }[]
  /** Least draft angle of the piece, degrees (one-piece moulds, which rely on it to let go). */
  draftAngle: number | null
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
 * Relief cuts: one down the axis (so the board can fold and the piece springs out of the plaster) and, where there is
 * room, one each side between the piece and `edge` (the keys, or the walls).
 */
export function reliefCutPositions(radius: number, edge: number, cutWidth: number): number[] {
  const side = (radius + edge) / 2
  return side - radius >= 2 + cutWidth / 2 ? [-side, 0, side] : [0]
}

/** The piece shrunk by the relief skin (a normal offset, then revolved). It runs on past the rim, where no plaster is. */
function insetPiece(api: ManifoldApi, profile: [number, number][], skin: number): Manifold {
  const s = scope()
  const top = profile[profile.length - 1]
  const extended: [number, number][] = [...profile, [top[0], top[1] + 2 * skin + OVERCUT]]
  const section = [...extended, ...[...extended].reverse().map(([r, z]) => [-r, z] as [number, number])]
  const solid = api.Manifold.revolve(s.keep(s.keep(new api.CrossSection([section])).offset(-skin, 'Round')), REVOLVE_SEGMENTS)
  s.free()
  return solid
}

const copy = (x: Manifold) => x.translate([0, 0, 0])
const mirrorY = (x: Manifold) => x.mirror([0, 1, 0])

/** Centres a piece on the bed after an optional turn. */
function onBed(x: Manifold, turn: Vec3): Manifold {
  const turned = x.rotate(turn)
  const bb = turned.boundingBox()
  const placed = turned.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]])
  turned.delete()
  return placed
}
/**
 * Print turns, from cast space. Boards lie plaster-face up; walls stand on their bottom edge. Clip jaws stand on their
 * caps, so their layers run round the C; clip handles lie flat, so their layers run along the pull.
 */
const UPRIGHT: Vec3 = [90, 0, 0]
const ON_CAP: Vec3 = [-90, 0, 0]
const FLAT: Vec3 = [0, 0, 0]

/**
 * Builds the mould as manifolds. The caller owns every returned manifold and must call `deleteSolids`.
 *
 * Every pour uses the same kit (`castingKit`): a **board** carrying the piece, with a peg under each rail to locate the
 * walls and **relief cuts** underneath so it can flex; two **U-walls** that bevel the plaster's corners and bottom edge, lean in at 45° near the top to
 * chamfer the plaster, then rise straight as a collar for the sanding allowance; and two **clips** on the T-rails.
 * After the pour: slide the clips up, pull the walls off sideways (they hook over the chamfer, so they can't lift),
 * lift the plaster off the board, and sand its top back to the chamfer.
 */
export function buildMouldSolids(api: ManifoldApi, project: Project): MouldSolids {
  return project.mouldType === 'one-piece' ? buildOnePiece(api, project) : buildTwoPart(api, project)
}

/**
 * Two sides split on the cup's axis, in cup space: Z up, foot at z = 0; the parting plane is y = 0. The plaster
 * surrounds the piece by `plasterThickness` beside it and below the foot, and is flush with the rim at the top, so the
 * rim opening is the pour hole for now (stage 3 adds a proper one). Side A is cast from +y, side B from -y.
 */
function buildTwoPart(api: ManifoldApi, project: Project): MouldSolids {
  const { Manifold } = api
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const h = project.shape.height
  const t = m.plasterThickness
  const profile = cupProfile(project.shape)
  const radius = maxRadius(profile)
  const half = radius + t
  const shape = cupSolid(api, profile)
  const shapeCut = tmp(cupSolid(api, profile, OVERCUT))
  const keys = keyGeometry(project, radius)
  const reliefCuts = reliefCutPositions(radius, keys.centres[1][0] - m.keyRadius, m.reliefCutWidth)
  const kit = castingKit(api, m, { halfWidth: half, zMin: -t, zMax: h, depth: half, squareRimEdge: true }, tmp)

  // Key tools: the caps that become hollows in A and bumps on B, both clipped to y >= 0.
  const capSlab = kit.box([-half, 0, -t], [half, m.keyDepth + OVERCUT, h])
  const cap = (r: number) =>
    keys.centres.map(([x, z]) => tmp(tmp(tmp(Manifold.sphere(r, KEY_SEGMENTS)).translate([x, keys.sphereCentreY, z])).intersect(capSlab)))
  const pouredA = Manifold.difference([kit.pourSpace, shapeCut, ...cap(keys.sphereRadius)])
  const pouredB = Manifold.union([tmp(tmp(mirrorY(kit.pourSpace)).subtract(shapeCut)), ...cap(keys.sphereRadius - m.keyClearance)])

  // Side B's board holds the key dips, so it is thick enough to leave a floor under them and still sits flat.
  const floorA = m.boxFloorThickness
  const floorB = Math.max(m.boxFloorThickness, m.keyDepth - m.keyClearance + MIN_FLOOR_UNDER_KEY)
  const inset = tmp(insetPiece(api, profile, m.reliefSkin))
  const boardA = kit.makeBoard(pouredA, inset, radius + 2, floorA, reliefCuts)
  // Built facing the same way as side A, then turned to face its own plaster.
  const boardB = tmp(mirrorY(kit.makeBoard(tmp(mirrorY(pouredB)), inset, radius + 2, floorB, reliefCuts)))

  const solids: MouldSolids = {
    shape,
    block: { min: [-half, -half, -t], max: [half, half, h] },
    keys,
    reliefCuts,
    draftAngle: null,
    sides: [
      {
        name: 'side-a',
        side: 1,
        // Finished: sanded flat at the top of the chamfer.
        plaster: pouredA.trimByPlane([0, -1, 0], -half),
        poured: pouredA,
        board: copy(boardA),
        floorThickness: floorA,
        walls: [copy(kit.walls[0]), copy(kit.walls[1])],
        clips: [copy(kit.jaws[0]), copy(kit.jaws[1])],
        handles: [copy(kit.handles[0]), copy(kit.handles[1])],
      },
      {
        name: 'side-b',
        side: -1,
        plaster: pouredB.trimByPlane([0, 1, 0], -half),
        poured: pouredB,
        board: copy(boardB),
        floorThickness: floorB,
        walls: [mirrorY(kit.walls[0]), mirrorY(kit.walls[1])],
        clips: [mirrorY(kit.jaws[0]), mirrorY(kit.jaws[1])],
        handles: [mirrorY(kit.handles[0]), mirrorY(kit.handles[1])],
      },
    ],
    print: [
      { name: 'board-side-a', kind: 'board', count: 1, solid: onBed(boardA, UPRIGHT) },
      { name: 'board-side-b', kind: 'board', count: 1, solid: onBed(boardB, [-90, 0, 0]) },
      // Each side takes one of each: side B's walls are these two swapped over.
      { name: 'wall-left', kind: 'wall', count: 2, solid: onBed(kit.walls[0], UPRIGHT) },
      { name: 'wall-right', kind: 'wall', count: 2, solid: onBed(kit.walls[1], UPRIGHT) },
      { name: 'clip-jaw', kind: 'clip', count: 4, solid: onBed(kit.jaw, ON_CAP) },
      { name: 'clip-handle', kind: 'handle', count: 4, solid: onBed(kit.handle, FLAT) },
    ],
  }
  s.free()
  return solids
}

/**
 * One block of plaster with the cup's outside as its cavity, for a tapered cup that pulls straight out. In cast
 * space: the cup stands rim-down on the board (rim at y = 0, foot at y = height) and plaster covers it, so the
 * poured top becomes the underside of the finished mould.
 */
function buildOnePiece(api: ManifoldApi, project: Project): MouldSolids {
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const h = project.taperedCup.height
  const profile = taperedProfile(project.taperedCup)
  const radius = maxRadius(profile)
  const half = radius + m.plasterThickness
  const depth = h + m.plasterThickness
  /** Cup space (foot at z = 0) to cast space: y = h - z. */
  const toCast = (x: Manifold) => tmp(tmp(x).rotate([90, 0, 0])).translate([0, h, 0])
  const reliefCuts = reliefCutPositions(radius, half, m.reliefCutWidth)
  const kit = castingKit(api, m, { halfWidth: half, zMin: -half, zMax: half, depth, squareRimEdge: false }, tmp)
  const poured = kit.pourSpace.subtract(tmp(toCast(cupSolid(api, profile, OVERCUT))))
  const board = kit.makeBoard(poured, tmp(toCast(insetPiece(api, profile, m.reliefSkin))), h + 2, m.boxFloorThickness, reliefCuts)
  const solids: MouldSolids = {
    shape: toCast(cupSolid(api, profile)),
    block: { min: [-half, 0, -half], max: [half, depth, half] },
    keys: null,
    reliefCuts,
    draftAngle: minDraft(profile),
    sides: [
      {
        name: 'one-piece',
        side: 1,
        plaster: poured.trimByPlane([0, -1, 0], -depth),
        poured,
        board: copy(board),
        floorThickness: m.boxFloorThickness,
        walls: [copy(kit.walls[0]), copy(kit.walls[1])],
        clips: [copy(kit.jaws[0]), copy(kit.jaws[1])],
        handles: [copy(kit.handles[0]), copy(kit.handles[1])],
      },
    ],
    print: [
      { name: 'one-piece-board', kind: 'board', count: 1, solid: onBed(board, UPRIGHT) },
      { name: 'one-piece-wall', kind: 'wall', count: 2, solid: onBed(kit.walls[0], UPRIGHT) },
      { name: 'one-piece-clip-jaw', kind: 'clip', count: 2, solid: onBed(kit.jaw, ON_CAP) },
      { name: 'one-piece-clip-handle', kind: 'handle', count: 2, solid: onBed(kit.handle, FLAT) },
    ],
  }
  s.free()
  return solids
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
  for (const side of s.sides) for (const x of [side.plaster, side.poured, side.board, ...side.walls, ...side.clips, ...side.handles]) x.delete()
  for (const p of s.print) p.solid.delete()
}

/** Builds the mould and returns plain arrays (for the worker, the views and the exports). */
export function buildMould(api: ManifoldApi, project: Project): MouldResult {
  const solids = buildMouldSolids(api, project)
  try {
    const warnings: string[] = []
    const check = (label: string, s: Manifold) => {
      if (s.status() !== 'NoError') warnings.push(`The ${label} is not a valid solid (${s.status()}).`)
      else if (pieceCount(s) !== 1) warnings.push(`The ${label} came out in more than one piece.`)
    }
    const arrays = (s: Manifold, turn?: (x: Manifold) => Manifold) => {
      if (!turn) return toArrays(s)
      const turned = turn(s)
      const a = toArrays(turned)
      turned.delete()
      return a
    }
    // The views are Z-up. A one-piece mould is shown as poured (board down) and as used (opening up).
    const onePiece = project.mouldType === 'one-piece'
    const asPoured = onePiece ? (x: Manifold) => x.rotate([90, 0, 0]) : undefined
    const asUsed = onePiece
      ? (x: Manifold) => {
          const turned = x.rotate([-90, 0, 0])
          const lifted = turned.translate([0, 0, solids.block.max[1]])
          turned.delete()
          return lifted
        }
      : undefined
    const pieces: PieceResult[] = solids.print.map(({ name, kind, count, solid }) => {
      check(name.replace(/-/g, ' '), solid)
      const bb = solid.boundingBox()
      return { name, kind, count, print: toArrays(solid), size: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]) as Vec3 }
    })
    const assembly: PlacedPiece[] = solids.sides.flatMap((s) => [
      { kind: 'board' as const, side: s.name, mesh: arrays(s.board, asPoured) },
      ...s.walls.map((x) => ({ kind: 'wall' as const, side: s.name, mesh: arrays(x, asPoured) })),
      ...s.clips.map((x) => ({ kind: 'clip' as const, side: s.name, mesh: arrays(x, asPoured) })),
      ...s.handles.map((x) => ({ kind: 'handle' as const, side: s.name, mesh: arrays(x, asPoured) })),
    ])
    const parts = solids.sides.map((s) => {
      check(`${s.name} plaster`, s.plaster)
      return { name: s.name, plaster: arrays(s.plaster, asUsed), poured: arrays(s.poured, asPoured), pouredVolume: s.poured.volume() }
    })
    return { shape: arrays(solids.shape, asUsed), parts, pieces, assembly, draftAngle: solids.draftAngle, warnings }
  } finally {
    deleteSolids(solids)
  }
}
