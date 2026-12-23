import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castingKit, FACETS, OVERCUT, scope, type Footprint, type Vec3 } from './casting'
import { AIR, airDepth, BOX_SIZES, EARS, FOOT, FOOT_RING_STEP, MIN_DRAFT, MIN_FLOOR_UNDER_KEY, MIN_SURROUND } from './defaults'
import { castPot } from './pot'
import { extend, extendWell, footDisc, footPlug, footRecess, maxRadius, minDraft, revolve, REVOLVE_SEGMENTS, steepest, withGallery, type Profile } from './shape'
import { checkRelease, wallSolid, type ReleaseCheck } from './wall'
import type { MouldResult, PartName, PieceKind, PieceResult, PlacedPiece, Project } from './types'

const KEY_SEGMENTS = 64

export interface KeyGeometry {
  /**
   * Where the raised keys sit on a side's parting face (x, z), in its own cast space. The hollows are at the same
   * heights on the other side of the pot, at -x.
   */
  centres: [number, number][]
  /** Radius where a key meets the parting face, and how far it reaches in (less than set on a piece too small for it). */
  radius: number
  depth: number
  /** Radius of the sphere whose cap forms the hollow, and the y of its centre (below the parting face). */
  sphereRadius: number
  sphereCentreY: number
}

/** One pour: a plaster part and the PLA kit it is cast in, all in cast space (board top at y = 0, poured from +y). */
export interface PourSolids {
  name: PartName
  foot: Footprint
  /** The finished plaster part, and the same part as poured (with the sanding allowance on top). */
  plaster: Manifold
  poured: Manifold
  /** The plate under the plaster, with the piece, the keys and the relief cuts. */
  board: Manifold
  floorThickness: number
  /** The air valve's loose plug, in its seat. */
  plug: Manifold | null
  /** x of each relief cut's centre line (they run the length of the board, along z). */
  reliefCuts: number[]
  /** The two U-walls, and the two clips that join them: a jaw and a handle each, as assembled. */
  walls: [Manifold, Manifold]
  clips: [Manifold, Manifold]
  handles: [Manifold, Manifold]
  /** Takes cast space to cup space: a turn, then a lift. */
  toCup: { turn: Vec3; lift: number }
}

export interface MouldSolids {
  /** The cup, and everything slip fills (the cup and the slip well), in cup space: Z up, foot at z = 0. */
  shape: Manifold
  cavity: Manifold
  keys: KeyGeometry | null
  pours: PourSolids[]
  /** Distinct pieces laid out for printing. */
  print: { name: string; kind: PieceKind; count: number; solid: Manifold }[]
  /** Least draft angle of the piece, degrees (one-piece moulds, which rely on it to let go). */
  draftAngle: number | null
  /** What the plaster holds on to, and the steepest overhang of the boards' cups, which print standing on their rims. */
  /** The cup's outline without its texture. */
  plain: Profile
  release: ReleaseCheck
  textured: boolean
  /** Both sides of a three-part mould are the same piece. */
  sidesMatch: boolean
  /** An air valve was asked for, but the foot is too small for one. */
  noRoomForAir: boolean
  /** The foot ring asked for is too big for the foot, so it was made smaller. */
  footRingCut: boolean
  /** What to tell the user if the design doesn't fit the fixed box they chose. */
  boxNote: string | null
}

/**
 * Key layout for sides `half` deep and wide, with room for keys from `bottom` to `top`. A key is a spherical cap.
 * Seen face on, each plaster side has its raised keys on the right and its hollows on the left, so either side turned
 * half round the pot's axis fits the other. The raised keys are smaller by `keyClearance` all round.
 */
