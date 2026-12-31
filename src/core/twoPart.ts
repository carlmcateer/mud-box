import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { blockOutline, castingKit, chamferFor, FACETS, OVERCUT, scope, type Footprint } from './casting'
import { KEY_MARGIN, MAX_KEY_SLOPE, MIN_FLOOR_UNDER_KEY, MIN_SURROUND, WELL_EXTENSION_FLARE, WELL_PLUG } from './defaults'
import { castPot } from './pot'
import { insetPiece, insideEdge, KEY_SEGMENTS, onBed, ON_CAP, pickBox, pour, pourOverFoot, printBoard, printKit, printPlug, reliefCutPositions, withAmounts, type MouldSolids } from './pours'
import { aboveSeam } from './seam'
import { extend, extendWell, maxRadius, revolve, withGallery, type Profile } from './shape'
import { releaseOf } from './release'
import { wallSolid } from './wall'
import type { Project } from './types'

/** Four keys on a level seam, one towards each corner of the block. */
export interface CornerKeys {
  /** Directions from the axis, radians, and how far out each key's middle is. */
  angles: number[]
  out: number
  radius: number
  depth: number
  /** How far apart the centres of a key's round ends are, across the direction it lies in: 0 for a round key. */
  straight: number
  clearance: number
  sphereRadius: number
}

/** How far a point is inside a convex outline (less than 0 if it is outside). */
const inside = (outline: [number, number][], [x, y]: [number, number]) =>
  outline.reduce((least, [x0, y0], i) => {
    const [x1, y1] = outline[(i + 1) % outline.length]
    return Math.min(least, ((x1 - x0) * (y - y0) - (y1 - y0) * (x - x0)) / Math.hypot(x1 - x0, y1 - y0))
  }, Infinity)

/**
 * Where the keys go and how big they can be: as set, but shorter and then narrower where the plaster between the pot
 * (`clearOf` from the axis) and the block's bevelled edge has no room for that.
 */
export function cornerKeys(m: Project['mould'], foot: Footprint, clearOf: number): CornerKeys {
  const chamfer = chamferFor(m, foot)
  const edge = blockOutline(foot, chamfer, chamfer)
  const angles = [0, 1, 2, 3].map((i) => Math.PI / 4 + (i * Math.PI) / 2)
  const [c, s] = [Math.cos(angles[0]), Math.sin(angles[0])]
  const within = (out: number, straight: number, r: number) => [-1, 1].every((end) => inside(edge, [out * c - (end * straight * s) / 2, out * s + (end * straight * c) / 2]) >= r + 1)
  const size = (radius: number, straight: number) => {
    const least = clearOf + KEY_MARGIN + radius
    let most = least
    if (!within(most, straight, radius)) return null
    while (within(most + 0.25, straight, radius) && most < 2 * foot.halfWidth) most += 0.25
    const depth = Math.min(m.keyDepth, radius * MAX_KEY_SLOPE)
    return { angles, out: (least + most) / 2, radius, depth, straight, clearance: Math.min(m.keyClearance, depth / 2), sphereRadius: (radius * radius + depth * depth) / (2 * depth) }
  }
  for (let radius = m.keyRadius; radius > 1; radius -= 0.5)
    for (let straight = Math.max(0, m.keyLength - 2 * m.keyRadius); straight >= 0; straight = straight > 0 ? Math.max(0, straight - 1) : -1) {
      const fits = size(radius, straight)
      if (fits) return fits
    }
  return { angles, out: clearOf + KEY_MARGIN + 1, radius: 1, depth: 0.4, straight: 0, clearance: Math.min(m.keyClearance, 0.2), sphereRadius: 1.45 }
}

/**
 * The plug that forms the slip well, in cup space, with the socket for its stem. `well` is the well's side from the
 * rim to past the top of the poured plaster, at `pourTop`; `neck` is the pot's side below the rim, never outside it.
 */
