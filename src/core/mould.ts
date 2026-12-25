import type { CrossSection, Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castingKit, chamferFor, FACETS, footOutline, OVERCUT, seamLength, scope, type Footprint, type Vec3 } from './casting'
import { AIR, airDepth, BOX_SIZES, EARS, FOOT, FOOT_RING_STEP, HOLLOW, MIN_DRAFT, MIN_FLOOR_UNDER_KEY, MIN_SURROUND, RAIL, RELIEF_CUTS, SEAL, SEAM, sideCount } from './defaults'
import { hollowOut, type Grips } from './hollow'
import { cutsFlat, goesOutward } from './textures'
import { boxName } from './lettering'
import { boxWords } from './plaster'
import { castPot, recessDepth } from './pot'
import { extend, extendWell, footDisc, footPlug, maxRadius, minDraft, revolve, REVOLVE_SEGMENTS, steepest, withGallery, type Profile } from './shape'
import { checkRelease, wallSolid, type ReleaseCheck } from './wall'
import type { MouldResult, PartName, PieceKind, PieceResult, PlacedPiece, Project } from './types'

const KEY_SEGMENTS = 64

export interface KeyGeometry {
  /**
   * Where the raised keys sit on a side's right parting face: how far out from the pot's axis, and z. The hollows are
   * at the same places on its left face.
   */
  centres: [number, number][]
  /** Radius where a key meets the parting face, and how far it reaches in (less than set on a piece too small for it). */
  radius: number
  depth: number
  /** How much smaller the raised keys are, all round. */
  clearance: number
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
  /** Where the board bends when it is flexed, x in cast space. */
  bends: number[]
  /** The finger holes of a hollow board, or null if there is no room for them. */
  grips?: Grips | null
  /** The two U-walls, and the two clips that join them: a jaw and a handle each, as assembled. */
  walls: [Manifold, Manifold]
  /** What slots onto the left wall of a fixed box to say how much plaster it takes. */
  label: Manifold | null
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
  /** The cup's outline without its texture. */
  plain: Profile
  /** What the plaster holds on to, and the steepest overhang of the boards' cups, which print standing on their rims. */
  release: ReleaseCheck
  textured: boolean
  /** All the sides are the same piece. */
  sidesMatch: boolean
  /** An air valve was asked for, but the foot is too small for one. */
  noRoomForAir: boolean
  /** The foot ring asked for is too big for the foot, so it was made smaller. */
  footRingCut: boolean
  footRingStraightened: boolean
  /** Some walls are too small to write the plaster amounts on. */
  noRoomForAmounts: boolean
  /** What to tell the user if the design doesn't fit the fixed box they chose. */
  boxNote: string | null
}

/**
 * Key layout for parting faces `half` long from the pot's axis, with room for keys from `bottom` to `top`. A key is a
 * spherical cap. Seen face on, each plaster side has its raised keys on the right and its hollows on the left, so every
 * side fits the next one round the pot's axis. The raised keys are smaller by `clearance` all round: `keyClearance`, but
 * never more than half the depth, or a shallow key would have nothing left to raise.
 */
export function keyGeometry({ mould: m }: Pick<Project, 'mould'>, half: number, bottom: number, top: number, steepest = Infinity): KeyGeometry {
  const r = Math.min(m.keyRadius, (top - bottom) / 2 - 3)
  const d = Math.min(m.keyDepth, r, r * steepest)
  const x = half - m.keyInset
  const [low, high] = [bottom + m.keyInset, top - m.keyInset]
  // A short piece has room for one pair only.
  const heights = high - low >= 2 * r + 4 ? [low, high] : [(bottom + top) / 2]
  const sphereRadius = (r * r + d * d) / (2 * d)
  return {
    centres: heights.map((z): [number, number] => [x, z]),
    radius: r,
    depth: d,
    clearance: Math.min(m.keyClearance, d / 2),
    sphereRadius,
    sphereCentreY: d - sphereRadius,
  }
}

/**
 * Relief cuts, evenly spaced across a board `half` wide each side of the axis: one is in the middle, two are a third of
 * the way in from each edge, and so on. A narrow board has room for fewer.
 */