export function keyGeometry({ mould: m }: Pick<Project, 'mould'>, half: number, bottom: number, top: number): KeyGeometry {
  const r = Math.min(m.keyRadius, (top - bottom) / 2 - 3)
  const d = Math.min(m.keyDepth, r)
  const x = half - m.keyInset
  const [low, high] = [bottom + m.keyInset, top - m.keyInset]
  // A short piece has room for one pair only.
  const heights = high - low >= 2 * r + 4 ? [low, high] : [(bottom + top) / 2]
  const sphereRadius = (r * r + d * d) / (2 * d)
  return {
    centres: heights.map((z): [number, number] => [x, z]),
    radius: r,
    depth: d,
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

/** The piece shrunk by the relief skin (a normal offset, then revolved). `profile` must run on past any open end. */
function insetPiece(api: ManifoldApi, profile: Profile, skin: number): Manifold {
  const s = scope()
  const section = [...profile, ...[...profile].reverse().map(([r, z]): [number, number] => [-r, z])]
  const solid = api.Manifold.revolve(s.keep(s.keep(new api.CrossSection([section])).offset(-skin, 'Round')), REVOLVE_SEGMENTS)
  s.free()
  return solid
}

const copy = (x: Manifold) => x.translate([0, 0, 0])

/** Puts something in cast space where it belongs in cup space. */
export function placeInCup(x: Manifold, { turn, lift }: PourSolids['toCup']): Manifold {
  const turned = x.rotate(turn)
  const placed = turned.translate([0, 0, lift])
  turned.delete()
  return placed
}

/** Centres a piece on the bed after an optional turn. */
function onBed(x: Manifold, turn: Vec3): Manifold {
  const turned = x.rotate(turn)
  const bb = turned.boundingBox()
  const placed = turned.translate([-(bb.min[0] + bb.max[0]) / 2, -(bb.min[1] + bb.max[1]) / 2, -bb.min[2]])
  turned.delete()
  return placed
}
/**
 * Print turns, from cast space. Boards lie plaster-face up, except a mould's side boards (see `ON_RIM`); walls stand on their bottom edge. Clip jaws stand on their
 * caps, so their layers run round the C; clip handles lie flat, so their layers run along the pull.
 */
const UPRIGHT: Vec3 = [90, 0, 0]
const ON_CAP: Vec3 = [-90, 0, 0]
const FLAT: Vec3 = [0, 0, 0]
/** A side board stands on its rim end, so its layers ring the pot and leave no steps down its sides. */
const ON_RIM: Vec3 = [180, 0, 0]

/**
 * Builds the mould as manifolds. The caller owns every returned manifold and must call `deleteSolids`.
 *
 * Every pour uses the same kit (`castingKit`): a **board** carrying the piece, held by a bead round
 * its edge in a groove in the walls, with **relief cuts** underneath so it can flex; two **U-walls** that bevel the plaster's corners and bottom edge,
 * lean in at 45° near the top to chamfer it, then rise straight as a collar for the sanding allowance; and two **clips** on the T-rails.
 * After the pour: slide the clips up, pull the walls off sideways (they hook over the chamfer, so they can't lift),
 * lift the plaster off the board, and sand its top back to the chamfer.
 */
export function buildMouldSolids(api: ManifoldApi, project: Project, detail = 1): MouldSolids {
  return project.mouldType === 'one-piece' ? buildOnePiece(api, project, detail) : buildThreePart(api, project, detail)
}

/**
 * The fixed box to use: the one chosen, or the next size up that the design fits, or none (so it is sized to fit).
 */
function pickBox(m: Project['mould'], fits: (box: (typeof BOX_SIZES)[number]) => boolean): { box: (typeof BOX_SIZES)[number] | null; note: string | null } {
  if (m.boxSize === 'fit') return { box: null, note: null }
  const from = BOX_SIZES.findIndex((b) => b.name === m.boxSize)
  const box = BOX_SIZES.slice(from).find(fits) ?? null
  if (!box) return { box, note: `This design is too big for the ${m.boxSize === 'large' ? 'large box' : 'fixed boxes'}, so its box is sized to fit it.` }
  return { box, note: box.name === m.boxSize ? null : `This design is too big for the ${m.boxSize} box, so it uses the ${box.name} one.` }
}

type Kit = ReturnType<typeof castingKit>

/** Collects one pour's solids, which the caller of `buildMouldSolids` will own. */
function pour(kit: Kit, foot: Footprint, poured: Manifold, rest: Pick<PourSolids, 'name' | 'board' | 'floorThickness' | 'plug' | 'reliefCuts' | 'toCup'>): PourSolids {
  const pair = (p: readonly [Manifold, Manifold]): [Manifold, Manifold] => [copy(p[0]), copy(p[1])]
  return {
    ...rest,
    foot,
    board: copy(rest.board),
    plug: rest.plug && copy(rest.plug),
    poured: copy(poured),
    // Finished: sanded flat at the top of the chamfer.
    plaster: poured.trimByPlane([0, -1, 0], -foot.depth),
    walls: pair(kit.walls),
    clips: pair(kit.jaws),
    handles: pair(kit.handles),
  }
}

/** Adds brim ears to a piece standing on the bed, outside its outline only, so they can't fill a hole in it. */
function withEars(api: ManifoldApi, solid: Manifold): Manifold {
  const { Manifold, CrossSection } = api
  const s = scope()
  const { min, max } = solid.boundingBox()
  const outlines = s.keep(solid.slice(EARS.thickness / 2)).toPolygons()
  const area = (loop: [number, number][]) => loop.reduce((sum, [x, y], i) => sum + x * loop[(i + 1) % loop.length][1] - loop[(i + 1) % loop.length][0] * y, 0) / 2
  // Holes run the other way round, so they have negative areas.
  const outside = s.keep(new CrossSection(outlines.filter((loop) => area(loop) > 0)))
  const inner = s.keep(outside.offset(-EARS.overlap, 'Miter'))
  const discs = [min[0] - EARS.out, max[0] + EARS.out].flatMap((x) => [min[1] - EARS.out, max[1] + EARS.out].map((y) => s.keep(s.keep(CrossSection.circle(EARS.radius, 64)).translate([x, y]))))
  const flat = s.keep(s.keep(CrossSection.union(discs)).subtract(inner))
  const eared = solid.add(s.keep(Manifold.extrude(flat, EARS.thickness)))
  s.free()
  return eared
}

/** The walls and clips for `pours` pours in the same kit. */
const printKit = (api: ManifoldApi, m: Project['mould'], kit: Kit, name: string, pours: number): MouldSolids['print'] => [
  { name: `${name}-wall`, kind: 'wall', count: 2 * pours, solid: onBed(kit.walls[0], UPRIGHT) },
  { name: `${name}-clip-jaw`, kind: 'clip', count: 2 * pours, solid: printJaw(api, m, kit.jaw) },
  { name: `${name}-clip-handle`, kind: 'handle', count: 2 * pours, solid: onBed(kit.handle, FLAT) },
]
/** The jaw stands on its cap, tall and narrow, so it has ears to hold it to the bed. */
function printJaw(api: ManifoldApi, m: Project['mould'], jaw: Manifold): Manifold {
  const standing = onBed(jaw, ON_CAP)
  if (!m.clipBrimEars) return standing
  const eared = withEars(api, standing)
  standing.delete()
  return eared
}
/** The plug prints on its face, so the pot's foot gets the bed's finish. */
const printPlug = (name: string, plug: Manifold | null): MouldSolids['print'] => (plug ? [{ name: `${name}-air-plug`, kind: 'plug', count: 1, solid: onBed(plug, ON_CAP) }] : [])
/** Radius for an air plug in a flat face this wide, or 0 for none. */
const airRadius = (m: Project['mould'], flat: number) => {
  const r = Math.min(AIR.radius, flat - AIR.margin)
  return m.airRelease && r >= AIR.minRadius ? r : 0
}
const printBoard = (name: string, board: Manifold, turn = UPRIGHT): MouldSolids['print'][number] => ({ name: `${name}-board`, kind: 'board', count: 1, solid: onBed(board, turn) })

/**
 * Two sides split on the cup's axis (y = 0), and a foot below them. The sides run from the bottom of the foot part's
 * disc to the top of the slip well, and the piece runs out at both ends: the well at the top, the socket for the disc
 * at the bottom. The foot part's boss hollows out the foot ring. It comes off first, straight down; then the sides
 * pull apart.
 *
 * That is the outside foot. An **inset** foot is a round plug as deep as the plaster is thick, inside the sides, which
 * run down past it. A ridge in them locks into a groove round it, so here the sides come off first.
 */
function buildThreePart(api: ManifoldApi, project: Project, detail: number): MouldSolids {
  const { Manifold } = api
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const t = m.plasterThickness
  const { wall, foot: shape, footRingCut } = castPot(project, detail)
  const cup = wall.plain
  const well = withGallery(cup, m)
  const inset = m.footStyle === 'inset'
  /** The foot part where it fills the sides: smaller by `gap` than the socket it sits in. */
  const plug = (gap: number) => (inset ? footPlug(shape, t, gap) : footDisc(shape, gap))
  const disc = plug(0)
  const recess = footRecess(shape)
  const radius = wall.outer
  const bottom = disc[0][1]
  const endsOf = (profile: Profile) => Math.max(radius, maxRadius(profile), maxRadius(disc))
  // The well and the disc may cut into some of the plaster's thickness, but not into the keys.
  const besideEnds = (ends: number) => ends + Math.max(t * MIN_SURROUND, m.keyInset + m.keyRadius + 2)
  const { box: fixed, note: boxNote } = pickBox(m, (b) => {
    const full = bottom + b.height
    return full >= well[well.length - 1][1] - 1e-6 && b.width / 2 >= Math.max(radius + t * MIN_SURROUND, besideEnds(endsOf(extendWell(well, full))))
  })
  // A fixed box may be taller than the cup needs: the slip well runs on up to its top.
  const inside = fixed ? extendWell(well, bottom + fixed.height) : well
  const top = inside[inside.length - 1][1]
  const ends = endsOf(inside)
  // Full thickness beside the cup, unless the box is fixed.
  const half = fixed ? fixed.width / 2 : Math.max(radius + t, besideEnds(ends))
  const facets = FACETS[m.blockShape]

  // --- Sides: cast space is cup space for side A, and turned half a turn about the axis for side B.
  const sides: Footprint = { halfWidth: half, zMin: bottom, zMax: top, depth: half, squareEnds: true, back: facets.back }
  const keys = keyGeometry(project, half, inset ? sides.zMin : 0, top)
  const reliefCuts = reliefCutPositions(radius, half - m.keyInset - keys.radius, m.reliefCutWidth)
  // Thick enough to keep a floor under the key dips.
  const floor = Math.max(m.boxFloorThickness, keys.depth - m.keyClearance + MIN_FLOOR_UNDER_KEY)
  const kit = castingKit(api, m, sides, floor, tmp)
  const aboveRim = inside.slice(cup.length)
  const formerCut = tmp(wallSolid(api, wall, extend(disc, OVERCUT, 0), extend(aboveRim, 0, OVERCUT)))
  const capSlab = kit.box([-half, 0, sides.zMin], [half, keys.depth + OVERCUT, top])
  const caps = (r: number, side: 1 | -1) =>
    keys.centres.map(([x, z]) => tmp(tmp(tmp(Manifold.sphere(r, KEY_SEGMENTS)).translate([side * x, keys.sphereCentreY, z])).intersect(capSlab)))
  const hollows = caps(keys.sphereRadius, -1)
  // Raised keys reach past the parting face, into the other side.
  const bumps = caps(keys.sphereRadius - m.keyClearance, 1).map((x) => tmp(x.mirror([0, 1, 0])))
  const pourAround = (cut: Manifold) => tmp(Manifold.union([tmp(Manifold.difference([tmp(kit.pourSpace.subtract(cut)), ...hollows])), ...bumps]))
  const poured = pourAround(formerCut)
  // Side B is the same piece, unless the texture differs from front to back.
  const pouredB = wall.sidesMatch ? poured : pourAround(tmp(formerCut.rotate([0, 0, 180])))
  const past = 2 * m.reliefSkin + OVERCUT
  const piece = { inset: tmp(insetPiece(api, extend([...disc, ...wall.inner, ...aboveRim], past, past), m.reliefSkin)), top: ends + 2 }
  const board = kit.makeBoard(poured, piece, reliefCuts)
  const boardB = wall.sidesMatch ? board : kit.makeBoard(pouredB, piece, reliefCuts)

  // --- Foot: poured from below, so its board lies against its top face, at z = -sunk, with what stands above that
  // face (the disc, or only the foot ring's boss) sunk into it.
  const sunk = inset ? 0 : FOOT.discHeight
  const across = inset ? shape.footDiameter / 2 - FOOT.discGap : half
  const foot: Footprint = { halfWidth: across, zMin: -across, zMax: across, depth: t, squareEnds: false, ...(inset ? { round: { groove: FOOT.lock } } : { outline: facets.sides }) }
  /** The deepest face of the board: the middle of the pot's foot. */
  const footFace = -sunk - shape.footRingDepth
  const airFoot = airRadius(m, recess.length > 0 ? recess[0][0] : shape.footDiameter / 2)
  // In a fixed box the board's thickness, and so its walls' height, changes only in steps with the foot ring's depth.
  const steady = fixed !== null && !inset
  const deepest = steady ? sunk + FOOT_RING_STEP * Math.max(1, Math.ceil(shape.footRingDepth / FOOT_RING_STEP)) : -footFace
  const floorFoot = Math.max(m.boxFloorThickness, FOOT.minFloor + deepest, airFoot > 0 || (steady && m.airRelease) ? airDepth(m.airSocketDiameter) + deepest : 0)
  const footKit = castingKit(api, m, foot, floorFoot, tmp)
  const footToCup: PourSolids['toCup'] = { turn: [-90, 0, 0], lift: -sunk }
  // The boss's outline is the recess's, read from the ring up to the middle.
  const hollow = [...recess].reverse()
  const above = inset ? hollow : [...plug(FOOT.discGap), ...hollow]
  const boss = above.length > 0 ? [tmp(tmp(tmp(revolve(api, extend(above, OVERCUT, 0))).rotate([90, 0, 0])).translate([0, -sunk, 0]))] : []
  const pouredFoot = tmp(Manifold.union([footKit.pourSpace, ...boss]))
  // No relief cuts: the sunken shape stops this board folding, and its tapers let go without.
  const valve = airFoot > 0 ? footKit.airValve(footFace, airFoot) : undefined
  const boardFoot = footKit.makeBoard(pouredFoot, undefined, [], valve)

  const solids: MouldSolids = {
    shape: wallSolid(api, wall, recess),
    cavity: wallSolid(api, wall, recess, aboveRim),
    keys,
    plain: cup,
    release: checkRelease(wall, 'sides'),
    textured: wall.textured,
    sidesMatch: wall.sidesMatch,
    draftAngle: null,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    footRingCut,
    pours: [
      pour(kit, sides, poured, { name: 'side-a', board, floorThickness: floor, plug: null, reliefCuts, toCup: { turn: [0, 0, 0], lift: 0 } }),
      pour(kit, sides, pouredB, { name: 'side-b', board: boardB, floorThickness: floor, plug: null, reliefCuts, toCup: { turn: [0, 0, 180], lift: 0 } }),
      pour(footKit, foot, pouredFoot, { name: 'foot', board: boardFoot, floorThickness: floorFoot, plug: valve?.plug ?? null, reliefCuts: [], toCup: footToCup }),
    ],
    print: [...(wall.sidesMatch ? [{ ...printBoard('side', board, ON_RIM), count: 2 }] : [printBoard('side-a', board, ON_RIM), printBoard('side-b', boardB, ON_RIM)]), ...printKit(api, m, kit, 'side', 2), printBoard('foot', boardFoot), ...printPlug('foot', valve?.plug ?? null), ...printKit(api, m, footKit, 'foot', 1)],
  }
  s.free()
  return solids
}

/**
 * One block of plaster with the cup's outside as its cavity, for a tapered cup that pulls straight out. The cup stands
 * upside down on its slip well on the board (the well's top at y = 0) and plaster covers it, so the poured top becomes
 * the underside of the finished mould.
 */
function buildOnePiece(api: ManifoldApi, project: Project, detail: number): MouldSolids {
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const t = m.plasterThickness
  const { wall } = castPot(project, detail)
  const cup = wall.plain
  const inside = withGallery(cup, m)
  const top = inside[inside.length - 1][1]
  const aboveRim = inside.slice(cup.length)
  const well = Math.max(wall.outer, maxRadius(inside))
  const least = t * MIN_SURROUND
  const { box: fixed, note: boxNote } = pickBox(m, (b) => b.width / 2 >= well + least && b.depth >= top + least)
  const half = fixed ? fixed.width / 2 : Math.max(wall.outer + t, well + least)
  // In a fixed box, spare depth goes into the plaster under the foot.
  const foot: Footprint = { halfWidth: half, zMin: -half, zMax: half, depth: fixed ? fixed.depth : top + t, squareEnds: false, outline: FACETS[m.blockShape].whole }
  /** Cup space to cast space: y = top - z. */
  const toCast = (x: Manifold) => tmp(tmp(tmp(x).rotate([90, 0, 0])).translate([0, top, 0]))
  const reliefCuts = reliefCutPositions(well, half, m.reliefCutWidth)
  const kit = castingKit(api, m, foot, m.boxFloorThickness, tmp)
  const poured = tmp(kit.pourSpace.subtract(toCast(wallSolid(api, wall, [], extend(aboveRim, 0, OVERCUT)))))
  const inset = toCast(insetPiece(api, extend([...wall.inner, ...aboveRim], 0, 2 * m.reliefSkin + OVERCUT), m.reliefSkin))
  // In the flat of the cup's foot, which is the highest face of the board and the deepest in the plaster.
  const air = airRadius(m, cup[0][0])
  const valve = air > 0 ? kit.airValve(top, air) : undefined
  const board = kit.makeBoard(poured, { inset, top: top + 2 }, reliefCuts, valve)
  const release = checkRelease(wall, 'up')
  const solids: MouldSolids = {
    shape: wallSolid(api, wall),
    cavity: wallSolid(api, wall, [], aboveRim),
    keys: null,
    plain: cup,
    release,
    textured: wall.textured,
    sidesMatch: true,
    draftAngle: release.leastDraft,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    footRingCut: false,
    pours: [pour(kit, foot, poured, { name: 'one-piece', board, floorThickness: m.boxFloorThickness, plug: valve?.plug ?? null, reliefCuts, toCup: { turn: [-90, 0, 0], lift: top } })],
    print: [printBoard('one-piece', board), ...printPlug('one-piece', valve?.plug ?? null), ...printKit(api, m, kit, 'one-piece', 1)],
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
  s.cavity.delete()
  for (const p of s.pours) for (const x of [p.plaster, p.poured, p.board, ...(p.plug ? [p.plug] : []), ...p.walls, ...p.clips, ...p.handles]) x.delete()
  for (const p of s.print) p.solid.delete()
}

/** Builds the mould and returns plain arrays (for the worker, the views and the exports). */
export function buildMould(api: ManifoldApi, project: Project, detail = 1): MouldResult {
  const solids = buildMouldSolids(api, project, detail)
  try {
    const warnings: string[] = []
    const { release, textured } = solids
    const plainOverhang = steepest(solids.plain)
    if (release.steepest > 45.05) {
      const why = plainOverhang > 45 ? 'The cup spreads out steeply below its rim' : 'The texture has ledges steeper than 45°'
      if (project.mouldType === 'one-piece') warnings.push(`${why}, so its board will need supports.`)
      else warnings.push(`${why}, so the side boards will need supports.`)
    }
    if (project.mouldType === 'three-part' && release.locking) {
      const pattern = ['waves', 'verticalWaves', 'alternative'].includes(project.pot.texture.type) ? 'use fewer waves' : 'make the pattern bigger'
      warnings.push(`The texture locks into the mould near the seam. Lower the amplitude, ${pattern}, or widen the seam fade.`)
    }
    if (solids.draftAngle !== null) {
      const plainDraft = minDraft(solids.plain)
      const least = Math.max(0, solids.draftAngle).toFixed(1)
      if (plainDraft < -0.05) warnings.push("This shape gets narrower on the way up, so it won't lift out of a one-piece mould. Change to a three-part mould, or make it widen all the way to the rim.")
      else if (textured && solids.draftAngle < -0.05) warnings.push('The texture stops this pot lifting out of a one-piece mould. Change to a three-part mould, or lower the amplitude and make the edge fade taller.')
      else if (solids.draftAngle < MIN_DRAFT - 0.05) warnings.push(`This ${textured ? 'texture leaves a taper of' : 'shape tapers by'} only ${least}° in places, so it may stick in a one-piece mould. Give it at least ${MIN_DRAFT}°, or change to a three-part mould.`)
    }
    if (solids.footRingCut) warnings.push('The foot ring is too big for this foot, so it has been made smaller.')
    if (solids.boxNote) warnings.push(solids.boxNote)
    if (solids.noRoomForAir) warnings.push('The foot is too small for the air release, so it has been left out.')
    const check = (label: string, s: Manifold) => {
      if (s.status() !== 'NoError') warnings.push(`The ${label} is not a valid solid (${s.status()}).`)
      else if (pieceCount(s) !== 1) warnings.push(`The ${label} came out in more than one piece.`)
    }
    const placed = (x: Manifold, to: PourSolids['toCup']) => {
      const at = placeInCup(x, to)
      const a = toArrays(at)
      at.delete()
      return a
    }
    // Plaster is shown where it belongs round the cup. A one-piece mould is shown board-down while it is poured.
    const asPoured = (p: PourSolids): PourSolids['toCup'] => (p.name === 'one-piece' ? { turn: UPRIGHT, lift: 0 } : p.toCup)
    const pieces: PieceResult[] = solids.print.map(({ name, kind, count, solid }) => {
      check(name.replace(/-/g, ' '), solid)
      const bb = solid.boundingBox()
      return { name, kind, count, print: toArrays(solid), size: [0, 1, 2].map((i) => bb.max[i] - bb.min[i]) as Vec3 }
    })
    const assembly: PlacedPiece[] = solids.pours.flatMap((p) => {
      const place = (kind: PieceKind) => (x: Manifold): PlacedPiece => ({ kind, side: p.name, mesh: placed(x, asPoured(p)) })
      return [place('board')(p.board), ...(p.plug ? [place('plug')(p.plug)] : []), ...p.walls.map(place('wall')), ...p.clips.map(place('clip')), ...p.handles.map(place('handle'))]
    })
    const parts = solids.pours.map((p) => {
      check(`${p.name} plaster`, p.plaster)
      return { name: p.name, plaster: placed(p.plaster, p.toCup), poured: placed(p.poured, asPoured(p)), pouredVolume: p.poured.volume() }
    })
    return { shape: toArrays(solids.shape), parts, pieces, assembly, draftAngle: solids.draftAngle, locking: solids.release.locking, sidesMatch: solids.sidesMatch, warnings }
  } finally {
    deleteSolids(solids)
  }
}
