import type { Manifold } from 'manifold-3d'
import { toArrays, type ManifoldApi } from '../geom/manifold'
import { castingKit, chamferFor, FACETS, footOutline, OVERCUT, seamLength, scope, type Footprint, type Vec3 } from './casting'
import { airDepth, BASE_KEY, CUP_HANDLE, KEY_MARGIN, FOOT, FOOT_RING_STEP, MIN_DRAFT, MIN_FLOOR_UNDER_KEY, MIN_SURROUND, NARROW_KEY, SEAL, sideCount, TRIM } from './defaults'
import { castsHandle, checkHandle, halfHandle, handleSolid, sweepHandle, type HandleCheck } from './cupHandle'
import { clipSlotsFor, hollowOut, shellInside, trimLift, type ClipSlots } from './hollow'
import { hollowSolid } from './importedPot'
import { cutsFlat, goesOutward } from './textures'
import { baseBlock, baseKeys, buildBase, topReach } from './base'
import { castPot, castScale, firedOutline, hasBase, recessDepth, seamOf } from './pot'
import { airRadius, INSIDE_DOWN, insetPiece, insideEdge, AS_CAST, keyGeometry, KEY_SEGMENTS, onBed, ON_RIM, pickBox, placeInCup, pour, pourOverFoot, printBoard, printKit, printPlug, reliefCutPositions, roundOutside, UPRIGHT, withAmounts, withEars, type Kit, type MouldSolids, type PourSolids } from './pours'
import { pryBar } from './pryBar'
import { aboveSeam, catches, clampSeam, freeTo, holdsOn, restingSeam, STRAIGHT, straightIn } from './seam'
import { extend, extendWell, footDisc, footPlug, maxRadius, minDraft, revolve, steepest, withGallery, type Profile } from './shape'
import { buildTwoPart } from './twoPart'
import { releaseOf } from './release'
import { wallSolid } from './wall'
import type { MouldResult, PieceKind, PieceResult, PlacedPiece, Project } from './types'

export { keyGeometry, placeInCup, reliefCutPositions, type MouldSolids, type PourSolids } from './pours'