export function reliefCutPositions(half: number, { reliefCutCount, reliefCutWidth }: Pick<Project['mould'], 'reliefCutCount' | 'reliefCutWidth'>): number[] {
  const room = Math.floor((2 * half) / (reliefCutWidth + RELIEF_CUTS.between)) - 1
  const count = Math.min(reliefCutCount, Math.max(1, room))
  return Array.from({ length: count }, (_, i) => half * ((2 * (i + 1)) / (count + 1) - 1))
}

/** The piece shrunk by the relief skin (a normal offset, then revolved). `profile` must run on past any open end. */
function insetPiece(api: ManifoldApi, profile: Profile, skin: number): Manifold {
  const s = scope()
  const section = [...profile, ...[...profile].reverse().map(([r, z]): [number, number] => [-r, z])]
  const solid = api.Manifold.revolve(s.keep(s.keep(new api.CrossSection([section])).offset(-skin, 'Round', 2, 64)), REVOLVE_SEGMENTS)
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
  return project.mouldType === 'one-piece' ? buildOnePiece(api, project, detail) : buildSides(api, project, detail)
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

type Kit = Omit<ReturnType<typeof castingKit>, 'written'> & { label?: Manifold | null; labelPrint?: Manifold | null; fits?: boolean }

/** A kit with the plaster and water for `volume` mm³ on its walls, or on a label for them. */
function withAmounts(kit: ReturnType<typeof castingKit>, project: Project, name: string | null, volume: number): Kit {
  if (!project.mould.amountsOnWalls) return kit
  const { walls, label, print, fits } = kit.written(boxWords(name, volume, project.plaster, boxName(project.name)))
  return { ...kit, walls, label, labelPrint: print, fits }
}

const SIDE_NAMES = ['side-a', 'side-b', 'side-c', 'side-d'] as const
/** Least taper left on a key when its side pulls off a sloping parting face. */
const KEY_DRAFT = (8 * Math.PI) / 180

/** Collects one pour's solids, which the caller of `buildMouldSolids` will own. */
function pour(kit: Kit, foot: Footprint, poured: Manifold, rest: Pick<PourSolids, 'name' | 'board' | 'floorThickness' | 'plug' | 'reliefCuts' | 'bends' | 'grips' | 'toCup'>): PourSolids {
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
    label: kit.label ? copy(kit.label) : null,
    clips: pair(kit.jaws),
    handles: pair(kit.handles),
  }
}

/** Where a brim ear's neck meets a piece on the bed, and which way it goes from there (a unit vector). */
interface EarRoot { at: Point; way: Point }
type Point = [number, number]

/** The point of a piece's `edges` nearest `corner`, and straight out from there. */
function cornerRoot(edges: Point[][], corner: Point, middle: Point): EarRoot {
  let [at, away]: [Point, number] = [corner, Infinity]
  for (const edge of edges)
    edge.forEach(([x0, y0], i) => {
      const [x1, y1] = edge[(i + 1) % edge.length]
      const [dx, dy] = [x1 - x0, y1 - y0]
      const t = Math.min(1, Math.max(0, ((corner[0] - x0) * dx + (corner[1] - y0) * dy) / (dx * dx + dy * dy || 1)))
      const p: Point = [x0 + t * dx, y0 + t * dy]
      const d = Math.hypot(corner[0] - p[0], corner[1] - p[1])
      if (d < away) [at, away] = [p, d]
    })
  // On a sharp corner, straight out is halfway between its sides.
  const way: Point = away > 0.1 ? [(corner[0] - at[0]) / away, (corner[1] - at[1]) / away] : [Math.sign(corner[0] - middle[0]) * Math.SQRT1_2, Math.sign(corner[1] - middle[1]) * Math.SQRT1_2]
  return { at, way }
}

/** At every corner of a piece's box: `x` and `y` are where that starts and ends. */
const cornerRoots = (edges: Point[][], x: Point, y: Point): EarRoot[] => x.flatMap((cx) => y.map((cy) => cornerRoot(edges, [cx, cy], [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2])))

/**
 * A wall's: on the side of each rail's bead, away from the `seam` where the wall meets the next one, and at its two far
 * corners, which the rails stand out past. None is in the seam or where the board goes.
 */
