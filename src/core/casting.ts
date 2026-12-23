import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { CLIP, PEG, RAIL } from './defaults'
import type { MouldSettings } from './types'

/** How far cutting tools reach past a face they must cut through, so no two faces are coplanar. */
export const OVERCUT = 1

export type Vec3 = [number, number, number]

/** Tracks temporary wasm objects so they can all be freed at the end of a build. */
export function scope() {
  const held: { delete(): void }[] = []
  const keep = <T extends { delete(): void }>(x: T): T => (held.push(x), x)
  return { keep, free: () => held.forEach((x) => x.delete()) }
}

/** The plaster block of one pour, in cast space: the board's top is y = 0 and plaster is poured in from +y. */
export interface Footprint {
  /** Half the block's width; the walls meet at x = 0. */
  halfWidth: number
  zMin: number
  zMax: number
  /** Finished depth of plaster, without the sanding allowance. */
  depth: number
  /** Leave the edge between the board and the zMax end square: the piece runs out there, so a bevel would cut into it. */
  squareRimEdge: boolean
}

/**
 * The block's outline in (x, z), moved in by `inset` (out if negative) with its bevelled corners kept in step, so a
 * skin between two of these has the same thickness everywhere. With `squareHigh` the zMax side doesn't move.
 */
export function blockOutline(foot: Footprint, chamfer: number, inset: number, squareHigh = false): [number, number][] {
  const x = foot.halfWidth - inset
  const low = foot.zMin + inset
  const high = foot.zMax - (squareHigh ? 0 : inset)
  if (chamfer === 0) return [[-x, low], [x, low], [x, high], [-x, high]]
  // How far each bevel runs along its sides.
  const a = chamfer - inset * (2 - Math.SQRT2)
  const b = squareHigh ? chamfer + inset * (Math.SQRT2 - 1) : a
  return [[-x + a, low], [x - a, low], [x, low + a], [x, high - b], [x - b, high], [-x + b, high], [-x, high - b], [-x, low + a]]
}

/**
 * The parts every pour shares, whatever the mould: the space the plaster fills, the board, two U-walls and two clips.
 * Everything returned belongs to `keep`; copy what must outlive it.
 */