function wellPlug(api: ManifoldApi, { well, neck, rim, seam, pourTop, wide }: { well: (above: number) => Profile; neck: Profile; rim: number; seam: number; pourTop: number; wide: number }, keep: ReturnType<typeof scope>['keep']) {
  const { Manifold } = api
  const P = WELL_PLUG
  const box = (x: [number, number], y: [number, number], z: [number, number]) => keep(keep(Manifold.cube([x[1] - x[0], y[1] - y[0], z[1] - z[0]])).translate([x[0], y[0], z[0]]))
  const rod = (r: number, z0: number, z1: number) => keep(keep(Manifold.cylinder(z1 - z0, r, r, 96)).translate([0, 0, z0]))
  // Pockets to pull it out by need a finger's width each side of the web.
  const reach = maxRadius(well(P.above)) - P.edge
  const deep = Math.min(P.deep, pourTop + P.above - rim - P.edge)
  const wing = Math.min(P.pocket, Math.sqrt(Math.max(0, reach * reach - 64)) - P.web / 2)
  const pinched = deep >= P.least && wing >= 12
  const side = well(pinched ? P.above : P.knob)
  const top = side[side.length - 1][1]
  const pockets = pinched
    ? [-1, 1].map((way) => {
        const [near, far] = [P.web / 2, P.web / 2 + wing]
        const half = Math.sqrt(reach * reach - far * far)
        const at = (x0: number, x1: number, z: number) => [x0, x1].flatMap((x) => [-half, half].map((y): [number, number, number] => [way * x, y, z]))
        // It prints wide end down, so the pocket's roof slopes up to a ridge at 45°.
        return keep(Manifold.hull([...at(near, far, top + OVERCUT), ...at(near, far, top - Math.max(0.5, deep - wing / 2)), ...at((near + far) / 2, (near + far) / 2, top - deep)]))
      })
    : []
  const length = Math.min(P.stem, rim - seam - 3)
  const narrow = Math.min(...neck.filter(([, z]) => z >= rim - length - 1).map(([r]) => r))
  const r = Math.max(P.leastStem, Math.min(P.stemRadius, narrow - P.around))
  const stem = keep(Manifold.hull([rod(r - P.stemGap, rim - length + 1, rim + 0.5), rod(r - P.stemGap - 1, rim - length, rim - length + 1)]))
  // Ribs press just into the socket. Each leads in and out, so the plug goes in straight and prints without supports.
  const ribs = Array.from({ length: P.ribs }, (_, i) =>
    keep(keep(Manifold.hull([box([0, r + P.grip], [-0.6, 0.6], [rim - length + 2.5, rim - 1.5]), box([0, r - P.stemGap - 0.01], [-0.6, 0.6], [rim - length + 1.5, rim - 0.5])])).rotate([0, 0, 45 + (360 * i) / P.ribs])),
  )
  const body = keep(revolve(api, side))
  return {
    plug: keep(Manifold.difference([keep(Manifold.union([body, stem, ...ribs])), ...pockets])),
    // Everything above the rim goes too, so the pot ends flat there.
    socket: keep(Manifold.union([rod(r, rim - length - 0.5, rim + OVERCUT), box([-wide, wide], [-wide, wide], [rim, rim + 2 * OVERCUT])])),
    /** What the relief cuts keep out of. */
    column: rod(r + P.around, seam - 100, rim + OVERCUT),
  }
}

/**
 * Two halves that part at a level seam. The **bottom** half is a one-piece mould of the pot below it: the pot stands
 * foot up on its board and plaster covers it. For the **top** half the rest of the pot stands rim up, with a loose plug
 * on its rim that forms the slip well and comes out before the plaster does: the well is wider than the rim, so the
 * plaster would lock onto it. In use the spare clay is cut out of the well before the top half lifts off.
 *
 * Both halves of the pot stand on their widest end, so nothing on either board overhangs. Three of the bottom half's
 * keys are raised and the last is hollow, so the halves only go together one way round.
 */