const wallRoots = (seam: number) => (edges: Point[][], [x0, x1]: Point, [y0, y1]: Point): EarRoot[] => [
  ...[y0 + EARS.neck / 2, y1 - EARS.neck / 2].map((y): EarRoot => ({ at: [seam + RAIL.flange + RAIL.beadProud, y], way: [1, 0] })),
  ...[y0 + RAIL.length, y1 - RAIL.length].map((y) => cornerRoot(edges, [x1, y], [(x0 + x1) / 2, (y0 + y1) / 2])),
]

/**
 * A side board's, `floor` thick: at the ends of its back, and inside its shell if it is hollow, halfway round on each
 * side. The pot's axis is at x = 0. None touch the side the plaster is cast on, or stand in a groove.
 */
const boardRoots = (solid: Manifold, floor: number) => (_: Point[][], __: Point, [, back]: Point): EarRoot[] => {
  const strip = solid.trimByPlane([0, 1, 0], back - 0.05)
  const low = strip.slice(0.01)
  const { min, max } = low.bounds()
  low.delete()
  strip.delete()
  const ends = [min[0] + EARS.neck, max[0] - EARS.neck].map((x): EarRoot => ({ at: [x, back], way: [0, 1] }))
  const [axis, k, from] = [back - floor, Math.SQRT1_2, HOLLOW.rise * 1.5]
  // From just past a bar's top, out through the shell, which is at least twice `SEAL.in` thick here.
  const hits = solid.rayCast([from * k, axis - from * k, 0.01], [500 * k, axis - 500 * k, 0.01]).map((hit) => hit.position[0] / k).sort((a, b) => a - b)
  if (hits.length < 2 || hits[hits.length - 1] - hits[0] < 2 * SEAL.in - 0.5) return ends
  return [...ends, ...[1, -1].map((side): EarRoot => ({ at: [side * hits[0] * k, axis - hits[0] * k], way: [-side * k, k] }))]
}

/**
 * Adds brim ears to a piece standing on the bed if it has little plastic there for its height, and takes over `solid`.
 * Each is a whole disc clear of the piece, on a narrow neck from one of `roots`.
 */
function withEars(api: ManifoldApi, m: Project['mould'], solid: Manifold, roots: (edges: Point[][], x: Point, y: Point) => EarRoot[], radius = EARS.radius): Manifold {
  if (!m.brimEars) return solid
  const { Manifold, CrossSection } = api
  const s = scope()
  // Right at the bed, where a groove in its end is widest.
  const contact = s.keep(solid.slice(0.01))
  if (contact.area() >= EARS.steady * solid.boundingBox().max[2]) {
    s.free()
    return solid
  }
  const { min, max } = contact.bounds()
  const near = s.keep(contact.offset(EARS.gap - 0.05, 'Miter'))
  const ears: CrossSection[] = []
  for (const { at, way } of roots(contact.toPolygons() as Point[][], [min[0], max[0]], [min[1], max[1]])) {
    for (let r = radius; r >= EARS.least; r -= 0.5) {
      const out = EARS.gap + r
      const disc = s.keep(s.keep(CrossSection.circle(r, 64)).translate([at[0] + way[0] * out, at[1] + way[1] * out]))
      // Clear of the piece and of the other ears, so that each comes off by itself.
      const room = s.keep(disc.offset(EARS.gap / 2, 'Round'))
      if (s.keep(disc.intersect(near)).area() > 0.01 || ears.some((e) => s.keep(e.intersect(room)).area() > 0.01)) continue
      const long = EARS.overlap + EARS.gap + 0.5
      const neck = s.keep(s.keep(s.keep(CrossSection.square([long, EARS.neck])).translate([-EARS.overlap, -EARS.neck / 2])).rotate((Math.atan2(way[1], way[0]) * 180) / Math.PI))
      ears.push(s.keep(disc.add(s.keep(neck.translate(at)))))
      break
    }
  }
  const eared = solid.add(s.keep(Manifold.extrude(s.keep(CrossSection.union(ears)), EARS.thickness)))
  s.free()
  solid.delete()
  return eared
}
/** A wall as it prints, turned so that the letters face you in the Pieces view. Its tongue stands out past the seam. */
function printWall(api: ManifoldApi, m: Project['mould'], wall: Manifold): Manifold {
  const standing = onBed(wall, [90, 0, 180])
  return withEars(api, m, standing, wallRoots(standing.boundingBox().min[0] + SEAM.height))
}