export function castingKit(api: ManifoldApi, m: MouldSettings, foot: Footprint, keep: ReturnType<typeof scope>['keep']) {
  const { Manifold, CrossSection } = api
  const { halfWidth, zMin, zMax, depth, squareRimEdge } = foot
  const w = m.boxWallThickness
  const k = m.clipClearance
  const tmp = (x: Manifold): Manifold => keep(x)
  const cs = (x: CrossSection): CrossSection => keep(x)

  /** Axis-aligned box from min to max corner. */
  const box = (min: Vec3, max: Vec3) => tmp(tmp(Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]])).translate(min))

  /** Height of the poured plaster: the finished depth, plus the sanding allowance. */
  const chamfer = m.edgeChamfer
  const full = depth + m.sandingAllowance
  const outlineAt = (inset: number, y: number, squareHigh = false) => blockOutline(foot, chamfer, inset, squareHigh).map(([x, z]): Vec3 => [x, y, z])
  /** Convex solid through outlines at given heights. */
  const loft = (...rings: Vec3[][]) => tmp(Manifold.hull(rings.flat()))
  /**
   * The bevelled block grown by `o` all round, from y0 up: straight, then leaning in by the chamfer, then straight up
   * to y1. `rise` lifts the lean, so an outer skin keeps its thickness across the slope.
   */
  const stack = (o: number, rise: number, y0: number, y1: number) =>
    tmp(
      loft(outlineAt(-o, y0), outlineAt(-o, depth - chamfer + rise), outlineAt(chamfer - o, depth + rise)).add(
        loft(outlineAt(chamfer - o, y0), outlineAt(chamfer - o, y1)),
      ),
    )
  /** Trims a stack to the bevel round the bottom edge, where the plaster meets the board. */
  const bottomBevel = (y0: number) => {
    const foot = outlineAt(chamfer, 0, squareRimEdge)
    const above = loft(foot, outlineAt(0, chamfer), outlineAt(0, full + 2))
    return y0 < 0 ? tmp(above.add(loft(foot, outlineAt(chamfer, y0, squareRimEdge)))) : above
  }
  /** The space poured plaster fills, piece included. */
  const pourSpace = tmp(stack(0, 0, 0, full).intersect(bottomBevel(0)))

  // --- Board -----------------------------------------------------------------------------------------------------
  const margin = w + 2
  // Distances out from the walls' outer faces, along the rails: `out(d)` is z on the high side, `outLow(d)` on the low side.
  const out = (d: number) => zMax + w + d
  const outLow = (d: number) => zMin - w - d
  /** A roof-shaped prism (45° sides) with its base on y = 0 and its ridge along z. */
  const roof = (base: number, z0: number, z1: number) =>
    tmp(tmp(Manifold.extrude(cs(new CrossSection([[[-base, 0], [base, 0], [0, base]]])), z1 - z0)).translate([0, 0, z0]))
  const pegSpans: [number, number][] = [
    [out(PEG.from), out(PEG.to)],
    [outLow(PEG.to), outLow(PEG.from)],
  ]

  /**
   * The board: a plate, tabs and pegs, plus whatever the poured plaster leaves empty below `coreTop` (the piece and
   * the key features). Relief cuts are blind slots from the underside, the length of the board, that stop
   * `reliefSkin` short of every face the plaster touches: the plate's top, or the piece's surface where `insetCore`
   * (the piece shrunk by the skin) carries them up inside it.
   */
  const makeBoard = (poured: Manifold, insetCore: Manifold, coreTop: number, floor: number, reliefCuts: number[]) => {
    const plate = box([-halfWidth - margin, -floor, zMin - margin], [halfWidth + margin, 0, zMax + margin])
    // Tabs carry the pegs out under the rails.
    const tabs = box([-PEG.tabHalfWidth, -floor, outLow(PEG.tabLength)], [PEG.tabHalfWidth, 0, out(PEG.tabLength)])
    // Each peg is split down the joint, so it doesn't bridge the axis relief cut and stiffen the fold.
    const pegs = pegSpans.map(([a, b]) => tmp(roof(PEG.halfWidth, a, b).subtract(box([-PEG.split / 2, 0, a - 1], [PEG.split / 2, PEG.halfWidth + 1, b + 1]))))
    // Kept inside the bevels, whose PLA belongs to the walls: the board stays flat there and free to flex.
    const core = loft(outlineAt(chamfer + 0.5, 0, squareRimEdge), outlineAt(chamfer + 0.5, coreTop, squareRimEdge))
    const [endLow, endHigh] = [outLow(PEG.tabLength) - 1, out(PEG.tabLength) + 1]
    const under = box([-halfWidth - margin - 1, -floor - OVERCUT, endLow], [halfWidth + margin + 1, -m.reliefSkin, endHigh])
    // Inside the piece the cut starts just inside the plate cut, so they join.
    const inside = tmp(insetCore.intersect(box([-halfWidth, -m.reliefSkin - 0.1, zMin], [halfWidth, coreTop, zMax])))
    const reach = tmp(under.add(inside))
    const c = m.reliefCutWidth / 2
    const cuts = reliefCuts.map((x) => tmp(reach.intersect(box([x - c, -floor - 2, endLow], [x + c, coreTop + 1, endHigh]))))
    const body = tmp(tmp(Manifold.union([plate, tabs, core, ...pegs])).subtract(poured))
    return tmp(Manifold.difference([body, ...cuts]))
  }

  // --- Walls -----------------------------------------------------------------------------------------------------
  // The left wall in cup space, standing on the board (y = 0) up to the pour level (y = full).
  const F = RAIL.flange
  const P = RAIL.beadProud
  const L = RAIL.length
  /** Where the bead's slope starts, out from the wall. */
  const beadFrom = L - RAIL.beadLand - P
  const skin = tmp(stack(w, w * (Math.SQRT2 - 1), 0, full + w).intersect(box([-halfWidth - w - 1, 0, zMin - w - 1], [0, full, zMax + w + 1])))
  /** One rail half for the left wall on the high-z side, in (x, d), reaching in to the collar so it backs the lean. */
  const inTo = -w - chamfer
  const railSection = cs(new CrossSection([[[0, inTo], [0, L], [-F - P, L], [-F - P, beadFrom + P], [-F, beadFrom], [-F, inTo]]]))
  const railHigh = tmp(tmp(Manifold.extrude(cs(railSection.mirror([0, 1])), full)).rotate([-90, 0, 0]).translate([0, 0, zMax + w]))
  const zc = (zMin + zMax) / 2
  const flip = (x: Manifold) => tmp(tmp(x.translate([0, 0, -zc])).mirror([0, 0, 1])).translate([0, 0, zc])
  const railLow = tmp(flip(railHigh))
  const pockets = pegSpans.map(([a, b]) => roof(PEG.halfWidth + PEG.fit, a - PEG.fit, b + PEG.fit))
  const pourCut = tmp(stack(0, 0, -1, full + 1).intersect(bottomBevel(-1)))
  const wallLeftA = tmp(Manifold.difference([tmp(Manifold.union([skin, railHigh, railLow])), pourCut, ...pockets]))
  // The right wall is its mirror image. (The two are the same piece when all the bottom edges are bevelled.)
  const wallRightA = tmp(wallLeftA.mirror([1, 0, 0]))

  // --- Clips -----------------------------------------------------------------------------------------------------
  // Clip space: x across the joint, y up the rail, z out from the wall.
  const outer = F + P + k + CLIP.side
  const sg = CLIP.spineGap
  /** The spine's inner face, and the tunnel it runs in. */
  const spineIn = L + k + CLIP.web + sg
  const spineOut = spineIn + CLIP.spineThickness
  const backOut = spineOut + sg + CLIP.skin
  const jawFoot = CLIP.footGap
  const jawTop = full + CLIP.cap
  const poly = (points: [number, number][]) => cs(new CrossSection([points]))
  /** Extrudes an (x, z) section up the rail from y0 to y1. */
  const along = (section: [number, number][], y0: number, y1: number) =>
    tmp(tmp(tmp(Manifold.extrude(poly(section), y1 - y0)).rotate([90, 0, 0])).translate([0, y1, 0]))
  const g = CLIP.wallGap
  const e = 1.5
  const jawBody = along(
    [[-outer + e, g], [outer - e, g], [outer, g + e], [outer, backOut - e], [outer - e, backOut], [-outer + e, backOut], [-outer, backOut - e], [-outer, g + e]],
    jawFoot,
    jawTop,
  )
  /** The space the rail slides in, opened out by `more`: the mouth and the dovetail, as two convex sections. */
  const slot = (more: number): [number, number][][] => {
    const c = F + k + more
    const slope = beadFrom - (k + more) * (Math.SQRT2 - 1)
    const back = L + k + more
    return [
      [[-c, g - 1], [c, g - 1], [c, back], [-c, back]],
      [[-c, slope], [c, slope], [c + P, slope + P], [c + P, back], [-c - P, back], [-c - P, slope + P]],
    ]
  }
  const channel = slot(0).map((q) => along(q, jawFoot - 1, full))
  // The foot flares so the clip finds the rail easily.
  const flared = slot(CLIP.leadExtra)
  const lead = slot(0).map((q, i) =>
    tmp(Manifold.hull([along(flared[i], jawFoot - 0.01, jawFoot), along(q, jawFoot + CLIP.leadLength, jawFoot + CLIP.leadLength + 0.01)])),
  )
  const sw = CLIP.spineWidth / 2
  const tunnel = box([-sw - sg, jawFoot - 1, spineIn - sg], [sw + sg, jawTop + 1, spineOut + sg])
  /** An (x, y) outline through the thickness z0 to z1. */
  const flat = (outline: CrossSection, z0: number, z1: number) => tmp(tmp(Manifold.extrude(outline, z1 - z0)).translate([0, 0, z0]))
  // Room at the tunnel's top for the gusset where the grip meets the spine.
  const gu = CLIP.gusset
  const mouth = flat(poly([[-sw - sg, jawTop - gu - sg], [sw + sg, jawTop - gu - sg], [sw + gu + sg + 1, jawTop + 1], [-sw - gu - sg - 1, jawTop + 1]]), spineIn - sg, spineOut + sg)
  // The recess the barbs spring into, open at the foot and the back so they can be squeezed to take the clip apart.
  const recessTop = jawFoot + CLIP.recess
  const reachOut = sw + CLIP.barb + 0.5
  const recess = box([-reachOut, jawFoot - 1, spineIn - sg], [reachOut, recessTop, backOut + 1])
  const jaw = tmp(Manifold.difference([jawBody, ...channel, ...lead, tunnel, mouth, recess]))

  // Handle: spine, prongs with barbs, and a grip that bears on the jaw's top when pushed down.
  const barbTop = recessTop - sg
  const tip = jawFoot + 1
  const outline: [number, number][] = [
    [-sw + 1, tip],
    [sw - 1, tip],
    [sw + CLIP.barb, barbTop - 1.5],
    [sw + CLIP.barb, barbTop],
    [sw, barbTop],
    [sw, jawTop - gu],
    [sw + gu, jawTop],
    [sw + gu, jawTop + 2],
    [-sw - gu, jawTop + 2],
    [-sw - gu, jawTop],
    [-sw, jawTop - gu],
    [-sw, barbTop],
    [-sw - CLIP.barb, barbTop],
    [-sw - CLIP.barb, barbTop - 1.5],
  ]
  const slotHalf = CLIP.prongSlot / 2
  const slotTop = Math.min(tip + CLIP.prongLength, jawTop - 4)
  // Round-ended, so the prongs don't start a crack where they meet.
  const slotEnd = flat(cs(cs(CrossSection.circle(slotHalf, 32)).translate([0, slotTop - slotHalf])), spineIn - 1, spineOut + 1)
  const prongSlot = box([-slotHalf, tip - 1, spineIn - 1], [slotHalf, slotTop - slotHalf, spineOut + 1])
  const gr = CLIP.gripRadius
  const gw = CLIP.gripWidth / 2
  const gripAt = (inset: number) =>
    cs(cs(cs(CrossSection.square([2 * (gw - gr), CLIP.gripHeight - 2 * gr])).translate([-gw + gr, jawTop + gr])).offset(gr - inset, 'Round', 2, 48))
  const gripOut = spineIn + CLIP.gripThickness
  const grip = tmp(
    Manifold.hull([flat(gripAt(CLIP.bevel), spineIn, gripOut), flat(gripAt(0), spineIn + CLIP.bevel, gripOut - CLIP.bevel)]),
  )
  const handle = tmp(Manifold.difference([tmp(flat(poly(outline), spineIn, spineOut).add(grip)), prongSlot, slotEnd]))

  /** Onto the rail on the high-z side, and the one on the low-z side. */
  const onRails = (x: Manifold) => [tmp(tmp(x.rotate([0, 180, 0])).translate([0, 0, zMin - w])), tmp(x.translate([0, 0, zMax + w]))] as const

  return { box, pourSpace, full, makeBoard, walls: [wallLeftA, wallRightA] as const, jaw, handle, jaws: onRails(jaw), handles: onRails(handle) }
}