export function buildTwoPart(api: ManifoldApi, project: Project, detail: number): MouldSolids {
  const { Manifold } = api
  const s = scope()
  const tmp = s.keep
  const m = project.mould
  const t = m.plasterThickness
  const pot = castPot(project, detail)
  const { wall, recess } = pot
  const seam = pot.seam!
  const cup = wall.plain
  const rim = cup[cup.length - 1][1]
  const fitted = withGallery(cup, m, wall.rim)
  const wellTop = fitted[fitted.length - 1][1]
  const least = t * MIN_SURROUND
  const { box: fixed, note: boxNote } = pickBox(m, (b) => b.depth >= seam + least && b.depth >= wellTop - seam - 1e-6 && b.width / 2 >= Math.max(wall.outer, maxRadius(extendWell(fitted, seam + b.depth))) + least)
  // In a fixed box both halves are as deep as each other: more plaster goes under the foot, and the well runs on up.
  const whole = fixed ? extendWell(fitted, seam + fixed.depth) : fitted
  const aboveRim = whole.slice(cup.length)
  const top = whole[whole.length - 1][1]
  const half = fixed ? fixed.width / 2 : Math.max(wall.outer + t, maxRadius(whole) + least)
  const block = (depth: number): Footprint => ({ halfWidth: half, zMin: -half, zMax: half, depth, squareEnds: false, outline: FACETS[m.blockShape].whole, shared: fixed !== null })
  const [low, high] = [block(fixed ? fixed.depth : seam + t), block(top - seam)]

  // --- Keys, in cup space. `up` is one that stands on the bottom half.
  const chamfered = chamferFor(m, low) > chamferFor(m, high) ? low : high
  const keys = cornerKeys(m, chamfered, wall.outer)
  const key = (i: number, up: boolean, grow: number) => {
    const way = up ? 1 : -1
    const ball = tmp(Manifold.sphere(keys.sphereRadius + grow, KEY_SEGMENTS))
    const ends = [-1, 1].map((end) => tmp(ball.translate([keys.out, (end * keys.straight) / 2, seam + way * (keys.depth - keys.sphereRadius)])))
    return tmp(tmp(keys.straight > 0 ? Manifold.hull(ends) : ends[0].translate([0, 0, 0])).rotate([0, 0, (keys.angles[i] * 180) / Math.PI]))
  }
  const places = (up: boolean) => (up ? [0, 1, 2] : [3])
  const raised = (up: boolean) => places(up).map((i) => tmp(key(i, up, -keys.clearance).trimByPlane([0, 0, up ? 1 : -1], up ? seam : -seam)))
  const hollows = (up: boolean) => places(up).map((i) => key(i, up, 0))
  /** The dips in a board that form raised keys, grown by the skin the relief cuts must leave. */
  const dips = (up: boolean) => places(up).map((i) => key(i, up, m.reliefSkin - keys.clearance))
  const floor = Math.max(m.boxFloorThickness, keys.depth - keys.clearance + MIN_FLOOR_UNDER_KEY)

  // --- Bottom half: y = seam - z.
  const solid = tmp(wallSolid(api, wall, recess))
  const bottom = pourOverFoot(api, m, { wall, recess, former: solid, inner: insideEdge(wall, recess, seam), top: seam, foot: low, floor, keys: { raised: raised(true), hollows: hollows(false), dips: dips(true) } }, tmp)

  // --- Top half: y = z - seam.
  const toCast = (x: Manifold) => tmp(tmp(x.rotate([-90, 0, 0])).translate([0, -seam, 0]))
  const cuts = reliefCutPositions(half - chamferFor(m, high), m)
  const kit = castingKit(api, m, high, floor, tmp)
  const pourTop = seam + kit.full
  /** The well's side, on up past the top of the poured plaster. */
  const well = (above: number): Profile => {
    const [r, z] = aboveRim[aboveRim.length - 1]
    const side = [...aboveRim, [r + (pourTop + above - z) * Math.tan(WELL_EXTENSION_FLARE), pourTop + above] as [number, number]]
    return side[0][1] > rim + 1e-6 ? [[wall.rim, rim], ...side] : side
  }
  const plug = wellPlug(api, { well, neck: aboveSeam(wall.inner, seam), rim, seam, pourTop, wide: half }, tmp)
  const potAndWell = tmp(wallSolid(api, wall, [], well(WELL_PLUG.above)))
  const pouredTop = tmp(Manifold.union([tmp(Manifold.difference([kit.pourSpace, toCast(potAndWell), ...hollows(true).map(toCast)])), ...raised(false).map(toCast)]))
  const inset = toCast(tmp(insetPiece(api, extend(aboveSeam(wall.inner, seam), 2 * m.reliefSkin + OVERCUT, 0), m.reliefSkin)))
  const boardTop = kit.makeBoard(pouredTop, { inset, top: rim - seam + OVERCUT }, cuts, { bore: toCast(plug.socket), column: toCast(plug.column) }, undefined, dips(false).map(toCast))

  const bottomKit = withAmounts(bottom.kit, project, 'BOTTOM', bottom.poured.volume())
  const topKit = withAmounts(kit, project, 'TOP', pouredTop.volume())
  const labels = [bottomKit, topKit].flatMap((x, i): MouldSolids['print'] => (x.labelPrint ? [{ name: `${NAMES[i]}-label`, kind: 'label', count: 1, solid: x.labelPrint.translate([0, 0, 0]) }] : []))
  // The same boxes for both halves, where they are the same size.
  const kits: MouldSolids['print'] = fixed ? [...printKit(api, m, { ...bottomKit, labelPrint: null }, 'half', 2), ...labels] : [...printKit(api, m, bottomKit, NAMES[0], 1), ...printKit(api, m, topKit, NAMES[1], 1)]
  const plugTop = toCast(plug.plug)
  const solids: MouldSolids = {
    shape: solid.translate([0, 0, 0]),
    cavity: wallSolid(api, wall, recess, aboveRim),
    keys: null,
    plain: cup,
    seam,
    release: releaseOf(wall, 0, seam),
    textured: wall.textured && !wall.body,
    sidesMatch: true,
    draftAngle: null,
    handled: false,
    hasHandle: (wall.body?.handle ?? null) !== null,
    hollowCut: false,
    boxNote,
    noRoomForAir: m.airRelease && !bottom.valve,
    noRoomForPlugs: false,
    footRingCut: pot.footRingCut,
    footRingStraightened: pot.footRingStraightened,
    noRoomForAmounts: bottomKit.fits === false || topKit.fits === false,
    pours: [
      pour(bottomKit, low, bottom.poured, { name: NAMES[0], board: bottom.board, floorThickness: floor, plug: bottom.valve?.plug ?? null, endPlugs: [], cupHandle: null, reliefCuts: bottom.reliefCuts, bends: bottom.reliefCuts, toCup: { turn: [-90, 0, 0], lift: seam } }),
      pour(topKit, high, pouredTop, { name: NAMES[1], board: boardTop, floorThickness: floor, plug: null, wellPlug: plugTop, endPlugs: [], cupHandle: null, reliefCuts: cuts, bends: cuts, toCup: { turn: [90, 0, 0], lift: seam } }),
    ],
    print: [printBoard(api, m, NAMES[0], bottom.board), ...printPlug(NAMES[0], bottom.valve?.plug ?? null), printBoard(api, m, NAMES[1], boardTop), { name: `${NAMES[1]}-well-plug`, kind: 'well-plug', count: 1, solid: onBed(plugTop, ON_CAP) }, ...kits],
  }
  s.free()
  return solids
}
const NAMES = ['bottom-half', 'top-half'] as const