/** The walls and clips for `pours` pours in the same kit. */
const printKit = (api: ManifoldApi, m: Project['mould'], kit: Kit, name: string, pours: number): MouldSolids['print'] => [
  { name: `${name}-wall`, kind: 'wall', count: 2 * pours, solid: printWall(api, m, kit.walls[0]) },
  ...(kit.labelPrint ? [{ name: `${name}-label`, kind: 'label' as const, count: pours, solid: copy(kit.labelPrint) }] : []),
  { name: `${name}-clip-jaw`, kind: 'clip', count: 2 * pours, solid: withEars(api, m, onBed(kit.jaw, ON_CAP), cornerRoots, EARS.jawRadius) },
  { name: `${name}-clip-handle`, kind: 'handle', count: 2 * pours, solid: onBed(kit.handle, FLAT) },
]
/** The plug prints on its face, so the pot's foot gets the bed's finish. */
const printPlug = (name: string, plug: Manifold | null): MouldSolids['print'] => (plug ? [{ name: `${name}-air-plug`, kind: 'plug', count: 1, solid: onBed(plug, ON_CAP) }] : [])
/** Radius for an air plug in a flat face this wide, or 0 for none. */
const airRadius = (m: Project['mould'], flat: number) => {
  const r = Math.min(AIR.radius, flat - AIR.margin)
  return m.airRelease && r >= AIR.minRadius ? r : 0
}
const printBoard = (api: ManifoldApi, m: Project['mould'], name: string, board: Manifold, turn = UPRIGHT, floor?: number): MouldSolids['print'][number] => {
  const solid = onBed(board, turn)
  return { name: `${name}-board`, kind: 'board', count: 1, solid: withEars(api, m, solid, floor === undefined ? cornerRoots : boardRoots(solid, floor)) }
}

/**
 * Two, three or four matching sides that meet on the cup's axis, and a foot below them. Two are split at y = 0. More
 * than two are cast in a valley: their parting faces slope up from the axis, at 30° for three and 45° for four, on
 * wedges that belong to the board, so the walls and clips are the ones two sides use. The sides run from the bottom of the foot part's
 * disc to the top of the slip well, and the piece runs out at both ends: the well at the top, the socket for the disc
 * at the bottom. The foot part's boss hollows out the foot ring. It comes off first, straight down; then the sides
 * pull apart.
 *
 * That is the outside foot. An **inset** foot is a round plug as deep as the plaster is thick, inside the sides, which
 * run down past it. A ridge in them locks into a groove round it, so here the sides come off first.
 */
