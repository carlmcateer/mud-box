import type { CrossSection, Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castingKit, chamferFor, FACETS, footOutline, OVERCUT, seamLength, scope, type Footprint, type Vec3 } from './casting'
import { AIR, airDepth, BOX_SIZES, CUP_HANDLE, EARS, FOOT, FOOT_RING_STEP, HOLLOW, MAX_KEY_SLOPE, MIN_DRAFT, MIN_FLOOR_UNDER_KEY, MIN_SURROUND, NARROW_KEY, RAIL, RELIEF_CUTS, SEAL, SEAM, sideCount, SNAP } from './defaults'
import { castsHandle, checkHandle, halfHandle, handleSolid, sweepHandle, type HandleCheck } from './cupHandle'
import { hollowOut, type Grips } from './hollow'
import { cutsFlat, goesOutward } from './textures'
import { boxName } from './lettering'
import { boxWords } from './plaster'
import { castPot, castScale, recessDepth } from './pot'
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
  /** How far apart the centres of its two round ends are, along z: 0 for a round key. */
  straight: number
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
  /** The loose plugs in the ends of a hollow side board. */
  endPlugs: { end: 'foot' | 'rim'; solid: Manifold }[]
  /** Half of the cup's handle, in its seat in the board. */
  cupHandle: Manifold | null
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
  /** Takes cast space to cup space: the pot's axis is at x = `across`, if not 0; then a turn, then a lift. */
  toCup: { turn: Vec3; lift: number; across?: number }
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
  /** An end plug was asked for, but an end of the pot has no room for one. */
  noRoomForPlugs: boolean
  /** The foot ring asked for is too big for the foot, so it was made smaller. */
  footRingCut: boolean
  footRingStraightened: boolean
  /** Some walls are too small to write the plaster amounts on. */
  noRoomForAmounts: boolean
  /** What to tell the user if the design doesn't fit the fixed box they chose. */
  boxNote: string | null
  /** The cup has a handle cast in one with it, whose block is always a plain box. */
  handled: boolean
}

/**
 * Key layout for parting faces `half` long from the pot's axis, with room for keys from `bottom` to `top`. A key is a
 * spherical cap, stretched along z: a rounded top has no sharp corner to crack from, and its base is what holds it on. Seen face on, each plaster side has its raised keys on the right and its hollows on the left, so every
 * side fits the next one round the pot's axis. The raised keys are smaller by `clearance` all round: `keyClearance`, but
 * never more than half the depth, or a shallow key would have nothing left to raise.
 */
