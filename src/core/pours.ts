import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { castingKit, chamferFor, OVERCUT, scope, type Footprint, type Vec3 } from './casting'
import { AIR, BOX_SIZES, EARS, HOLLOW, MAX_KEY_SLOPE, RAIL, RELIEF_CUTS, SEAL, SEAM, SNAP } from './defaults'
import type { ClipSlots, Grips } from './hollow'
import { boxName } from './lettering'
import { boxWords } from './plaster'
import { belowSeam } from './seam'
import { extend, REVOLVE_SEGMENTS, type Profile } from './shape'
import type { ReleaseCheck, Wall } from './wall'
import type { PartName, PieceKind, Project } from './types'

/** Facets round a key. */
export const KEY_SEGMENTS = 64

/** What every kind of mould shares: its solids, keys, boxes with amounts, and how each piece is laid out to print. */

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
  /** The loose plug that forms the slip well of a two-part mould's top half, on the pot's rim. */
  wellPlug?: Manifold | null
  /** Half of the cup's handle, in its seat in the board. */
  cupHandle: Manifold | null
  /** x of each relief cut's centre line (they run the length of the board, along z). */
  reliefCuts: number[]
  /** Where the board bends when it is flexed, x in cast space. */
  bends: number[]
  /** The finger holes of a hollow board, or null if there is no room for them. */
  grips?: Grips | null
  /** The slots for the clips in the back of a trimmed board. */
  slots?: ClipSlots | null
  /** The two U-walls, and the two clips that join them: a jaw and a handle each, as assembled. */
  walls: [Manifold, Manifold]
  /** What slots onto the left wall of a fixed box to say how much plaster it takes. */
  label: Manifold | null
  clips: [Manifold, Manifold]
  handles: [Manifold, Manifold]
  /** Takes cast space to cup space: the pot's axis is at x = `across` and y = `up`, if not 0; then a turn, then a lift. */
  toCup: { turn: Vec3; lift: number; across?: number; up?: number }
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
  /** Where a two-part mould splits, or a base ends, cast mm up the pot. */
  seam: number | null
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
  /** The same, or a pot from a file with a handle on it. */
  hasHandle: boolean
  /** The outer part of the hollow under an imported pot's foot had to be filled in. */
  hollowCut: boolean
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
export function insetPiece(api: ManifoldApi, profile: Profile, skin: number): Manifold {
  const s = scope()
  const section = [...profile, ...[...profile].reverse().map(([r, z]): [number, number] => [-r, z])]
  const solid = api.Manifold.revolve(s.keep(s.keep(new api.CrossSection([section])).offset(-skin, 'Round', 2, 64)), REVOLVE_SEGMENTS)
  s.free()
  return solid
}

/** The inside edge of the pot from the hollow under its foot up to a seam, for what a board is cut out within. */
export function insideEdge(wall: Wall, recess: Profile, seam = Infinity): Profile {
  const inner = seam === Infinity ? wall.inner : belowSeam(wall.inner, seam)
  if (!wall.body) return [...recess, ...inner]
  // The hollow under a pot from a file may be any shape, so stop short of all of it.
  const depth = recess[0]?.[1] ?? 0
  const above = inner.filter(([, z]) => z >= depth)
  return above.length > 1 ? above : inner.slice(-2)
}

export const copy = (x: Manifold) => x.translate([0, 0, 0])

/** Puts something in cast space where it belongs in cup space. */
export function placeInCup(x: Manifold, { turn, lift, across = 0, up = 0 }: PourSolids['toCup']): Manifold {
  const centred = x.translate([-across, -up, 0])
  const turned = (across === 0 && up === 0 ? x : centred).rotate(turn)
  const placed = turned.translate([0, 0, lift])
  centred.delete()
  turned.delete()
  return placed
}