const SIDE_NAMES = ['side-a', 'side-b', 'side-c', 'side-d'] as const
/** Least taper left on a key when its side pulls off a sloping parting face. */
const KEY_DRAFT = (8 * Math.PI) / 180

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
  return project.mouldType === 'one-piece' ? buildOnePiece(api, project, detail) : project.mouldType === 'two-part' ? buildTwoPart(api, project, detail) : buildSides(api, project, detail)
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
 *
 * With a **base** (`base.ts`) the sides start at a level seam up the pot instead, and stand on it.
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
  const { wall, footDiameter, recess, footRingCut, footRingStraightened, seam } = castPot(project, detail)
  const shape = { footDiameter }
  const ringDepth = recessDepth(recess)
  const cup = wall.plain
  const well = withGallery(cup, m, wall.rim)
  // A base that has no room under the handle is an inset foot instead.
  const inset = m.footStyle !== 'outside'
  /** The foot part where it fills the sides: smaller by `gap` than the socket it sits in. */
  const plug = (gap: number) => (inset ? footPlug(shape, t, gap) : footDisc(shape, gap))
  /** Where the foot part goes into the sides, if there is one, and the pot from there up. */
  const disc = seam === undefined ? plug(0) : []
  const [plainUp, innerUp] = seam === undefined ? [cup, wall.inner] : [aboveSeam(cup, seam), aboveSeam(wall.inner, seam)]
  const radius = wall.outer
  const bottom = seam ?? disc[0][1]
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
    return full >= well[well.length - 1][1] - 1e-6 && (seam === undefined || b.depth >= seam + t * MIN_SURROUND) && b.width / 2 >= least + shiftFor(least, narrowest)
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
  /** A pot from a file may be much shallower than it is wide: an oval, or a mug whose handle lies along the seam. */
  const shallow = wall.body && count === 2 && m.blockShape === 'box' ? Math.min(plain, Math.max(wall.body.acrossSeam + t, ends + t * MIN_SURROUND)) : plain
  const facets = FACETS[m.blockShape]
  /** How far the parting faces slope up from flat. */
  const slope = Math.PI / 2 - Math.PI / count

  // --- Sides: cast space is cup space for side A, and turned about the axis for the others.
  /** From the pot's axis to the back of each side. */
  const deep = fixed ? half : shallow
  // Offsetting the outline inwards takes the shell's thickness off its ends too, and the shell is thicker there for the bead.
  const spare = 2 * Math.max(m.shellThickness, 2 * SEAL.in)
  const aboveRim = inside.slice(cup.length)
  const potEdge = [...disc, ...innerUp, ...aboveRim]
  const hollowPot = { profile: extend(potEdge, spare, spare), shell: m.shellThickness, zMin: bottom, zMax: top }
  /** The sides' block with nothing trimmed off it. */
  const whole: Footprint = { halfWidth: half, zMin: bottom, zMax: top, depth: deep, squareEnds: true, back: facets.back, shared: fixed !== null, ...(m.hollowBoards ? { seals: [(disc[0] ?? innerUp[0])[0] - SEAL.in, inside[inside.length - 1][0] - SEAL.in] } : {}), ...(shift > 0 ? { axis: axisOf(0) } : {}) }
  // --- Base, if there is one: its keys come first, because the sides have the hollows for them.
  const under = seam === undefined ? null : baseBlock(m, half, deep, fixed ? fixed.depth : seam + t, count, fixed !== null)
  const lowKeys = (() => {
    if (seam === undefined || !under) return null
    // The most the pot reaches out beside a key.
    const near = seam + BASE_KEY.width * BASE_KEY.rise + 1
    const from = wall.points.reduce((most, z, i, p) => (i % 3 === 2 && z > seam - 1 && z < near ? Math.max(most, Math.hypot(p[i - 2], p[i - 1]), wall.body?.reach[Math.floor(i / 3 / wall.around)] ?? 0) : most), 0) + KEY_MARGIN
    const angle = Math.PI / 2 - Math.PI / count
    const places = Array.from({ length: count }, (_, i) => {
      const at = angle + (2 * Math.PI * i) / count
      return { angle: at, from: Math.max(from, i === 0 && handled ? reach + KEY_MARGIN : 0), to: topReach(m, under, axisOf(0), at) }
    })
    // A block that is longer on the handle's side only fits one way round as it is.
    return baseKeys(api, m, seam, places, angle, !wall.sidesMatch && !handled, tmp)
  })()
  const lowest = seam === undefined ? (inset ? bottom : 0) : seam + lowKeys!.height
  // On a slope a key needs to be shallower to pull straight off.
  const keyed = fixed ? { mould: { ...m, keyRadius: Math.min(m.keyRadius, Math.max(narrowest, Math.min(plain - ends, half + shift - reach) - m.keyInset - 2)) } } : project
  const keys = keyGeometry(keyed, seamLength(m.blockShape, plain, chamferFor(m, whole), slope), lowest, top, slope > 0 ? Math.tan((Math.PI / 2 - slope - KEY_DRAFT) / 2) : undefined)
  const reliefCuts = m.hollowBoards ? [] : reliefCutPositions(plain - chamferFor(m, whole), m)
  // Thick enough to keep a floor under the key dips.
  const floor = Math.max(m.boxFloorThickness, keys.depth - keys.clearance + MIN_FLOOR_UNDER_KEY)
  /**
   * How far the board's top is above the pot's axis, and the slots for the clips in its back. Three or four sides never come
   * down that far, so the board can do without what is under their lowest edge. A fixed box keeps it, or its walls wouldn't
   * fit every design.
   */
  const { lift, slots } = ((): { lift: number; slots: ClipSlots | null } => {
    if (!m.trimBoards || slope === 0 || fixed || (m.hollowBoards && m.endPlugs)) return { lift: 0, slots: null }
    // The walls' bevel stays under the plaster's outer edge.
    const most = Math.min(Math.min(...potEdge.map(([r]) => r)) * Math.sin(slope), plain * Math.tan(slope) - m.edgeChamfer) - TRIM.under
    if (!m.hollowBoards) return { lift: trimLift(most, null), slots: null }
    const shell = shellInside(api, hollowPot)
    const highest = trimLift(most, null)
    const within = (x: number, y: number) => x <= half - chamferFor(m, whole) && (facets.back ?? []).every((q) => x * Math.cos(q) + y * Math.sin(q) <= half)
    const reach = keys.straight / 2 + keys.radius
    const slots = m.clipSlots && highest > 0 ? clipSlotsFor(shell, { lift: highest, floor, slope, within, keys: { depth: keys.depth, spans: keys.centres.map(([, z]): [number, number] => [z - reach, z + reach]) } }) : null
    return slots ? { lift: highest, slots } : { lift: trimLift(most, shell), slots: null }
  })()
  const sides: Footprint = { ...whole, depth: deep - lift, ...(lift > 0 ? { axisHeight: -lift } : {}) }
  const kit = castingKit(api, m, sides, floor, tmp)
  /** The kit for each side's own board. They differ only in where the pot is. */
  const kits = shift > 0 ? [kit, castingKit(api, m, { ...sides, axis: axisOf(1) }, floor, tmp)] : [kit]
  const potCut = tmp(wallSolid(api, wall, disc.length > 0 ? extend(disc, OVERCUT, 0) : [], extend(aboveRim, 0, OVERCUT)))
  const formerCut = lowKeys ? tmp(Manifold.union([potCut, ...lowKeys.hollows])) : potCut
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
  /** From the pot's own place to where it is in side `i`'s cast space: its axis is across from the middle, or under the board's top. */
  const inBox = (x: Manifold, i: number) => (shift > 0 || lift > 0 ? tmp(x.translate([axisOf(i), -lift, 0])) : x)
  const pourAround = (cut: Manifold, i: number, { hollows, bumps }: ReturnType<typeof keysOn>) =>
    tmp(Manifold.union([tmp(Manifold.difference([tmp((kits[i] ?? kit).pourSpace.subtract(inBox(cut, i))), ...(valley ? [valley.space] : []), ...hollows.map((x) => inBox(x, i))])), ...bumps.map((x) => inBox(x, i))]))
  const past = 2 * m.reliefSkin + OVERCUT
  const piece = { inset: tmp(insetPiece(api, extend(potEdge, past, past), m.reliefSkin)), top: valley ? half - lift - kit.chamfer - 0.01 : ends + 2 }
  const hollowed = m.hollowBoards ? hollowOut(api, { ...hollowPot, floor, slope, lift, slots, plugGap: m.endPlugs ? m.boardClearance : undefined }) : null
  if (hollowed) for (const x of [hollowed.cut, hollowed.plugs?.foot, hollowed.plugs?.rim]) if (x) tmp(x)
  const endPlugsOf = (i: number) => (['foot', 'rim'] as const).flatMap((end) => {
    const solid = hollowed?.plugs?.[end]
    return solid ? [{ end, solid: (kits[i] ?? kit).clearOfEnds(inBox(solid, i)) }] : []
  })
  const endPlugs = endPlugsOf(0)
  /** Half of the handle for side A's board. Side B's is its mirror image. */
  const half1 = handled && sweep && halfHandle(api, handled, sweep, { pot: potCut, clear: tmp(insetPiece(api, extend([...disc, ...plainUp, ...aboveRim], past, past), -m.boardClearance)), gap: m.boardClearance, floor, skin: m.reliefSkin })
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
  const lower = ((): { name: 'foot' | 'base'; foot: Footprint; kit: Kit; poured: Manifold; board: Manifold; floor: number; valve: { plug: Manifold } | undefined; cuts: number[]; toCup: PourSolids['toCup'] } => {
    if (seam !== undefined && under && lowKeys) {
      const made = buildBase(api, m, { wall, recess, seam }, under, lowKeys, axisOf(0), tmp)
      return { name: 'base', foot: under, kit: withAmounts(made.kit, project, 'BASE', made.poured.volume()), poured: made.poured, board: made.board, floor: made.floor, valve: made.valve, cuts: made.reliefCuts, toCup: { turn: [-90, 0, 0], lift: seam, ...(shift > 0 ? { across: axisOf(0) } : {}) } }
    }
    const sunk = inset ? 0 : FOOT.discHeight
    const across = inset ? footDiameter / 2 - FOOT.discGap : half
    // In a fixed box the board's thickness, and so its walls' height, changes only in steps with the foot ring's depth.
    const steady = fixed !== null && !inset
    const foot: Footprint = { halfWidth: across, zMin: inset ? -across : -deep, zMax: inset ? across : deep, depth: t, squareEnds: false, shared: steady, ...(inset ? { round: { groove: FOOT.lock } } : { outline: footOutline(m.blockShape, count) }) }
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
    const hollow = wall.body ? [] : [...recess].reverse()
    const above = inset ? hollow : [...plug(FOOT.discGap), ...hollow]
    const hollowed = wall.body ? hollowSolid(api, wall.body) : null
    const boss = hollowed ? [...(inset ? [] : [tmp(tmp(tmp(revolve(api, extend(plug(FOOT.discGap), OVERCUT, 0))).rotate([90, 0, 0])).translate([footAxis, -sunk, 0]))]), tmp(tmp(tmp(hollowed).rotate([90, 0, 0])).translate([footAxis, -sunk, 0]))] : above.length > 0 ? [tmp(tmp(tmp(revolve(api, extend(above, OVERCUT, 0))).rotate([90, 0, 0])).translate([footAxis, -sunk, 0]))] : []
    const pouredFoot = tmp(Manifold.union([footKit.pourSpace, ...boss]))
    // No relief cuts: the sunken shape stops this board folding, and its tapers let go without.
    const valve = airFoot > 0 ? footKit.airValve(footFace, airFoot, footAxis) : undefined
    const boardFoot = footKit.makeBoard(pouredFoot, undefined, [], valve)
    return { name: 'foot', foot, kit: withAmounts(footKit, project, 'FOOT', pouredFoot.volume()), poured: pouredFoot, board: boardFoot, floor: floorFoot, valve, cuts: [], toCup: footToCup }
  })()
  const lowKit = lower.kit

  // The sides share their walls, so if they differ there is enough for the biggest.
  const sideKit = withAmounts(kit, project, 'SIDE', Math.max(...cast.map((x) => x.poured.volume())), 'HANDLE SIDE')
  // Turned half round, side A's walls are side B's.
  const kitOf = (i: number): Kit => (shift > 0 && i === 1 ? { ...sideKit, walls: [kit.turnedRound(sideKit.walls[1]), kit.turnedRound(sideKit.walls[0])] } : sideKit)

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
    release: releaseOf(wall, count, seam),
    textured: wall.textured && !wall.body,
    sidesMatch,
    draftAngle: null,
    seam: seam ?? null,
    handled: !!handled,
    hasHandle: !!handled || (wall.body?.handle ?? null) !== null,
    hollowCut: wall.body?.hollowCut ?? false,
    boxNote,
    noRoomForAir: m.airRelease && !lower.valve,
    noRoomForPlugs: m.hollowBoards && m.endPlugs && endPlugs.length < 2,
    footRingCut,
    footRingStraightened,
    noRoomForAmounts: sideKit.fits === false || lowKit.fits === false,
    pours: [
      ...SIDE_NAMES.slice(0, count).map((name, i) => {
        const { poured, board, cupHandle, cuts, plugs } = cast[i] ?? cast[0]
        const axis = { ...(shift > 0 ? { across: axisOf(i) } : {}), ...(lift > 0 ? { up: -lift } : {}) }
        return pour(kitOf(i), i === 1 && shift > 0 ? { ...sides, axis: axisOf(1) } : sides, poured, { name, board, floorThickness: floor, plug: null, endPlugs: plugs, cupHandle, reliefCuts: cuts, grips: hollowed?.grips, slots, bends: hollowed ? [axis.across ?? 0] : cuts, toCup: { turn: [0, 0, (360 * i) / count], lift: 0, ...axis } })
      }),
      pour(lowKit, lower.foot, lower.poured, { name: lower.name, board: lower.board, floorThickness: lower.floor, plug: lower.valve?.plug ?? null, endPlugs: [], cupHandle: null, reliefCuts: lower.cuts, bends: lower.cuts, toCup: lower.toCup }),
    ],
    print: [...(sidesMatch ? [{ ...printBoard(api, m, 'side', cast[0].board, ON_RIM, floor, 0, lift), count }] : cast.map(({ board }, i) => printBoard(api, m, SIDE_NAMES[i], board, ON_RIM, floor, shift > 0 ? axisOf(i) : 0, lift))), ...cast.flatMap(({ cupHandle }, i): MouldSolids['print'] => (cupHandle ? [{ name: `${SIDE_NAMES[i]}-handle`, kind: 'cup-handle', count: 1, solid: withEars(api, m, onBed(cupHandle, UPRIGHT), roundOutside) }] : [])), ...endPlugs.map(({ end, solid }): MouldSolids['print'][number] => ({ name: `side-${end}-plug`, kind: 'end-plug', count, solid: onBed(solid, end === 'rim' ? AS_CAST : INSIDE_DOWN) })), ...printKit(api, m, sideKit, 'side', count), printBoard(api, m, lower.name, lower.board), ...printPlug(lower.name, lower.valve?.plug ?? null), ...printKit(api, m, lowKit, lower.name, 1), ...(slots && m.pryBars ? [{ name: 'pry-bar', kind: 'pry-bar' as const, count: 2, solid: pryBar(api) }] : [])],
  }
  s.free()
  return solids
}