function buildSides(api: ManifoldApi, project: Project, detail: number): MouldSolids {
  const { Manifold } = api
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const t = m.plasterThickness
  const count = sideCount(project.mouldType)
  const { wall, footDiameter, recess, footRingCut, footRingStraightened } = castPot(project, detail)
  const shape = { footDiameter }
  const ringDepth = recessDepth(recess)
  const cup = wall.plain
  const well = withGallery(cup, m, wall.rim)
  const inset = m.footStyle === 'inset'
  /** The foot part where it fills the sides: smaller by `gap` than the socket it sits in. */
  const plug = (gap: number) => (inset ? footPlug(shape, t, gap) : footDisc(shape, gap))
  const disc = plug(0)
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

  // --- Sides: cast space is cup space for side A, and turned about the axis for the others.
  const sides: Footprint = { halfWidth: half, zMin: bottom, zMax: top, depth: half, squareEnds: true, back: facets.back, shared: fixed !== null, ...(m.hollowBoards ? { seals: [disc[0][0] - SEAL.in, inside[inside.length - 1][0] - SEAL.in] } : {}) }
  /** How far the parting faces slope up from flat. */
  const slope = Math.PI / 2 - Math.PI / count
  // On a slope a key needs to be shallower to pull straight off.
  const keys = keyGeometry(project, seamLength(m.blockShape, half, chamferFor(m, sides), slope), inset ? sides.zMin : 0, top, slope > 0 ? Math.tan((Math.PI / 2 - slope - KEY_DRAFT) / 2) : undefined)
  const reliefCuts = m.hollowBoards ? [] : reliefCutPositions(half - chamferFor(m, sides), m)
  // Thick enough to keep a floor under the key dips.
  const floor = Math.max(m.boxFloorThickness, keys.depth - keys.clearance + MIN_FLOOR_UNDER_KEY)
  const kit = castingKit(api, m, sides, floor, tmp)
  const aboveRim = inside.slice(cup.length)
  const formerCut = tmp(wallSolid(api, wall, extend(disc, OVERCUT, 0), extend(aboveRim, 0, OVERCUT)))
  const valley = count > 2 ? kit.valley(slope) : null
  const capSlab = kit.box([-2 * half, 0, sides.zMin], [2 * half, keys.depth + OVERCUT, top])
  /** From a flat parting face to the sloping one on the right (1) or the left (-1). */
  const onSlope = (x: Manifold, side: 1 | -1) => (valley ? tmp(x.rotate([0, 0, (side * slope * 180) / Math.PI])) : x)
  const caps = (r: number, side: 1 | -1) =>
    keys.centres.map(([x, z]) => tmp(tmp(tmp(Manifold.sphere(r, KEY_SEGMENTS)).translate([side * x, keys.sphereCentreY, z])).intersect(capSlab)))
  const hollows = caps(keys.sphereRadius, -1).map((x) => onSlope(x, -1))
  // Raised keys reach past the parting face, into the other side.
  const bumps = caps(keys.sphereRadius - keys.clearance, 1).map((x) => onSlope(tmp(x.mirror([0, 1, 0])), 1))
  // The board has a dip for each raised key. Relief cuts stay the skin away from it.
  const dips = keys.centres.map(([x, z]) => onSlope(tmp(tmp(Manifold.sphere(keys.sphereRadius - keys.clearance + m.reliefSkin, KEY_SEGMENTS)).translate([x, -keys.sphereCentreY, z])), 1))
  const pourAround = (cut: Manifold) => tmp(Manifold.union([tmp(Manifold.difference([tmp(kit.pourSpace.subtract(cut)), ...(valley ? [valley.space] : []), ...hollows])), ...bumps]))
  const past = 2 * m.reliefSkin + OVERCUT
  const piece = { inset: tmp(insetPiece(api, extend([...disc, ...wall.inner, ...aboveRim], past, past), m.reliefSkin)), top: valley ? half - kit.chamfer - 0.01 : ends + 2 }
  // Offsetting the outline inwards takes the shell's thickness off its ends too, and the shell is thicker there for the bead.
  const spare = 2 * Math.max(m.shellThickness, 2 * SEAL.in)
  const hollowed = m.hollowBoards ? hollowOut(api, { profile: extend([...disc, ...wall.inner, ...aboveRim], spare, spare), shell: m.shellThickness, zMin: bottom, zMax: top, floor, slope }) : null
  if (hollowed) tmp(hollowed.cut)
  // Every side is the same piece, unless the texture differs from one to the next.
  const cast = Array.from({ length: wall.sidesMatch ? 1 : count }, (_, i) => {
    const poured = pourAround(i === 0 ? formerCut : tmp(formerCut.rotate([0, 0, (-360 * i) / count])))
    return { poured, board: kit.makeBoard(poured, piece, reliefCuts, undefined, valley ?? undefined, dips, hollowed?.cut) }
  })

  // --- Foot: poured from below, so its board lies against its top face, at z = -sunk, with what stands above that
  // face (the disc, or only the foot ring's boss) sunk into it.
  const sunk = inset ? 0 : FOOT.discHeight
  const across = inset ? footDiameter / 2 - FOOT.discGap : half
  // In a fixed box the board's thickness, and so its walls' height, changes only in steps with the foot ring's depth.
  const steady = fixed !== null && !inset
  const foot: Footprint = { halfWidth: across, zMin: -across, zMax: across, depth: t, squareEnds: false, shared: steady, ...(inset ? { round: { groove: FOOT.lock } } : { outline: footOutline(m.blockShape, count) }) }
  /** The board's face in the middle of the pot's foot. */
  const footFace = -sunk - (recess[0]?.[1] ?? 0)
  const airFoot = airRadius(m, recess[0]?.[0] ?? footDiameter / 2)
  const deepest = steady ? sunk + FOOT_RING_STEP * Math.max(1, Math.ceil(ringDepth / FOOT_RING_STEP)) : sunk + ringDepth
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

  // The sides share their walls, so if they differ there is enough for the biggest.
  const sideKit = withAmounts(kit, project, 'SIDE', Math.max(...cast.map((x) => x.poured.volume())))
  const lowKit = withAmounts(footKit, project, 'FOOT', pouredFoot.volume())

  const solids: MouldSolids = {
    shape: wallSolid(api, wall, recess),
    cavity: wallSolid(api, wall, recess, aboveRim),
    keys,
    plain: cup,
    release: checkRelease(wall, count),
    textured: wall.textured,
    sidesMatch: wall.sidesMatch,
    draftAngle: null,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    footRingCut,
    footRingStraightened,
    noRoomForAmounts: sideKit.fits === false || lowKit.fits === false,
    pours: [
      ...SIDE_NAMES.slice(0, count).map((name, i) => {
        const { poured, board } = cast[i] ?? cast[0]
        return pour(sideKit, sides, poured, { name, board, floorThickness: floor, plug: null, reliefCuts, grips: hollowed?.grips, bends: hollowed ? [0] : reliefCuts, toCup: { turn: [0, 0, (360 * i) / count], lift: 0 } })
      }),
      pour(lowKit, foot, pouredFoot, { name: 'foot', board: boardFoot, floorThickness: floorFoot, plug: valve?.plug ?? null, reliefCuts: [], bends: [], toCup: footToCup }),
    ],
    print: [...(wall.sidesMatch ? [{ ...printBoard(api, m, 'side', cast[0].board, ON_RIM, floor), count }] : cast.map(({ board }, i) => printBoard(api, m, SIDE_NAMES[i], board, ON_RIM, floor))), ...printKit(api, m, sideKit, 'side', count), printBoard(api, m, 'foot', boardFoot), ...printPlug('foot', valve?.plug ?? null), ...printKit(api, m, lowKit, 'foot', 1)],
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
  const { wall, recess, footRingCut, footRingStraightened } = castPot(project, detail)
  const cup = wall.plain
  const inside = withGallery(cup, m, wall.rim)
  const top = inside[inside.length - 1][1]
  const aboveRim = inside.slice(cup.length)
  const well = Math.max(wall.outer, maxRadius(inside))
  const least = t * MIN_SURROUND
  const { box: fixed, note: boxNote } = pickBox(m, (b) => b.width / 2 >= well + least && b.depth >= top + least)
  const half = fixed ? fixed.width / 2 : Math.max(wall.outer + t, well + least)
  // In a fixed box, spare depth goes into the plaster under the foot.
  const foot: Footprint = { halfWidth: half, zMin: -half, zMax: half, depth: fixed ? fixed.depth : top + t, squareEnds: false, outline: FACETS[m.blockShape].whole, shared: fixed !== null }
  /** Cup space to cast space: y = top - z. */
  const toCast = (x: Manifold) => tmp(tmp(tmp(x).rotate([90, 0, 0])).translate([0, top, 0]))
  const reliefCuts = reliefCutPositions(half - chamferFor(m, foot), m)
  const kit = castingKit(api, m, foot, m.boxFloorThickness, tmp)
  const poured = tmp(kit.pourSpace.subtract(toCast(wallSolid(api, wall, recess, extend(aboveRim, 0, OVERCUT)))))
  const inset = toCast(insetPiece(api, extend([...recess, ...wall.inner, ...aboveRim], 0, 2 * m.reliefSkin + OVERCUT), m.reliefSkin))
  // In the flat middle of the cup's foot, high on the board and deep in the plaster. A texture can run right down to the
  // foot, so the valve keeps inside its troughs for as far up as the plug's seat goes.
  const seatTo = (recess[0]?.[1] ?? 0) + AIR.land + AIR.seat + AIR.chamber
  const air = airRadius(m, Math.min(recess[0]?.[0] ?? cup[0][0], ...wall.inner.filter(([, z], i) => i === 0 || z <= seatTo).map(([r]) => r)))
  const valve = air > 0 ? kit.airValve(top - (recess[0]?.[1] ?? 0), air) : undefined
  const board = kit.makeBoard(poured, { inset, top: top + 2 }, reliefCuts, valve)
  const release = checkRelease(wall, 0)
  const wholeKit = withAmounts(kit, project, null, poured.volume())
  const solids: MouldSolids = {
    shape: wallSolid(api, wall, recess),
    cavity: wallSolid(api, wall, recess, aboveRim),
    keys: null,
    plain: cup,
    release,
    textured: wall.textured,
    sidesMatch: true,
    draftAngle: release.leastDraft,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    footRingCut,
    footRingStraightened,
    noRoomForAmounts: wholeKit.fits === false,
    pours: [pour(wholeKit, foot, poured, { name: 'one-piece', board, floorThickness: m.boxFloorThickness, plug: valve?.plug ?? null, reliefCuts, bends: reliefCuts, toCup: { turn: [-90, 0, 0], lift: top } })],
    print: [printBoard(api, m, 'one-piece', board), ...printPlug('one-piece', valve?.plug ?? null), ...printKit(api, m, wholeKit, 'one-piece', 1)],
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
  for (const p of s.pours) for (const x of [p.plaster, p.poured, p.board, ...(p.plug ? [p.plug] : []), ...(p.label ? [p.label] : []), ...p.walls, ...p.clips, ...p.handles]) x.delete()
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
    const { type, plainFoot, plainRim } = project.pot.texture
    const flat = cutsFlat(project.pot.texture)
    if (project.mouldType !== 'one-piece' && release.locking) {
      const pattern = type === 'waves' ? 'use fewer waves' : type === 'flutes' ? 'use fewer flutes' : 'make the pattern bigger'
      const more = { 'three-part': ' A four-part or five-part mould also lets go more easily.', 'four-part': ' A five-part mould also lets go more easily.', 'five-part': '' }[project.mouldType]
      warnings.push(`The texture locks into the mould near the seam. ${flat ? 'Use more faces' : `Lower the ${goesOutward(type) ? 'amplitude' : 'depth'}, ${pattern}`}, or widen the seam fade.${more}`)
    }
    if (solids.draftAngle !== null) {
      const plainDraft = minDraft(solids.plain)
      const least = Math.max(0, solids.draftAngle).toFixed(1)
      if (plainDraft < -0.05) warnings.push("This shape gets narrower on the way up, so it won't lift out of a one-piece mould. Change to a three-part mould, or make it widen all the way to the rim.")
      else if (textured && solids.draftAngle < -0.05) warnings.push(`The texture stops this pot lifting out of a one-piece mould. Change to a three-part mould, or ${type === 'waves' || type === 'flutes' ? `set the foot and rim fades${plainFoot + plainRim > 0 ? ' and the smooth bands' : ''} to 0` : 'use upright waves or flutes'}.`)
      else if (solids.draftAngle < MIN_DRAFT - 0.05) warnings.push(`This ${textured ? 'texture leaves a taper of' : 'shape tapers by'} only ${least}° in places, so it may stick in a one-piece mould. Give it at least ${MIN_DRAFT}°, or change to a three-part mould.`)
    }
    if (solids.footRingCut) warnings.push('The foot ring is too big for this foot, so it has been made smaller.')
    if (solids.footRingStraightened) warnings.push("The foot ring's curve widens on the way up, which would lock into the plaster, so it has been straightened there.")
    if (solids.boxNote) warnings.push(solids.boxNote)
    if (solids.noRoomForAir) warnings.push('The flat in the middle of the foot is too small for the air release, so it has been left out.')
    if (solids.noRoomForAmounts) warnings.push('Some walls are too small to write the plaster amounts on, so they have been left off.')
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
      return [place('board')(p.board), ...(p.plug ? [place('plug')(p.plug)] : []), ...p.walls.map(place('wall')), ...(p.label ? [place('label')(p.label)] : []), ...p.clips.map(place('clip')), ...p.handles.map(place('handle'))]
    })
    const parts = solids.pours.map((p) => {
      check(`${p.name} plaster`, p.plaster)
      return { name: p.name, plaster: placed(p.plaster, p.toCup), poured: placed(p.poured, asPoured(p)), pouredVolume: p.poured.volume(), bends: p.bends, hollow: p.grips !== undefined }
    })
    return { shape: toArrays(solids.shape), cavity: toArrays(solids.cavity), parts, pieces, assembly, draftAngle: solids.draftAngle, locking: solids.release.locking, lockedParts: solids.release.lockedSides.map((i) => solids.pours[i].name), sidesMatch: solids.sidesMatch, warnings }
  } finally {
    deleteSolids(solids)
  }
}