/** Centres a piece on the bed after an optional turn. */
export function onBed(x: Manifold, turn: Vec3): Manifold {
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
export const UPRIGHT: Vec3 = [90, 0, 0]
export const ON_CAP: Vec3 = [-90, 0, 0]
export const FLAT: Vec3 = [0, 0, 0]
/** An end plug prints on its inner face, so that the pockets to pull it out by open upwards: the rim's as it is cast, the foot's turned over. */
export const AS_CAST: Vec3 = [0, 0, 0]
export const INSIDE_DOWN: Vec3 = [180, 0, 0]
/** A side board stands on its rim end, so its layers ring the pot and leave no steps down its sides. */
export const ON_RIM: Vec3 = [180, 0, 0]

/**
 * The fixed box to use: the one chosen, or the next size up that the design fits, or none (so it is sized to fit).
 */
export function pickBox(m: Project['mould'], fits: (box: (typeof BOX_SIZES)[number]) => boolean): { box: (typeof BOX_SIZES)[number] | null; note: string | null } {
  if (m.boxSize === 'fit') return { box: null, note: null }
  const from = BOX_SIZES.findIndex((b) => b.name === m.boxSize)
  const box = BOX_SIZES.slice(from).find(fits) ?? null
  if (!box) return { box, note: `This design is too big for the ${m.boxSize === 'large' ? 'large box' : 'fixed boxes'}, so its box is sized to fit it.` }
  return { box, note: box.name === m.boxSize ? null : `This design is too big for the ${m.boxSize} box, so it uses the ${box.name} one.` }
}

export type Kit = Omit<ReturnType<typeof castingKit>, 'written'> & { label?: Manifold | null; labelPrint?: Manifold | null; fits?: boolean }

/** A kit with the plaster and water for `volume` mm³ on its walls, or on a label for them. */
export function withAmounts(kit: ReturnType<typeof castingKit>, project: Project, name: string | null, volume: number, other = name): Kit {
  if (!project.mould.amountsOnWalls) return kit
  const { walls, label, print, fits } = kit.written(...([name, other] as const).map((n) => boxWords(n, volume, project.plaster, boxName(project.name))) as [ReturnType<typeof boxWords>, ReturnType<typeof boxWords>])
  return { ...kit, walls, label, labelPrint: print, fits }
}

/** Collects one pour's solids, which the caller of `buildMouldSolids` will own. */
export function pour(kit: Kit, foot: Footprint, poured: Manifold, rest: Pick<PourSolids, 'name' | 'board' | 'floorThickness' | 'plug' | 'wellPlug' | 'endPlugs' | 'cupHandle' | 'reliefCuts' | 'bends' | 'grips' | 'slots' | 'toCup'>): PourSolids {
  const pair = (p: readonly [Manifold, Manifold]): [Manifold, Manifold] => [copy(p[0]), copy(p[1])]
  return {
    ...rest,
    foot,
    board: copy(rest.board),
    plug: rest.plug && copy(rest.plug),
    wellPlug: rest.wellPlug ? copy(rest.wellPlug) : null,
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
export const roundOutside: EarPlaces = (api, s, contact) => [{ area: s.keep(rectangle(api, s, [-FAR, FAR], [-FAR, FAR]).subtract(s.keep(contact.hull()))), width: EARS.width }]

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
 * axis is at x = `middle`, and `lift` behind the plate's face on a trimmed board. None touch the side the plaster is cast on, or stand in a groove.
 */
const behindBoard = (solid: Manifold, floor: number, middle = 0, lift = 0): EarPlaces => (api, s, contact) => {
  const place = (area: CrossSection): EarPlace[] => [{ area, width: EARS.width }]
  const back = contact.bounds().max[1]
  const { min, max } = s.keep(contact.intersect(rectangle(api, s, [-FAR, FAR], [back - 0.05, FAR]))).bounds()
  const behind = rectangle(api, s, [min[0], max[0]], [back, FAR])
  const [axis, k, from] = [back - floor + lift, Math.SQRT1_2, HOLLOW.rise * 1.5 + lift * Math.SQRT2]
  // From just past a bar's top, out through the shell, which is at least twice `SEAL.in` thick here.
  const hits = solid.rayCast([middle + from * k, axis - from * k, 0.01], [middle + 500 * k, axis - 500 * k, 0.01]).map((hit) => (hit.position[0] - middle) / k).sort((a, b) => a - b)
  if (hits.length < 2 || hits[hits.length - 1] - hits[0] < 2 * SEAL.in - 0.5) return place(behind)
  const turned = (degrees: number): Point => [middle + FAR * Math.cos((degrees * Math.PI) / 180), axis - FAR * Math.sin((degrees * Math.PI) / 180)]
  const round = (r: number) => s.keep(s.keep(api.CrossSection.circle(r, 128)).translate([middle, axis]))
  // Only along the shell, not round the bars. A shell too narrow for that has them at the back alone.
  const inner = hits[0] - EARS.gap - EARS.width
  if (inner <= 0) return place(behind)
  const inside = s.keep(round(hits[0]).subtract(round(inner)))
  // Above the plate, if that comes up past the axis.
  const low = Math.max(20, lift > 0 ? (Math.asin(Math.min(1, (lift + HOLLOW.rise / 2) / hits[0])) * 180) / Math.PI : 0)
  const halves = [[low, 70], [110, 180 - low]].map(([a, b]) => s.keep(inside.intersect(s.keep(new api.CrossSection([[[middle, axis], turned(b), turned(a)]])))))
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
export function withEars(api: ManifoldApi, m: Project['mould'], solid: Manifold, places: EarPlaces): Manifold {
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
export const printKit = (api: ManifoldApi, m: Project['mould'], kit: Kit, name: string, pours: number): MouldSolids['print'] => [
  { name: `${name}-wall`, kind: 'wall', count: kit.twoKinds ? pours : 2 * pours, solid: printWall(api, m, kit.walls[0], kit.snapAt) },
  // The one on the handle's side, turned back to stand as the other does.
  ...(kit.twoKinds ? [{ name: `${name}-handle-wall`, kind: 'wall' as const, count: pours, solid: printTurned(api, m, kit) }] : []),
  ...(kit.labelPrint ? [{ name: `${name}-label`, kind: 'label' as const, count: pours, solid: copy(kit.labelPrint) }] : []),
  { name: `${name}-clip-jaw`, kind: 'clip', count: 2 * pours, solid: withEars(api, m, onBed(kit.jaw, ON_CAP), roundOutside) },
  { name: `${name}-clip-handle`, kind: 'handle', count: 2 * pours, solid: onBed(kit.handle, FLAT) },
]
/** The plug prints on its face, so the pot's foot gets the bed's finish. */
export const printPlug = (name: string, plug: Manifold | null): MouldSolids['print'] => (plug ? [{ name: `${name}-air-plug`, kind: 'plug', count: 1, solid: onBed(plug, ON_CAP) }] : [])
/** Radius for an air plug in a flat face this wide, or 0 for none. */
export const airRadius = (m: Project['mould'], flat: number) => {
  const r = Math.min(AIR.radius, flat - AIR.margin)
  return m.airRelease && r >= AIR.minRadius ? r : 0
}
export const printBoard = (api: ManifoldApi, m: Project['mould'], name: string, board: Manifold, turn = UPRIGHT, floor?: number, axis = 0, lift = 0): MouldSolids['print'][number] => {
  const solid = onBed(board, turn)
  return { name: `${name}-board`, kind: 'board', count: 1, solid: withEars(api, m, solid, floor === undefined ? roundOutside : behindBoard(solid, floor, axis, lift)) }
}

/**
 * A block poured over a pot that stands foot up on its board, whose top is at `top` in cup space: a whole one-piece
 * mould, the bottom half of a two-part one, or a base. `former` is what the plaster is cast on and `inner` its outline, never
 * outside it, foot ring first; both are in cup space. `keys` are too: what stands out past the board's top and what goes in.
 * The pot's axis is `across` from the middle of the block. Without `cutsToo`, a board with an air valve has no relief cuts.
 */
export function pourOverFoot(
  api: ManifoldApi,
  m: Project['mould'],
  { wall, recess, former, inner, top, foot, floor, keys, across = 0, cutsToo = true }: { wall: Wall; recess: Profile; former: Manifold; inner: Profile; top: number; foot: Footprint; floor: number; keys?: { raised: Manifold[]; hollows: Manifold[]; dips: Manifold[] }; across?: number; cutsToo?: boolean },
  tmp: ReturnType<typeof scope>['keep'],
) {
  /** Cup space to cast space: y = top - z. */
  const toCast = (x: Manifold) => tmp(tmp(x.rotate([90, 0, 0])).translate([across, top, 0]))
  const kit = castingKit(api, m, foot, floor, tmp)
  const around = tmp(kit.pourSpace.subtract(toCast(former)))
  const poured = keys ? tmp(api.Manifold.union([tmp(api.Manifold.difference([around, ...keys.hollows.map(toCast)])), ...keys.raised.map(toCast)])) : around
  const inset = toCast(tmp(insetPiece(api, extend(inner, 0, 2 * m.reliefSkin + OVERCUT), m.reliefSkin)))
  // In the flat middle of the cup's foot, high on the board and deep in the plaster. A texture can run right down to the
  // foot, so the valve keeps inside its troughs for as far up as the plug's seat goes.
  const ring = recess[0]?.[1] ?? 0
  const seatTo = ring + AIR.land + AIR.seat + AIR.chamber
  const air = airRadius(m, Math.min(recess[0]?.[0] ?? wall.plain[0][0], ...wall.inner.filter(([, z], i) => i === 0 || z <= seatTo).map(([r]) => r)))
  const valve = air > 0 ? kit.airValve(top - ring, air, across) : undefined
  const reliefCuts = valve && !cutsToo ? [] : reliefCutPositions(foot.halfWidth - chamferFor(m, foot), m)
  const board = kit.makeBoard(poured, { inset, top: top + 2 }, reliefCuts, valve, undefined, keys?.dips.map(toCast))
  return { kit, poured, board, valve, reliefCuts }
}