export function keyGeometry({ mould: m }: Pick<Project, 'mould'>, half: number, bottom: number, top: number, steepest = Infinity): KeyGeometry {
  const r = Math.min(m.keyRadius, (top - bottom) / 2 - 3)
  const d = Math.min(m.keyDepth, r * MAX_KEY_SLOPE, r * steepest)
  const x = half - m.keyInset
  // Where the round ends of the outermost keys are centred.
  const [low, high] = [bottom + m.keyInset, top - m.keyInset]
  const room = high - low
  const wanted = Math.max(0, m.keyLength - 2 * m.keyRadius)
  // A short piece has room for one pair only.
  const pair = room >= 2 * r + 4
  const straight = Math.min(wanted, pair ? (room - 2 * r - 4) / 2 : Math.max(0, room))
  const heights = pair ? [low + straight / 2, high - straight / 2] : [(bottom + top) / 2]
  const sphereRadius = (r * r + d * d) / (2 * d)
  return {
    centres: heights.map((z): [number, number] => [x, z]),
    radius: r,
    straight,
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
export function placeInCup(x: Manifold, { turn, lift, across = 0 }: PourSolids['toCup']): Manifold {
  const centred = x.translate([-across, 0, 0])
  const turned = (across === 0 ? x : centred).rotate(turn)
  const placed = turned.translate([0, 0, lift])
  centred.delete()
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
/** An end plug prints on its inner face, so that the pockets to pull it out by open upwards: the rim's as it is cast, the foot's turned over. */
const AS_CAST: Vec3 = [0, 0, 0]
const INSIDE_DOWN: Vec3 = [180, 0, 0]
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
function withAmounts(kit: ReturnType<typeof castingKit>, project: Project, name: string | null, volume: number, other = name): Kit {
  if (!project.mould.amountsOnWalls) return kit
  const { walls, label, print, fits } = kit.written(...([name, other] as const).map((n) => boxWords(n, volume, project.plaster, boxName(project.name))) as [ReturnType<typeof boxWords>, ReturnType<typeof boxWords>])
  return { ...kit, walls, label, labelPrint: print, fits }
}

const SIDE_NAMES = ['side-a', 'side-b', 'side-c', 'side-d'] as const
/** Least taper left on a key when its side pulls off a sloping parting face. */
const KEY_DRAFT = (8 * Math.PI) / 180

/** Collects one pour's solids, which the caller of `buildMouldSolids` will own. */
function pour(kit: Kit, foot: Footprint, poured: Manifold, rest: Pick<PourSolids, 'name' | 'board' | 'floorThickness' | 'plug' | 'endPlugs' | 'cupHandle' | 'reliefCuts' | 'bends' | 'grips' | 'toCup'>): PourSolids {
  const pair = (p: readonly [Manifold, Manifold]): [Manifold, Manifold] => [copy(p[0]), copy(p[1])]
  return {
    ...rest,
    foot,
    board: copy(rest.board),
    plug: rest.plug && copy(rest.plug),
    endPlugs: rest.endPlugs.map(({ end, solid }) => ({ end, solid: copy(solid) })),
    cupHandle: rest.cupHandle && copy(rest.cupHandle),
    poured: copy(poured),
    // Finished: sanded flat at the top of the chamfer.
    plaster: poured.trimByPlane([0, -1, 0], -foot.depth),
    walls: pair(kit.walls),
    label: kit.label ? copy(kit.label) : null,
    clips: pair(kit.jaws),
    handles: pair(kit.handles),
  }
}

type Point = [number, number]
type Scope = ReturnType<typeof scope>
/** Where one of a piece's brim ears may go on the bed, and what it is like there. */
interface EarPlace {
  area: CrossSection
  width: number
  /** Tabs may be further apart in the middle. */
  sparse?: boolean
  /** Its tabs start in recesses, so that nothing is left standing out. */
  recessed?: boolean
  /** Where no tab may start. */
  keepOff?: (p: Point) => boolean
}
/** The places for a piece's brim ears, given its outline on the bed. */
type EarPlaces = (api: ManifoldApi, s: Scope, contact: CrossSection) => EarPlace[]

/** Bigger than any piece. */
const FAR = 2000
const rectangle = ({ CrossSection }: ManifoldApi, s: Scope, [x0, x1]: Point, [y0, y1]: Point) => s.keep(s.keep(CrossSection.square([x1 - x0, y1 - y0])).translate([x0, y0]))

/** All round a piece, but not in a hole through it. */
const roundOutside: EarPlaces = (api, s, contact) => [{ area: s.keep(rectangle(api, s, [-FAR, FAR], [-FAR, FAR]).subtract(s.keep(contact.hull()))), width: EARS.width }]

/**
 * Both sides of a wall. Outside, from the side of one rail's bead to the other's: not on the rails' ends or under the
 * beads. Inside, right up to the `seam`, but not on the ribs that click it onto the board, `snapAt` from there.
 */
const bothSidesOfWall = (seam: number, snapAt: number): EarPlaces => (api, s, contact) => {
  const { min, max } = contact.bounds()
  const middle = (min[1] + max[1]) / 2
  // The wall itself divides what is left into its inside and its outside.
  const parts = (from: number) => s.keep(rectangle(api, s, [from, max[0] + 100], [min[1], max[1]]).subtract(contact)).decompose().map(s.keep)
  const outside = parts(seam + RAIL.flange + RAIL.beadProud).reduce((a, b) => (b.bounds().max[0] > a.bounds().max[0] ? b : a))
  const inside = parts(seam).find((part) => within(part.toPolygons() as Point[][], [seam + 0.5, middle]))
  return [
    { area: outside, width: EARS.width, sparse: true },
    ...(inside ? [{ area: inside, width: EARS.inside, sparse: true, recessed: true, keepOff: ([x]: Point) => Math.abs(x - seam - snapAt) < SNAP.most + EARS.tab }] : []),
  ]
}

/**
 * Behind a side board, `floor` thick, and inside its shell if it is hollow, round the middle of each half. The pot's
 * axis is at x = `middle`. None touch the side the plaster is cast on, or stand in a groove.
 */
const behindBoard = (solid: Manifold, floor: number, middle = 0): EarPlaces => (api, s, contact) => {
  const place = (area: CrossSection): EarPlace[] => [{ area, width: EARS.width }]
  const back = contact.bounds().max[1]
  const { min, max } = s.keep(contact.intersect(rectangle(api, s, [-FAR, FAR], [back - 0.05, FAR]))).bounds()
  const behind = rectangle(api, s, [min[0], max[0]], [back, FAR])
  const [axis, k, from] = [back - floor, Math.SQRT1_2, HOLLOW.rise * 1.5]
  // From just past a bar's top, out through the shell, which is at least twice `SEAL.in` thick here.
  const hits = solid.rayCast([middle + from * k, axis - from * k, 0.01], [middle + 500 * k, axis - 500 * k, 0.01]).map((hit) => (hit.position[0] - middle) / k).sort((a, b) => a - b)
  if (hits.length < 2 || hits[hits.length - 1] - hits[0] < 2 * SEAL.in - 0.5) return place(behind)
  const turned = (degrees: number): Point => [middle + FAR * Math.cos((degrees * Math.PI) / 180), axis - FAR * Math.sin((degrees * Math.PI) / 180)]
  const round = (r: number) => s.keep(s.keep(api.CrossSection.circle(r, 128)).translate([middle, axis]))
  // Only along the shell, not round the bars. A shell too narrow for that has them at the back alone.
  const inner = hits[0] - EARS.gap - EARS.width
  if (inner <= 0) return place(behind)
  const inside = s.keep(round(hits[0]).subtract(round(inner)))
  const halves = [[20, 70], [110, 160]].map(([a, b]) => s.keep(inside.intersect(s.keep(new api.CrossSection([[[middle, axis], turned(b), turned(a)]])))))
  return place(s.keep(api.CrossSection.union([behind, ...halves])))
}

/** Whether a point is inside a set of outlines, holes left out. */
const within = (outlines: Point[][], [x, y]: Point) =>
  outlines.reduce((odd, line) => line.reduce((o, [x0, y0], i) => {
    const [x1, y1] = line[(i + 1) % line.length]
    return y0 > y !== y1 > y && x < x0 + ((y - y0) / (y1 - y0)) * (x1 - x0) ? !o : o
  }, odd), false)

/** Where a tab meets a piece, and straight out from there (a unit vector). */
interface Tab { at: Point; way: Point }

/**
 * Tabs from a piece's edges to one `strip`: one at each end of every stretch where they fit, and between them as far apart
 * as `pitch` says for each place.
 */
function tabsTo(strip: Point[][], edges: Point[][], pitch: (at: Point) => number, keepOff: (at: Point) => boolean = () => false): Tab[] {
  const step = 0.25
  const fits = ({ at, way }: Tab) => {
    const on = (out: number, side: number): Point => [at[0] + way[0] * out - way[1] * side, at[1] + way[1] * out + way[0] * side]
    return !keepOff(at) && [-1, 0, 1].every((k) => within(edges, on(-0.3, (k * EARS.tab) / 3)) && within(strip, on(EARS.gap + 0.3, k * (EARS.tab / 2 - 0.01)))
      && [0.3, 0.6, 0.9].every((share) => !within(edges, on(EARS.gap * share, (k * EARS.tab) / 2))))
  }
  const tabs: Tab[] = []
  for (const edge of edges) {
    // Points all along the edge. An outline runs anticlockwise and a hole clockwise, so outwards is always on the right.
    const spots = edge.flatMap(([x0, y0], i): (Tab & { long: number })[] => {
      const [x1, y1] = edge[(i + 1) % edge.length]
      const length = Math.hypot(x1 - x0, y1 - y0)
      if (length < 1e-6) return []
      const n = Math.ceil(length / step)
      return Array.from({ length: n }, (_, j) => ({ at: [x0 + ((x1 - x0) * (j + 0.5)) / n, y0 + ((y1 - y0) * (j + 0.5)) / n], way: [(y1 - y0) / length, (x0 - x1) / length], long: length / n }))
    })
    const good = spots.map(fits)
    const stretches: (typeof spots)[] = []
    // Start at a gap, if there is one, so that no stretch is cut in two.
    const start = Math.max(0, good.indexOf(false))
    for (let j = 0; j < spots.length; j++) {
      const i = (start + j) % spots.length
      if (!good[i]) continue
      if (j === 0 || !good[(i + spots.length - 1) % spots.length]) stretches.push([])
      stretches[stretches.length - 1].push(spots[i])
    }
    for (const stretch of stretches) {
      // Measured in tabs: how many each bit of the edge is worth.
      const worth = stretch.map((p) => p.long / pitch(p.at))
      const total = worth.reduce((sum, x) => sum + x, 0)
      const n = Math.ceil(total)
      const wanted = total < 0.5 ? [total / 2] : Array.from({ length: n + 1 }, (_, i) => (total * i) / n)
      let [gone, next] = [0, 0]
      stretch.forEach((p, i) => {
        gone += worth[i]
        if (next >= wanted.length || (gone < wanted[next] - 1e-6 && i < stretch.length - 1)) return
        next++
        // Room for the snips between two tabs, round a corner too.
        if (tabs.every((t) => Math.hypot(t.at[0] - p.at[0], t.at[1] - p.at[1]) > EARS.pitch / 2)) tabs.push({ at: p.at, way: p.way })
      })
    }
  }
  return tabs
}

/**
 * Adds brim ears to a piece standing on the bed if it has little plastic there for its height, and takes over `solid`.
 * Each is a strip clear of the piece, in one of its `places`, on a row of narrow tabs.
 */
function withEars(api: ManifoldApi, m: Project['mould'], solid: Manifold, places: EarPlaces): Manifold {
  if (!m.brimEars) return solid
  const { Manifold, CrossSection } = api
  const s = scope()
  // Right at the bed, where a groove in its end is widest.
  const contact = s.keep(solid.slice(0.01))
  if (contact.area() >= EARS.steady * solid.boundingBox().max[2]) {
    s.free()
    return solid
  }
  const grown = (c: CrossSection, by: number) => s.keep(c.offset(by, 'Round', undefined, 64))
  const bridged = grown(grown(contact, EARS.bridge), -EARS.bridge)
  const clear = grown(s.keep(bridged.add(contact)), EARS.gap)
  const edges = contact.toPolygons() as Point[][]
  const { min, max } = contact.bounds()
  const corners = [min[0], max[0]].flatMap((x) => [min[1], max[1]].map((y): Point => [x, y]))
  const spread = (at: Point) => (corners.every((c) => Math.hypot(c[0] - at[0], c[1] - at[1]) > EARS.near) ? EARS.far : EARS.pitch)
  const ears: CrossSection[] = []
  const recesses: CrossSection[] = []
  const { depth, height, side } = EARS.recess
  const half = EARS.tab / 2
  const plain = rectangle(api, s, [-EARS.overlap, EARS.gap + 0.5], [-half, half])
  const narrowed = s.keep(new CrossSection([[[-depth - EARS.overlap, -EARS.root / 2], [-depth, -EARS.root / 2], [0, -half], [EARS.gap + 0.5, -half], [EARS.gap + 0.5, half], [0, half], [-depth, EARS.root / 2], [-depth - EARS.overlap, EARS.root / 2]]]))
  const pocket = rectangle(api, s, [-depth, OVERCUT], [-half - side, half + side])
  for (const { area, width, sparse, recessed, keepOff } of places(api, s, contact)) {
    const band = s.keep(grown(bridged, EARS.gap + width).subtract(clear))
    for (const strip of s.keep(band.intersect(area)).decompose()) {
      s.keep(strip)
      const tabs = tabsTo(strip.toPolygons() as Point[][], edges, sparse ? spread : () => EARS.pitch, keepOff)
      // One tab would let it swing, and none would leave it loose.
      if (tabs.length < 2) continue
      const placed = (shape: CrossSection) => tabs.map(({ at, way }) => s.keep(s.keep(shape.rotate((Math.atan2(way[1], way[0]) * 180) / Math.PI)).translate(at)))
      ears.push(strip, ...placed(recessed ? narrowed : plain))
      if (recessed) recesses.push(...placed(pocket))
    }
  }
  if (!ears.length) {
    s.free()
    return solid
  }
  const cut = recesses.length > 0 ? s.keep(solid.subtract(s.keep(s.keep(Manifold.extrude(s.keep(CrossSection.union(recesses)), height + OVERCUT)).translate([0, 0, -OVERCUT])))) : solid
  const eared = cut.add(s.keep(Manifold.extrude(s.keep(CrossSection.union(ears)), EARS.thickness)))
  s.free()
  solid.delete()
  return eared
}
/** A wall as it prints, turned so that the letters face you in the Pieces view. Its tongue stands out past the seam. */
function printWall(api: ManifoldApi, m: Project['mould'], wall: Manifold, snapAt: number): Manifold {
  const standing = onBed(wall, [90, 0, 180])
  return withEars(api, m, standing, bothSidesOfWall(standing.boundingBox().min[0] + SEAM.height, snapAt))
}

function printTurned(api: ManifoldApi, m: Project['mould'], kit: Kit): Manifold {
  const turned = kit.walls[1].rotate([0, 180, 0])
  const solid = printWall(api, m, turned, kit.snapAt)
  turned.delete()
  return solid
}

/** The walls and clips for `pours` pours in the same kit. */
const printKit = (api: ManifoldApi, m: Project['mould'], kit: Kit, name: string, pours: number): MouldSolids['print'] => [
  { name: `${name}-wall`, kind: 'wall', count: kit.twoKinds ? pours : 2 * pours, solid: printWall(api, m, kit.walls[0], kit.snapAt) },
  // The one on the handle's side, turned back to stand as the other does.
  ...(kit.twoKinds ? [{ name: `${name}-handle-wall`, kind: 'wall' as const, count: pours, solid: printTurned(api, m, kit) }] : []),
  ...(kit.labelPrint ? [{ name: `${name}-label`, kind: 'label' as const, count: pours, solid: copy(kit.labelPrint) }] : []),
  { name: `${name}-clip-jaw`, kind: 'clip', count: 2 * pours, solid: withEars(api, m, onBed(kit.jaw, ON_CAP), roundOutside) },
  { name: `${name}-clip-handle`, kind: 'handle', count: 2 * pours, solid: onBed(kit.handle, FLAT) },
]
/** The plug prints on its face, so the pot's foot gets the bed's finish. */
const printPlug = (name: string, plug: Manifold | null): MouldSolids['print'] => (plug ? [{ name: `${name}-air-plug`, kind: 'plug', count: 1, solid: onBed(plug, ON_CAP) }] : [])
/** Radius for an air plug in a flat face this wide, or 0 for none. */
const airRadius = (m: Project['mould'], flat: number) => {
  const r = Math.min(AIR.radius, flat - AIR.margin)
  return m.airRelease && r >= AIR.minRadius ? r : 0
}
const printBoard = (api: ManifoldApi, m: Project['mould'], name: string, board: Manifold, turn = UPRIGHT, floor?: number, axis = 0): MouldSolids['print'][number] => {
  const solid = onBed(board, turn)
  return { name: `${name}-board`, kind: 'board', count: 1, solid: withEars(api, m, solid, floor === undefined ? roundOutside : behindBoard(solid, floor, axis)) }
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
  // Half a handle lies in the plate, so its block has no leaning back.
  const sweep = castsHandle(project) ? sweepHandle(project.pot, castScale(project.shrinkagePercent), detail) : null
  const handled = sweep && handleSolid(api, sweep)
  if (handled) tmp(handled)
  const m = handled ? { ...project.mould, blockShape: 'box' as const } : project.mould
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
  const besideEnds = (ends: number, keyRadius = m.keyRadius) => ends + Math.max(t * MIN_SURROUND, m.keyInset + keyRadius + 2)
  /** How far out the handle reaches. */
  const reach = handled ? handled.boundingBox().max[0] : 0
  /** How far off centre the pot is in a block with `side` beside it and room for the handle and a key on the other side. */
  const shiftFor = (side: number, keyRadius = m.keyRadius) => (handled ? Math.max(0, besideEnds(reach, keyRadius) - side) / 2 : 0)
  // In a fixed box a long key gets narrower before the design has to move up a size.
  const narrowest = m.keyLength > 2 * m.keyRadius ? Math.min(m.keyRadius, NARROW_KEY) : m.keyRadius
  const { box: fixed, note: boxNote } = pickBox(m, (b) => {
    const full = bottom + b.height
    const least = Math.max(radius + t * MIN_SURROUND, besideEnds(endsOf(extendWell(well, full)), narrowest))
    return full >= well[well.length - 1][1] - 1e-6 && b.width / 2 >= least + shiftFor(least, narrowest)
  })
  // A fixed box may be taller than the cup needs: the slip well runs on up to its top.
  const inside = fixed ? extendWell(well, bottom + fixed.height) : well
  const top = inside[inside.length - 1][1]
  const ends = endsOf(inside)
  // Full thickness beside the cup, unless the box is fixed.
  const beside = Math.max(radius + t, besideEnds(ends))
  const shift = fixed ? shiftFor(Math.max(radius + t * MIN_SURROUND, besideEnds(ends, narrowest)), narrowest) : shiftFor(beside)
  const half = fixed ? fixed.width / 2 : beside + shift
  /** The pot's axis in each side's cast space: the handle is on side A's right, and on side B's left. */
  const axisOf = (i: number) => (i === 0 ? -shift : shift) || 0
  /** From the axis to the outside of the plaster, on the side without the handle. */
  const plain = half - shift
  const facets = FACETS[m.blockShape]

  // --- Sides: cast space is cup space for side A, and turned about the axis for the others.
  const sides: Footprint = { halfWidth: half, zMin: bottom, zMax: top, depth: fixed ? half : plain, squareEnds: true, back: facets.back, shared: fixed !== null, ...(m.hollowBoards ? { seals: [disc[0][0] - SEAL.in, inside[inside.length - 1][0] - SEAL.in] } : {}), ...(shift > 0 ? { axis: axisOf(0) } : {}) }
  /** How far the parting faces slope up from flat. */
  const slope = Math.PI / 2 - Math.PI / count
  // On a slope a key needs to be shallower to pull straight off.
  const keyed = fixed ? { mould: { ...m, keyRadius: Math.min(m.keyRadius, Math.max(narrowest, Math.min(plain - ends, half + shift - reach) - m.keyInset - 2)) } } : project
  const keys = keyGeometry(keyed, seamLength(m.blockShape, plain, chamferFor(m, sides), slope), inset ? sides.zMin : 0, top, slope > 0 ? Math.tan((Math.PI / 2 - slope - KEY_DRAFT) / 2) : undefined)
  const reliefCuts = m.hollowBoards ? [] : reliefCutPositions(plain - chamferFor(m, sides), m)
  // Thick enough to keep a floor under the key dips.
  const floor = Math.max(m.boxFloorThickness, keys.depth - keys.clearance + MIN_FLOOR_UNDER_KEY)
  const kit = castingKit(api, m, sides, floor, tmp)
  /** The kit for each side's own board. They differ only in where the pot is. */
  const kits = shift > 0 ? [kit, castingKit(api, m, { ...sides, axis: axisOf(1) }, floor, tmp)] : [kit]
  const aboveRim = inside.slice(cup.length)
  const formerCut = tmp(wallSolid(api, wall, extend(disc, OVERCUT, 0), extend(aboveRim, 0, OVERCUT)))
  const valley = count > 2 ? kit.valley(slope) : null
  const capSlab = kit.box([-2 * half, 0, sides.zMin], [2 * half, keys.depth + OVERCUT, top])
  /** From a flat parting face to the sloping one on the right (1) or the left (-1). */
  const onSlope = (x: Manifold, side: 1 | -1) => (valley ? tmp(x.rotate([0, 0, (side * slope * 180) / Math.PI])) : x)
  const stretched = (r: number, [x, y, z]: Vec3) => {
    const ball = tmp(Manifold.sphere(r, KEY_SEGMENTS))
    const ends = [-1, 1].map((end) => tmp(ball.translate([x, y, z + (end * keys.straight) / 2])))
    return keys.straight > 0 ? tmp(Manifold.hull(ends)) : ends[0]
  }
  /** The key places on a side's right or left, further out where the handle is. */
  const placesOn = (side: 1 | -1, i: number) => keys.centres.map(([x, z]): [number, number] => [x + (handled && (i === 0) === (side === 1) ? 2 * shift : 0), z])
  const caps = (r: number, side: 1 | -1, i: number) =>
    placesOn(side, i).map(([x, z]) => tmp(stretched(r, [side * x, keys.sphereCentreY, z]).intersect(capSlab)))
  /** What the keys do to side `i`. */
  const keysOn = (i: number) => ({
    hollows: caps(keys.sphereRadius, -1, i).map((x) => onSlope(x, -1)),
    // Raised keys reach past the parting face, into the other side.
    bumps: caps(keys.sphereRadius - keys.clearance, 1, i).map((x) => onSlope(tmp(x.mirror([0, 1, 0])), 1)),
    // The board has a dip for each raised key. Relief cuts stay the skin away from it.
    dips: placesOn(1, i).map(([x, z]) => onSlope(stretched(keys.sphereRadius - keys.clearance + m.reliefSkin, [x, -keys.sphereCentreY, z]), 1)),
  })
  /** From the pot's own place to where it is in side `i`'s cast space. */
  const inBox = (x: Manifold, i: number) => (shift > 0 ? tmp(x.translate([axisOf(i), 0, 0])) : x)
  const pourAround = (cut: Manifold, i: number, { hollows, bumps }: ReturnType<typeof keysOn>) =>
    tmp(Manifold.union([tmp(Manifold.difference([tmp((kits[i] ?? kit).pourSpace.subtract(inBox(cut, i))), ...(valley ? [valley.space] : []), ...hollows.map((x) => inBox(x, i))])), ...bumps.map((x) => inBox(x, i))]))
  const past = 2 * m.reliefSkin + OVERCUT
  const piece = { inset: tmp(insetPiece(api, extend([...disc, ...wall.inner, ...aboveRim], past, past), m.reliefSkin)), top: valley ? half - kit.chamfer - 0.01 : ends + 2 }
  // Offsetting the outline inwards takes the shell's thickness off its ends too, and the shell is thicker there for the bead.
  const spare = 2 * Math.max(m.shellThickness, 2 * SEAL.in)
  const hollowed = m.hollowBoards ? hollowOut(api, { profile: extend([...disc, ...wall.inner, ...aboveRim], spare, spare), shell: m.shellThickness, zMin: bottom, zMax: top, floor, slope, plugGap: m.endPlugs ? m.boardClearance : undefined }) : null
  if (hollowed) for (const x of [hollowed.cut, hollowed.plugs?.foot, hollowed.plugs?.rim]) if (x) tmp(x)
  const endPlugsOf = (i: number) => (['foot', 'rim'] as const).flatMap((end) => {
    const solid = hollowed?.plugs?.[end]
    return solid ? [{ end, solid: (kits[i] ?? kit).clearOfEnds(inBox(solid, i)) }] : []
  })
  const endPlugs = endPlugsOf(0)
  /** Half of the handle for side A's board. Side B's is its mirror image. */
  const half1 = handled && sweep && halfHandle(api, handled, sweep, { pot: formerCut, clear: tmp(insetPiece(api, extend([...disc, ...cup, ...aboveRim], past, past), -m.boardClearance)), gap: m.boardClearance, floor, skin: m.reliefSkin })
  if (half1) for (const x of [half1.piece, half1.seat, half1.column, ...(half1.pegs ? [half1.pegs] : [])]) tmp(x)
  // Every side is the same piece, unless the texture differs from one to the next or there is a handle on the seam.
  const sidesMatch = wall.sidesMatch && !handled
  const plainKeys = handled ? null : keysOn(0)
  const cast = Array.from({ length: sidesMatch ? 1 : count }, (_, i) => {
    const turned = (x: Manifold) => (i === 0 ? x : tmp(x.rotate([0, 0, (-360 * i) / count])))
    const [former, keyed] = [turned(formerCut), plainKeys ?? keysOn(i)]
    const around = pourAround(former, i, keyed)
    const mine = kits[i] ?? kit
    const own = { inset: inBox(piece.inset, i), top: piece.top }
    const cuts = reliefCuts.map((x) => x + (shift > 0 ? axisOf(i) : 0))
    const dips = keyed.dips.map((x) => inBox(x, i))
    const hollow = hollowed ? inBox(hollowed.cut, i) : undefined
    if (!handled || !half1) return { poured: around, board: mine.makeBoard(around, own, cuts, undefined, valley ?? undefined, dips, hollow), cupHandle: null, cuts, plugs: endPlugs }
    // The board is made without the handle, whose half is a piece of its own.
    const mirrored = (x: Manifold) => inBox(i === 0 ? x : tmp(x.mirror([1, 0, 0])), i)
    const bare = mine.makeBoard(around, own, cuts, undefined, undefined, [...dips, mirrored(half1.column)], hollow)
    const seated = tmp(bare.subtract(mirrored(half1.seat)))
    return { poured: pourAround(tmp(former.add(turned(handled))), i, keyed), board: half1.pegs ? tmp(seated.add(mirrored(half1.pegs))) : seated, cupHandle: mirrored(half1.piece), cuts, plugs: i === 0 ? endPlugs : endPlugsOf(i) }
  })

  // --- Foot: poured from below, so its board lies against its top face, at z = -sunk, with what stands above that
  // face (the disc, or only the foot ring's boss) sunk into it.
  const sunk = inset ? 0 : FOOT.discHeight
  const across = inset ? footDiameter / 2 - FOOT.discGap : half
  // In a fixed box the board's thickness, and so its walls' height, changes only in steps with the foot ring's depth.
  const steady = fixed !== null && !inset
  const foot: Footprint = { halfWidth: across, zMin: inset ? -across : -sides.depth, zMax: inset ? across : sides.depth, depth: t, squareEnds: false, shared: steady, ...(inset ? { round: { groove: FOOT.lock } } : { outline: footOutline(m.blockShape, count) }) }
  /** The board's face in the middle of the pot's foot. */
  const footFace = -sunk - (recess[0]?.[1] ?? 0)
  const airFoot = airRadius(m, recess[0]?.[0] ?? footDiameter / 2)
  const deepest = steady ? sunk + FOOT_RING_STEP * Math.max(1, Math.ceil(ringDepth / FOOT_RING_STEP)) : sunk + ringDepth
  const floorFoot = Math.max(m.boxFloorThickness, FOOT.minFloor + deepest, airFoot > 0 || (steady && m.airRelease) ? airDepth(m.airSocketDiameter) + deepest : 0)
  const footKit = castingKit(api, m, foot, floorFoot, tmp)
  /** An outside foot is as big as the sides' whole block, so the pot is off its middle too. */
  const footAxis = inset ? 0 : axisOf(0)
  const footToCup: PourSolids['toCup'] = { turn: [-90, 0, 0], lift: -sunk, ...(footAxis !== 0 ? { across: footAxis } : {}) }
  // The boss's outline is the recess's, read from the ring up to the middle.
  const hollow = [...recess].reverse()
  const above = inset ? hollow : [...plug(FOOT.discGap), ...hollow]
  const boss = above.length > 0 ? [tmp(tmp(tmp(revolve(api, extend(above, OVERCUT, 0))).rotate([90, 0, 0])).translate([footAxis, -sunk, 0]))] : []
  const pouredFoot = tmp(Manifold.union([footKit.pourSpace, ...boss]))
  // No relief cuts: the sunken shape stops this board folding, and its tapers let go without.
  const valve = airFoot > 0 ? footKit.airValve(footFace, airFoot, footAxis) : undefined
  const boardFoot = footKit.makeBoard(pouredFoot, undefined, [], valve)

  // The sides share their walls, so if they differ there is enough for the biggest.
  const sideKit = withAmounts(kit, project, 'SIDE', Math.max(...cast.map((x) => x.poured.volume())), 'HANDLE SIDE')
  // Turned half round, side A's walls are side B's.
  const kitOf = (i: number): Kit => (shift > 0 && i === 1 ? { ...sideKit, walls: [kit.turnedRound(sideKit.walls[1]), kit.turnedRound(sideKit.walls[0])] } : sideKit)
  const lowKit = withAmounts(footKit, project, 'FOOT', pouredFoot.volume())

  const withHandle = (pot: Manifold) => {
    if (!handled) return pot
    const whole = pot.add(handled)
    pot.delete()
    return whole
  }
  const solids: MouldSolids = {
    shape: withHandle(wallSolid(api, wall, recess)),
    cavity: withHandle(wallSolid(api, wall, recess, aboveRim)),
    keys,
    plain: cup,
    release: checkRelease(wall, count),
    textured: wall.textured,
    sidesMatch,
    draftAngle: null,
    handled: !!handled,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    noRoomForPlugs: m.hollowBoards && m.endPlugs && endPlugs.length < 2,
    footRingCut,
    footRingStraightened,
    noRoomForAmounts: sideKit.fits === false || lowKit.fits === false,
    pours: [
      ...SIDE_NAMES.slice(0, count).map((name, i) => {
        const { poured, board, cupHandle, cuts, plugs } = cast[i] ?? cast[0]
        const axis = shift > 0 ? { across: axisOf(i) } : {}
        return pour(kitOf(i), i === 1 && shift > 0 ? { ...sides, axis: axisOf(1) } : sides, poured, { name, board, floorThickness: floor, plug: null, endPlugs: plugs, cupHandle, reliefCuts: cuts, grips: hollowed?.grips, bends: hollowed ? [axis.across ?? 0] : cuts, toCup: { turn: [0, 0, (360 * i) / count], lift: 0, ...axis } })
      }),
      pour(lowKit, foot, pouredFoot, { name: 'foot', board: boardFoot, floorThickness: floorFoot, plug: valve?.plug ?? null, endPlugs: [], cupHandle: null, reliefCuts: [], bends: [], toCup: footToCup }),
    ],
    print: [...(sidesMatch ? [{ ...printBoard(api, m, 'side', cast[0].board, ON_RIM, floor), count }] : cast.map(({ board }, i) => printBoard(api, m, SIDE_NAMES[i], board, ON_RIM, floor, shift > 0 ? axisOf(i) : 0))), ...cast.flatMap(({ cupHandle }, i): MouldSolids['print'] => (cupHandle ? [{ name: `${SIDE_NAMES[i]}-handle`, kind: 'cup-handle', count: 1, solid: withEars(api, m, onBed(cupHandle, UPRIGHT), roundOutside) }] : [])), ...endPlugs.map(({ end, solid }): MouldSolids['print'][number] => ({ name: `side-${end}-plug`, kind: 'end-plug', count, solid: onBed(solid, end === 'rim' ? AS_CAST : INSIDE_DOWN) })), ...printKit(api, m, sideKit, 'side', count), printBoard(api, m, 'foot', boardFoot), ...printPlug('foot', valve?.plug ?? null), ...printKit(api, m, lowKit, 'foot', 1)],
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
    handled: false,
    boxNote,
    noRoomForAir: m.airRelease && !valve,
    noRoomForPlugs: false,
    footRingCut,
    footRingStraightened,
    noRoomForAmounts: wholeKit.fits === false,
    pours: [pour(wholeKit, foot, poured, { name: 'one-piece', board, floorThickness: m.boxFloorThickness, plug: valve?.plug ?? null, endPlugs: [], cupHandle: null, reliefCuts, bends: reliefCuts, toCup: { turn: [-90, 0, 0], lift: top } })],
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
  for (const p of s.pours) for (const x of [p.plaster, p.poured, p.board, ...(p.plug ? [p.plug] : []), ...p.endPlugs.map((x) => x.solid), ...(p.cupHandle ? [p.cupHandle] : []), ...(p.label ? [p.label] : []), ...p.walls, ...p.clips, ...p.handles]) x.delete()
  for (const p of s.print) p.solid.delete()
}

/** What to tell the user about the cup's handle. None of it stops the mould being made. */
export function handleWarnings(check: HandleCheck | null, otherShape: boolean): string[] {
  if (!check) return ['A handle can only be cast in one with the cup in a three-part mould, so it has been left out. Change to a three-part mould to include it.']
  return [
    ...(check.trapsAir ? ['The handle rises again before it reaches the pot, so it will trap air as it fills. Make it fall all the way from its upper join, or rise all the way to it.'] : []),
    ...(check.touches ? ['The handle runs into the pot between its two joins. Move its points further out.'] : check.room < CUP_HANDLE.fingers ? [`There is only ${check.room.toFixed(0)} mm between the handle and the pot, which is tight for a finger.`] : []),
    ...(check.cut ? [`The handle runs past the ${check.cut === 'rim' ? 'rim' : 'foot'} of the pot, so part of it has been cut off. Move that join ${check.cut === 'rim' ? 'down' : 'up'}, or make its flare smaller.`] : []),
    ...(check.creased ? ['The handle bends more tightly than it is thick, which leaves a crease inside the bend where the clay could crack. Make the bend wider.'] : []),
    ...(otherShape ? ['A cup with a handle needs a box-shaped plaster block, so that is what has been made.'] : []),
  ]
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
    if (solids.noRoomForPlugs) warnings.push('The pot is too narrow or too short for an end plug at both ends, so at least one has been left out.')
    if (solids.noRoomForAmounts) warnings.push('Some walls are too small to write the plaster amounts on, so they have been left off.')
    if (project.potSource === 'profile' && project.pot.handle.enabled) warnings.push(...handleWarnings(solids.handled ? checkHandle(project.pot) : null, project.mould.blockShape !== 'box'))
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
      return [place('board')(p.board), ...(p.plug ? [place('plug')(p.plug)] : []), ...p.endPlugs.map((x) => place('end-plug')(x.solid)), ...(p.cupHandle ? [place('cup-handle')(p.cupHandle)] : []), ...p.walls.map(place('wall')), ...(p.label ? [place('label')(p.label)] : []), ...p.clips.map(place('clip')), ...p.handles.map(place('handle'))]
    })
    const parts = solids.pours.map((p) => {
      check(`${p.name} plaster`, p.plaster)
      return { name: p.name, plaster: placed(p.plaster, p.toCup), poured: placed(p.poured, asPoured(p)), pouredVolume: p.poured.volume(), bends: p.bends, hollow: p.grips !== undefined }
    })
    return { shape: toArrays(solids.shape), cavity: toArrays(solids.cavity), parts, pieces, assembly, draftAngle: solids.draftAngle, locking: solids.release.locking, lockedParts: solids.release.lockedSides.map((i) => solids.pours[i].name), sidesMatch: solids.sidesMatch, handled: solids.handled, warnings }
  } finally {
    deleteSolids(solids)
  }
}