/** The middle of the inner end of each slot for a clip, in cup space. */
function slotEnds({ slots, floorThickness, toCup: { turn, across = 0, up = 0 } }: PourSolids): Vec3[] {
  if (!slots) return []
  const [c, s] = [Math.cos((turn[2] * Math.PI) / 180), Math.sin((turn[2] * Math.PI) / 180)]
  return [-1, 1].map((side) => {
    const [x, y] = [side * slots.x - across, slots.deep - floorThickness - up]
    return [x * c - y * s, x * s + y * c, slots.z]
  })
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
  const { kit, poured, board, valve, reliefCuts } = pourOverFoot(api, m, { wall, recess, former: tmp(wallSolid(api, wall, recess, extend(aboveRim, 0, OVERCUT))), inner: [...insideEdge(wall, recess), ...aboveRim], top, foot, floor: m.boxFloorThickness }, tmp)
  const release = releaseOf(wall, 0)
  const wholeKit = withAmounts(kit, project, null, poured.volume())
  const solids: MouldSolids = {
    shape: wallSolid(api, wall, recess),
    cavity: wallSolid(api, wall, recess, aboveRim),
    keys: null,
    plain: cup,
    release,
    textured: wall.textured && !wall.body,
    sidesMatch: true,
    // A pot from a file is judged by how much of it is steep, not by its steepest facet.
    draftAngle: wall.body ? null : release.leastDraft,
    seam: null,
    handled: false,
    hasHandle: (wall.body?.handle ?? null) !== null,
    hollowCut: false,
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
  for (const p of s.pours) for (const x of [p.plaster, p.poured, p.board, ...(p.plug ? [p.plug] : []), ...(p.wellPlug ? [p.wellPlug] : []), ...p.endPlugs.map((x) => x.solid), ...(p.cupHandle ? [p.cupHandle] : []), ...(p.label ? [p.label] : []), ...p.walls, ...p.clips, ...p.handles]) x.delete()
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

/** What stops a two-part mould's halves letting go, and what would help. Heights are fired mm, as they are drawn. */
function seamWarnings(project: Project, { textured, release }: MouldSolids): string[] {
  const { curve } = firedOutline(project)
  const held = catches(curve, seamOf(project))
  if (holdsOn(held)) {
    const best = restingSeam(curve)
    const what = [...(held.bottom.length > 0 ? ['gets narrower below the seam, so the bottom half holds on to it'] : []), ...(held.top.length > 0 ? ['gets wider above the seam, so the top half holds on to it'] : [])].join(' and ')
    const goes = !holdsOn(catches(curve, best))
    const widensAllTheWay = curve.every(([r], i) => i === 0 || r >= curve[i - 1][0] - 1e-6)
    return [`The pot ${what}. ${goes ? `Move the seam to ${Math.round(best * 10) / 10} mm, where the pot is widest.` : widensAllTheWay ? 'It widens all the way up, so a one-piece mould suits it.' : 'No level seam will let this shape out, so change to a three-part mould.'}`]
  }
  if (textured && release.locking) return ['The texture holds on to the mould above or below the seam. Change to a three-part mould, or use upright waves or flutes with no fades.']
  // Measured in the mould, where the plaster is, from the same outline the starting points are judged by.
  const k = castScale(project.shrinkagePercent)
  const straight = straightIn(curve.map(([r, z]) => [r * k, z * k]), seamOf(project) * k)
  const stuck = (['bottom', 'top'] as const).filter((half) => straight[half] > STRAIGHT.most)
  if (stuck.length > 0) return [`The pot is nearly straight for ${stuck.map((half) => `${Math.round(straight[half])} mm of the ${half} half`).join(' and ')}, so it may stick there. Give it a taper of at least ${STRAIGHT.taper}°, or change to a three-part mould.`]
  return []
}

/** What stops a base letting go of the pot, and what would help. The sides on it pull straight out, whatever is above the seam. */
function baseWarnings(project: Project, { textured, release }: MouldSolids): string[] {
  const { curve, height } = firedOutline(project)
  const seam = seamOf(project)
  if (catches(curve, seam).bottom.length > 0) {
    const free = freeTo(curve)
    const fits = clampSeam(free, height) <= free + 1e-6
    return [`The pot gets narrower below the seam, so the base holds on to it. ${fits ? `Move the seam down to ${Math.floor(free * 10) / 10} mm or lower.` : 'It is narrower right from the foot, so use an inset or outside foot.'}`]
  }
  if (textured && release.lockedSides.includes(sideCount(project.mouldType))) return ['The texture holds on to the base below the seam. Lower the seam, or use upright waves or flutes with no foot fade.']
  const k = castScale(project.shrinkagePercent)
  const { bottom } = straightIn(curve.map(([r, z]) => [r * k, z * k]), seam * k)
  return bottom > STRAIGHT.most ? [`The pot is nearly straight for ${Math.round(bottom)} mm of the base, so it may stick there. Lower the seam, or give it a taper of at least ${STRAIGHT.taper}°.`] : []
}

/** What stops a mould letting go of a pot from a file, or printing without supports, and what would help. */
function importWarnings(project: Project, { release, hollowCut, hasHandle }: MouldSolids): string[] {
  const sided = sideCount(project.mouldType) > 0
  return [
    ...(release.locking ? ['This shape locks into the mould where it is shown in red. The Start tab says which kind of mould lets go of it.'] : release.straight ? [`About ${Math.round(release.straight)} mm of this shape runs straight along the way the mould comes off, so it may stick there. The Start tab says which kind of mould suits it best.`] : []),
    ...(release.steepest > 45.05 && project.mouldType !== 'two-part' ? [`${hasHandle && sided ? 'The handle' : 'This shape'} overhangs by more than 45° as its ${sided ? 'side boards print' : 'board prints'}, so ${sided ? 'they' : 'it'} will need supports.`] : []),
    ...(hollowCut ? ['The hollow under this foot comes too close to its edge for a round foot part, so the outer part of it has been filled in. Choose a base to keep all of it.'] : []),
  ]
}

/** Builds the mould and returns plain arrays (for the worker, the views and the exports). */
export function buildMould(api: ManifoldApi, project: Project, detail = 1): MouldResult {
  const solids = buildMouldSolids(api, project, detail)
  try {
    const warnings: string[] = []
    const { release, textured } = solids
    const sides = sideCount(project.mouldType)
    // A base's part of the pot isn't on the side boards.
    const plainOverhang = steepest(sides > 0 && solids.seam !== null ? aboveSeam(solids.plain, solids.seam) : solids.plain)
    const imported = project.potSource === 'import' && project.imported !== null
    if (imported) warnings.push(...importWarnings(project, solids))
    if (release.steepest > 45.05 && !imported) {
      const why = plainOverhang > 45 ? 'The cup spreads out steeply below its rim' : 'The texture has ledges steeper than 45°'
      if (project.mouldType === 'one-piece') warnings.push(`${why}, so its board will need supports.`)
      // What holds a half of the mould on is what overhangs on its board, and `seamWarnings` says so.
      else if (project.mouldType === 'two-part') void 0
      else warnings.push(`${why}, so the side boards will need supports.`)
    }
    const { type, plainFoot, plainRim } = project.pot.texture
    const flat = cutsFlat(project.pot.texture)
    if (sides > 0 && !imported && release.lockedSides.some((i) => i < sides)) {
      const pattern = type === 'waves' ? 'use fewer waves' : type === 'flutes' ? 'use fewer flutes' : 'make the pattern bigger'
      const more = { 'three-part': ' A four-part or five-part mould also lets go more easily.', 'four-part': ' A five-part mould also lets go more easily.', 'five-part': '' }[project.mouldType as 'three-part' | 'four-part' | 'five-part']
      warnings.push(`The texture locks into the mould near the seam. ${flat ? 'Use more faces' : `Lower the ${goesOutward(type) ? 'amplitude' : 'depth'}, ${pattern}`}, or widen the seam fade.${more}`)
    }
    if (solids.draftAngle !== null && !imported) {
      const plainDraft = minDraft(solids.plain)
      const least = Math.max(0, solids.draftAngle).toFixed(1)
      if (plainDraft < -0.05) warnings.push("This shape gets narrower on the way up, so it won't lift out of a one-piece mould. Change to a three-part mould, or make it widen all the way to the rim.")
      else if (textured && solids.draftAngle < -0.05) warnings.push(`The texture stops this pot lifting out of a one-piece mould. Change to a three-part mould, or ${type === 'waves' || type === 'flutes' ? `set the foot and rim fades${plainFoot + plainRim > 0 ? ' and the smooth bands' : ''} to 0` : 'use upright waves or flutes'}.`)
      else if (solids.draftAngle < MIN_DRAFT - 0.05) warnings.push(`This ${textured ? 'texture leaves a taper of' : 'shape tapers by'} only ${least}° in places, so it may stick in a one-piece mould. Give it at least ${MIN_DRAFT}°, or change to a three-part mould.`)
    }
    if (solids.seam !== null && !imported) warnings.push(...(sides > 0 ? baseWarnings : seamWarnings)(project, solids))
    if (sides > 0 && project.mould.footStyle === 'seam' && !hasBase(project)) warnings.push('The handle starts too close to the foot to leave room for a base under it, so the mould has an inset foot. Move its lower join up.')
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
      return [place('board')(p.board), ...(p.plug ? [place('plug')(p.plug)] : []), ...(p.wellPlug ? [place('well-plug')(p.wellPlug)] : []), ...p.endPlugs.map((x) => place('end-plug')(x.solid)), ...(p.cupHandle ? [place('cup-handle')(p.cupHandle)] : []), ...p.walls.map(place('wall')), ...(p.label ? [place('label')(p.label)] : []), ...p.clips.map(place('clip')), ...p.handles.map(place('handle'))]
    })
    const parts = solids.pours.map((p) => {
      check(`${p.name} plaster`, p.plaster)
      return { name: p.name, plaster: placed(p.plaster, p.toCup), poured: placed(p.poured, asPoured(p)), pouredVolume: p.poured.volume(), bends: p.bends, hollow: p.grips !== undefined, slots: slotEnds(p) }
    })
    return { shape: toArrays(solids.shape), cavity: toArrays(solids.cavity), parts, pieces, assembly, draftAngle: solids.draftAngle, seam: solids.seam, locking: solids.release.locking, lockedParts: solids.release.lockedSides.map((i) => solids.pours[i].name), sidesMatch: solids.sidesMatch, handled: solids.handled, hasHandle: solids.hasHandle, imported, warnings }
  } finally {
    deleteSolids(solids)
  }
}
