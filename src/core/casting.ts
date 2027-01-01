import type { CrossSection, Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { AIR, CLIP, LABEL, LETTERS, PRY, RAIL, SEAL, SEAM, SEAT, SNAP } from './defaults'
import { revolve, REVOLVE_SEGMENTS, type Profile } from './shape'
import { fitLetters, letterSolids, type Face } from './lettering'
import type { boxWords } from './plaster'
import type { BlockShape, MouldSettings } from './types'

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
  /** Where the pot's axis is, in x: 0, but for a cup with a handle, whose block reaches out further on that side. */
  axis?: number
  /** Where the pot's axis is, in y: 0, or below the board's top if what the plaster never touches has been trimmed off the board. */
  axisHeight?: number
  zMin: number
  zMax: number
  /** Finished depth of plaster, without the sanding allowance. */
  depth: number
  /** Leave the board's edge square at both z ends: the piece runs out there, so a bevel would cut into its cavity. */
  squareEnds: boolean
  /**
   * A round block, `halfWidth` in radius, with its edge square at the board (the pot's foot meets it there) and a V
   * groove this deep round its middle, formed by a ridge inside the walls.
   */
  round?: { groove: number }
  /**
   * An octagon or rounded outline in place of the box: the directions its flats face, in radians round from +x, each
   * flat `halfWidth` from the middle.
   */
  outline?: number[]
  /**
   * For a mould side, whose outside is seen end on in (x, y): the directions of the flats between its flank (0) and
   * its back, up to 45°, the most the walls can lean in and still print. Each is `halfWidth` from the pot's axis.
   */
  back?: number[]
  /**
   * How far from the pot's axis the beads round a hollow board's ends are, in the middle: one for each end. Both are on
   * both ends of the walls, or the two walls couldn't be the same piece.
   */
  seals?: number[]
  /** Its walls are used for other designs too, so what is written on them goes on a label of its own. */
  shared?: boolean
}

/** Every flat of an outline that turns through a full circle, `step` apart. */
const turns = (count: number) => Array.from({ length: count }, (_, i) => (2 * Math.PI * i) / count)
const ROUND = turns(REVOLVE_SEGMENTS)
const LEAN = Math.PI / 4 + 1e-6

/** Outline and back for each block shape. `sides` is a mould side's outline with both halves together, seen down the pot's axis. */
export const FACETS: Record<BlockShape, { whole?: number[]; sides?: number[]; back?: number[] }> = {
  box: {},
  octagon: { whole: turns(8), sides: turns(8), back: [Math.PI / 4] },
  round: {
    whole: ROUND,
    // Round up to 45°, then flat across the back (±z here), where the sides are poured.
    sides: ROUND.filter((q) => Math.abs(Math.sin(q)) <= Math.sin(LEAN) || Math.abs(Math.cos(q)) < 1e-6),
    back: ROUND.filter((q) => q > 0 && q <= LEAN),
  },
}

/** Outline of an outside foot, to match the sides above it. It needs a flat at ±z, for the clips, so under three sides it is 12-sided. */
export function footOutline(shape: BlockShape, sides: number): number[] | undefined {
  if (sides === 3) return shape === 'round' ? ROUND : turns(12)
  // Four sides each have only their flat back and one bevel left of a round outline.
  return sides === 4 && shape === 'round' ? turns(8) : FACETS[shape].sides
}

/** How far a side's parting face runs from the pot's axis to the outside of the plaster, at `angle` up from its flank. */
export function seamLength(shape: BlockShape, half: number, chamfer: number, angle: number): number {
  const flats = [0, ...(FACETS[shape].back ?? []), Math.PI / 2].map((q) => half / Math.max(Math.cos(q - angle), 1e-6))
  return Math.min(...flats, (2 * half - chamfer) / (Math.cos(angle) + Math.sin(angle)))
}

/** Where two flats meet, each given by its direction and its distance from the middle. */
const meet = (a: number, ra: number, b: number, rb: number): [number, number] => {
  const d = Math.sin(b - a)
  return [(ra * Math.sin(b) - rb * Math.sin(a)) / d, (rb * Math.cos(a) - ra * Math.cos(b)) / d]
}

/**
 * The block's outline in (x, z), moved in by `inset` (out if negative) with its bevelled corners kept in step, so a
 * skin between two of these has the same thickness everywhere. With `squareEnds` the z ends don't move.
 */
export function blockOutline(foot: Footprint, chamfer: number, inset: number, squareEnds = false): [number, number][] {
  if (foot.round) {
    const [r, zc] = [foot.halfWidth - inset, (foot.zMin + foot.zMax) / 2]
    return Array.from({ length: REVOLVE_SEGMENTS }, (_, i): [number, number] => {
      const q = (2 * Math.PI * i) / REVOLVE_SEGMENTS
      return [r * Math.cos(q), zc + r * Math.sin(q)]
    })
  }
  if (foot.outline) {
    const r = foot.halfWidth - inset
    return foot.outline.map((q, i, all) => meet(q, r, all[(i + 1) % all.length], r)).map(([x, z]) => [x, z + (foot.zMin + foot.zMax) / 2])
  }
  const x = foot.halfWidth - inset
  const low = foot.zMin + (squareEnds ? 0 : inset)
  const high = foot.zMax - (squareEnds ? 0 : inset)
  if (chamfer === 0) return [[-x, low], [x, low], [x, high], [-x, high]]
  // How far each bevel runs along its sides.
  const a = squareEnds ? chamfer + inset * (Math.SQRT2 - 1) : chamfer - inset * (2 - Math.SQRT2)
  return [[-x + a, low], [x - a, low], [x, low + a], [x, high - a], [x - a, high], [-x + a, high], [-x, high - a], [-x, low + a]]
}

/** The edge chamfer, held to what a small block has room for. */
export const chamferFor = (m: MouldSettings, foot: Footprint) => Math.max(0, Math.min(m.edgeChamfer, (foot.zMax - foot.zMin) / 3 - 1, foot.depth / 2.5 - 1))

/**
 * The parts every pour shares, whatever the mould: the space the plaster fills, the board, two U-walls and two clips.
 * The board is `floor` thick and sits inside the walls. Everything returned belongs to `keep`; copy what must outlive it.
 */
export function castingKit(api: ManifoldApi, m: MouldSettings, foot: Footprint, floor: number, keep: ReturnType<typeof scope>['keep']) {
  const { Manifold, CrossSection } = api
  const { halfWidth, zMin, zMax, depth, squareEnds, axisHeight = 0 } = foot
  const w = m.boxWallThickness
  const k = m.clipClearance
  /** The gap round the board, taken off the board: walls must not depend on it, so they fit a board of any clearance. */
  const fit = m.boardClearance
  const tmp = (x: Manifold): Manifold => keep(x)
  const cs = (x: CrossSection): CrossSection => keep(x)

  /** Axis-aligned box from min to max corner. */
  const box = (min: Vec3, max: Vec3) => tmp(tmp(Manifold.cube([max[0] - min[0], max[1] - min[1], max[2] - min[2]])).translate(min))

  /** Height of the poured plaster: the finished depth, plus the sanding allowance. */
  const chamfer = chamferFor(m, foot)
  /** The bevel round the bottom edge. */
  const bottom = foot.round ? 0 : chamfer
  const full = depth + m.sandingAllowance
  const outlineAt = (inset: number, y: number, square = false) => blockOutline(foot, chamfer, inset, square).map(([x, z]): Vec3 => [x, y, z])
  /** Convex solid through outlines at given heights. */
  const loft = (...rings: Vec3[][]) => tmp(Manifold.hull(rings.flat()))
  /**
   * The space inside a side's leaning flats, grown by `o`, with the same bevel where they meet the two ends. It is
   * open wherever the box already ends the block: 1 mm clear of the flanks and the ends, and past the back.
   */
  const withinBack = (back: number[], o: number) => {
    const section = (grow: number, z: number): Vec3[] => {
      const r = halfWidth + grow
      const flats: [number, number][] = [[0, r + 1], ...back.map((q): [number, number] => [q, r])]
      const right: [number, number][] = [[r + 1, -60], ...flats.slice(1).map(([q, d], i) => meet(flats[i][0], flats[i][1], q, d)), [2, Math.SQRT2 * r - 2]]
      return right.flatMap(([x, y]): Vec3[] => [[x, y + axisHeight, z], [-x, y + axisHeight, z]])
    }
    if (chamfer === 0) return loft(section(o, zMin - o - 1), section(o, zMax + o + 1))
    const lean = o * (Math.SQRT2 - 1)
    return loft(section(lean - chamfer - 1, zMin - o - 1), section(o, zMin + chamfer - lean), section(o, zMax - chamfer + lean), section(lean - chamfer - 1, zMax + o + 1))
  }
  /**
   * The bevelled block grown by `o` all round, from y0 up: straight, then leaning in by the chamfer, then straight up
   * to y1. `rise` lifts the lean, so an outer skin keeps its thickness across the slope.
   */
  const stack = (o: number, rise: number, y0: number, y1: number) => {
    let body = loft(outlineAt(-o, y0), outlineAt(-o, depth - chamfer + rise), outlineAt(chamfer - o, depth + rise))
    let collar = loft(outlineAt(chamfer - o, y0), outlineAt(chamfer - o, y1))
    if (foot.back) {
      body = tmp(body.intersect(withinBack(foot.back, o)))
      // The collar rises from the flat across the back.
      const across = Math.SQRT2 * halfWidth - (depth - axisHeight) + o
      collar = tmp(collar.intersect(box([-across, y0 - 1, zMin - o - 1], [across, y1 + 1, zMax + o + 1])))
    }
    return tmp(body.add(collar))
  }
  /** Trims a stack to the bevel round the bottom edge, where the plaster meets the board. */
  const bottomBevel = (y0: number) => {
    const edge = outlineAt(bottom, 0, squareEnds)
    const above = loft(edge, outlineAt(0, bottom), outlineAt(0, full + 2))
    return y0 < 0 ? tmp(above.add(loft(edge, outlineAt(bottom, y0, squareEnds)))) : above
  }
  /** Everything inside the walls from y0 to y1: the bevelled block, less the ridge round a round one. */
  const inside = (y0: number, y1: number) => {
    const space = tmp(stack(0, 0, y0, y1).intersect(bottomBevel(y0)))
    if (!foot.round) return space
    const [g, mid] = [foot.round.groove, depth / 2]
    const band = loft(outlineAt(-1, mid - g), outlineAt(-1, mid + g))
    const waist = tmp(loft(outlineAt(0, mid - g), outlineAt(g, mid)).add(loft(outlineAt(g, mid), outlineAt(0, mid + g))))
    return tmp(space.subtract(tmp(band.subtract(waist))))
  }

  // --- Board -----------------------------------------------------------------------------------------------------
  /** How far the bead stands out: the same on every board, unless the board is too thin for it. */
  const bead = Math.max(0.3, Math.min(SEAT.bead, floor / 2 - SEAT.land))
  /**
   * How much thicker the walls are where they go round the board, to leave `SEAT.behind` of PLA behind the bead's
   * groove. The wedge of a bottom bevel gives room enough, so only walls without one need it: round an inset foot.
   */
  const stout = Math.max(0, bead + SEAT.behind - bottom - w)
  /** From the plaster to the walls' outside at the board, which the rails and clips stand clear of. */
  const base = w + stout
  /** Where the thicker part ends, once it has leaned back in at 45°. */
  const stoutTop = -floor / 2 + bead + stout
  /** How far the ridge on the walls goes into a board with square ends. */
  const ridge = squareEnds ? Math.max(0.3, Math.min(bead, floor / 2 - SEAT.endLand)) : 0
  /**
   * The V at each square end, from side to side so that the walls still slide off sideways: the ridge on the walls, or
   * with `gap` the groove in the board, which starts that much further in and cuts out past its end.
   */
  const endV = (gap: number) => {
    const over = gap > 0 ? gap + OVERCUT : 0.5
    const deep = (half: number, z: number): Vec3[] => [-1, 1].flatMap((a): Vec3[] => [[a * (halfWidth + 5), -floor / 2 - half, z], [a * (halfWidth + 5), -floor / 2 + half, z]])
    return [1, -1].map((way) => {
      const [end, inward] = way > 0 ? [zMin + gap, 1] : [zMax - gap, -1]
      return tmp(loft(deep(ridge, end), deep(0, end + inward * ridge)).add(loft(deep(ridge, end - inward * over), deep(ridge, end))))
    })
  }
  /** The beads on the walls' ends round the pot, or with `gap` their grooves. They run down into the ridge or groove along the board (`endV`). */
  const sealV = (gap: number, axis = foot.axis ?? 0) => {
    // Walls that other designs use can't have beads that follow this one, and then the board has no grooves for them.
    const seals = (!foot.shared && foot.seals) || []
    const h = SEAL.height
    const over = gap > 0 ? gap + OVERCUT : 0.5
    return seals.flatMap((r) =>
      [1, -1].map((way) => {
        const end = way > 0 ? zMin + gap : zMax - gap
        const ring: [number, number][] = [[r - h, end - way * over], [r + h, end - way * over], [r + h, end], [r, end + way * h], [r - h, end]]
        const round = tmp(Manifold.revolve(cs(new CrossSection([way > 0 ? ring : ring.reverse()])), REVOLVE_SEGMENTS))
        const turned = axisHeight === 0 ? round : tmp(round.translate([0, axisHeight, 0]))
        const cut = tmp(turned.trimByPlane([0, 1, 0], -floor / 2))
        return axis === 0 ? cut : tmp(cut.translate([axis, 0, 0]))
      }),
    )
  }
  const beads = sealV(0)
  /** The space poured plaster fills, piece included. */
  const pourSpace = beads.length > 0 ? tmp(Manifold.difference([inside(0, full), ...beads])) : inside(0, full)
  /** The board's edge, moved in by `gap`: straight, with the bead at mid thickness. Square ends have no bead: see `endV`. */
  const boardEdge = (gap: number, y0: number, y1: number) => {
    const at = (inset: number, y: number) => outlineAt(bottom + gap + inset, y, squareEnds)
    const edge = tmp(loft(at(0, y0), at(0, y1)).add(loft(at(0, -floor / 2 - bead), at(-bead, -floor / 2), at(0, -floor / 2 + bead))))
    return squareEnds && gap > 0 ? tmp(edge.intersect(box([-halfWidth, y0 - 1, zMin + gap], [halfWidth, y1 + 1, zMax - gap]))) : edge
  }

  /** How far from the seam the snaps are. */
  let snapAt = 0
  /**
   * The ribs that click the walls onto the board, or with `gap` the notches they go into: one near each end of each
   * wall. They follow the edge, bead and all, and end just under the board's top so no plaster gets in.
   */
  const snaps = (gap: number, sides: number[]) => {
    const [top, mid] = [-SNAP.below, (zMin + zMax) / 2]
    const over = 0.3
    // Clear of the corners where the flat end stops, or the notch would leave slivers there. A round block has no flat.
    const edge = blockOutline(foot, chamfer, bottom, squareEnds)
    const end = Math.max(...edge.map(([, z]) => z))
    const wanted = Math.min(m.snapHeight, floor - SNAP.below - 1)
    const flat = Math.max(...edge.filter(([, z]) => z > end - 1e-6).map(([x]) => x)) - wanted - over - 0.5
    const d = Math.min(SNAP.at, halfWidth * SNAP.share, flat > 3 ? flat : Infinity)
    // On a small block, short of the other wall's.
    const height = Math.min(wanted, d - over - 0.5)
    snapAt = d
    /** Where the wall's inside is at the high-z end, at x and y. */
    const face = (x: number, y: number) => {
      const ring = blockOutline(foot, chamfer, bottom - Math.max(0, bead - Math.abs(y + floor / 2)), squareEnds)
      let z = -Infinity
      ring.forEach(([x0, z0], i) => {
        const [x1, z1] = ring[(i + 1) % ring.length]
        if (x0 !== x1 && Math.min(x0, x1) <= x && x <= Math.max(x0, x1)) z = Math.max(z, z0 + ((z1 - z0) * (x - x0)) / (x1 - x0))
      })
      return z - Math.max(0, ridge - Math.abs(y + floor / 2))
    }
    const low = -floor - (gap > 0 ? OVERCUT : 0)
    const heights = [low, ...[-bead, -ridge, 0, ridge, bead].map((d) => d - floor / 2), top - height, top + over].filter((y) => y <= top + over).sort((a, b) => a - b)
    const ring = (x: number, y: number): Vec3[] => {
      const h = Math.min(height, top - y)
      const t = h + over
      // A notch runs on out past the edge, or on a small round board it would leave slivers where the edge bulges.
      const out = gap > 0 ? [-t, t].map((dx): Vec3 => [x + dx, y, face(x, y) + 2]) : []
      return [[x - t, y, face(x - t, y) + over - gap], [x + t, y, face(x + t, y) + over - gap], [x, y, face(x, y) - h - gap], ...out]
    }
    return sides.flatMap((side) => {
      const x = side * d
      const high = tmp(Manifold.union(heights.slice(1).flatMap((y, i) => (y - heights[i] > 1e-6 ? [loft(ring(x, heights[i]), ring(x, y))] : []))))
      return [high, tmp(tmp(tmp(high.translate([0, 0, -mid])).mirror([0, 0, 1])).translate([0, 0, mid]))]
    })
  }

  /**
   * The board: a plate that fits inside the walls, with the piece and key features on top (whatever `poured` leaves
   * empty, up to `piece.top`). Relief cuts are blind slots from the underside, the length of the board, that stop
   * `reliefSkin` short of every face the plaster touches: the plate's top, or the piece's surface where `piece.inset`
   * (the piece shrunk by the skin) carries them up inside it. They also keep out of `dips`: the hollows for keys, grown by the skin.
   */
  const makeBoard = (poured: Manifold, piece?: { inset: Manifold; top: number }, reliefCuts: number[] = [], air?: { bore: Manifold; column: Manifold }, slopes?: ReturnType<typeof valley>, dips: Manifold[] = [], hollow?: Manifold) => {
    const body = [boardEdge(fit, -floor, 0), ...(slopes ? [slopes.board] : [])]
    // Kept inside the bevels, whose PLA belongs to the walls: the board stays flat there and free to flex.
    if (piece) {
      let over = loft(outlineAt(chamfer + 0.5, 0, squareEnds), outlineAt(chamfer + 0.5, piece.top, squareEnds))
      if (foot.back) over = tmp(over.intersect(withinBack(foot.back, -0.5)))
      body.push(tmp(over.intersect(box([-halfWidth, -1, zMin + fit], [halfWidth, piece.top + 1, zMax - fit]))))
    }
    let reach = box([-halfWidth, -floor - OVERCUT, zMin - 1], [halfWidth, -m.reliefSkin, zMax + 1])
    // Inside the piece the cut starts just inside the plate cut, so they join.
    if (piece) reach = tmp(reach.add(tmp(piece.inset.intersect(box([-halfWidth, -m.reliefSkin - 0.1, zMin], [halfWidth, piece.top, zMax])))))
    // Up through the wedges of a valley, or they would stop the board folding.
    if (slopes) reach = tmp(reach.add(tmp(slopes.board.translate([0, -m.reliefSkin / Math.cos(slopes.angle), 0]))))
    if (air || dips.length > 0) reach = tmp(Manifold.difference([reach, ...(air ? [air.column] : []), ...dips]))
    const c = m.reliefCutWidth / 2
    const cuts = reliefCuts.map((at) => tmp(reach.intersect(box([at - c, -floor - 2, zMin - 1], [at + c, (piece?.top ?? 0) + 1, zMax + 1]))))
    return tmp(Manifold.difference([tmp(Manifold.union(body)), poured, ...cuts, ...(ridge > 0 ? endV(fit) : []), ...sealV(fit), ...(hollow ? [hollow] : []), ...snaps(Math.max(SNAP.gap, fit + SNAP.spare) + (ridge > 0 ? SNAP.slope : 0), [-1, 1]), ...(air ? [air.bore] : [])]))
  }

  /**
   * For a side that is less than half the mould: the two slopes its parting faces are poured on, rising at `angle` from
   * a valley along the pot's axis. `space` is everything under them, and `board` the part that fits inside the walls.
   */
  const valley = (angle: number) => {
    const reach = halfWidth + 5
    const half = [[0, -1], [reach, -1], [reach, reach * Math.tan(angle)], [0, 0]] as [number, number][]
    const under = [half, half.map(([x, y]): [number, number] => [-x, y]).reverse()].map((q) => tmp(tmp(Manifold.extrude(cs(new CrossSection([q])), zMax - zMin + 2)).translate([0, axisHeight, zMin - 1])))
    const f = fit
    const within = tmp(stack(-f, -f * (Math.SQRT2 - 1), 0, depth).intersect(loft(outlineAt(bottom + f, 0, true), outlineAt(f, bottom + f, true), outlineAt(f, full, true))))
    return { angle, space: tmp(Manifold.union(under)), board: tmp(within.intersect(tmp(Manifold.union(under)))) }
  }

  /**
   * The air valve on the axis, under a face of the board at `face`: what to bore out, the plug that fills it, and the
   * column the relief cuts must keep out of so the air can't escape into them. All of it is `across` from the middle.
   */
  const airValve = (face: number, radius: number, across = 0) => {
    /** Revolves an (r, y) profile about the vertical axis. */
    const turned = (profile: Profile) => tmp(tmp(revolve(api, profile)).rotate([-90, 0, 0]))
    const placed = (x: Manifold) => (across === 0 ? x : tmp(x.translate([across, 0, 0])))
    const mouth = m.airSocketDiameter / 2
    const c = AIR.channelRadius
    const seatTop = face - AIR.land
    const seatLow = seatTop - AIR.seat
    const channelTop = seatLow - AIR.chamber
    const channelLow = mouth - c - floor
    const inner = radius - AIR.seat
    const bore = turned([[mouth, -floor - OVERCUT], [mouth, -floor], [c, channelLow], [c, channelTop], [inner, channelTop], [inner, seatLow], [radius, seatTop], [radius, face + OVERCUT]])
    const head = turned([[inner - AIR.seatGap, seatLow], [radius - AIR.landGap, seatTop - AIR.landGap + AIR.seatGap], [radius - AIR.landGap, face]])
    // Crossed fins keep the plug square to its seat and let the air past.
    const reachIn = c - AIR.stemGap
    const stemLow = Math.max(channelLow, channelTop - AIR.stem)
    const half = AIR.finThickness / 2
    const fins = [box([-reachIn, stemLow, -half], [reachIn, seatLow + 0.5, half]), box([-half, stemLow, -reachIn], [half, seatLow + 0.5, reachIn])]
    const wide = Math.max(radius, mouth) + AIR.surround
    // Four small pips on the fins press on the channel, so the plug stays put until the air pushes it out.
    const pipAt = (stemLow + channelTop) / 2
    const [grip, run] = [c + AIR.grip, Math.min(1.5, (channelTop - stemLow) / 2 - 0.2)]
    const pips = [box([-grip, pipAt - 0.4, -half], [grip, pipAt + 0.4, half]), box([-half, pipAt - 0.4, -grip], [half, pipAt + 0.4, grip])].map((pip, i) => {
      const tip = (y: number): Vec3[] => [-1, 1].flatMap((a) => [-half, half].map((b): Vec3 => (i === 0 ? [a * (reachIn - 0.01), y, b] : [b, y, a * (reachIn - 0.01)])))
      return tmp(Manifold.hull([pip, loft(tip(pipAt - run), tip(pipAt + run))]))
    })
    return { bore: placed(bore), plug: placed(tmp(Manifold.union([head, ...fins, ...pips]))), column: placed(turned([[wide, -floor - 2], [wide, face + 2]])) }
  }

  // --- Walls -----------------------------------------------------------------------------------------------------
  // The left wall, standing round the board on the bench (y = -floor), up to the pour level (y = full).
  const F = RAIL.flange
  const P = RAIL.beadProud
  const L = RAIL.length
  /** Where the bead's slope starts, out from the wall. */
  const beadFrom = L - RAIL.beadLand - P
  const wrap = stack(w, w * (Math.SQRT2 - 1), -floor, full + w)
  const thick = stout > 0 ? tmp(wrap.add(loft(outlineAt(-base, -floor), outlineAt(-base, stoutTop - stout), outlineAt(-w, stoutTop)))) : wrap
  const skin = tmp(thick.intersect(box([-halfWidth - base - 1, -floor, zMin - base - 1], [0, full, zMax + base + 1])))
  /** One rail half for the left wall on the high-z side, in (x, d), reaching in to the collar so it backs the lean. */
  const inTo = -base - chamfer
  const railSection = cs(new CrossSection([[[0, inTo], [0, L], [-F - P, L], [-F - P, beadFrom + P], [-F, beadFrom], [-F, inTo]]]))
  const wholeRail = tmp(tmp(Manifold.extrude(cs(railSection.mirror([0, 1])), full + floor)).rotate([-90, 0, 0]).translate([0, -floor, zMax + base]))
  /** A pry slot's share of this rail, from y0 to y1, under a 45° roof so it prints without supports. */
  const prySlot = (y0: number, y1: number) => {
    const slope = (PRY.mouth - PRY.inner) / (L - PRY.from)
    const ring = (share: number, y: number) =>
      ([[1, PRY.from], [-PRY.inner * share, PRY.from], [-(PRY.mouth + slope) * share, L + 1], [1, L + 1]] as const).map(([x, d]): Vec3 => [x, y, zMax + base + d])
    return loft(ring(1, y0), ring(1, y1), ring(0, y1 + PRY.mouth + slope + 0.05))
  }
  const slots = [prySlot(full - PRY.height, full + 1)]
  // A second near the bench, if the walls are tall enough for both.
  const lowTop = -floor + PRY.lowFrom + PRY.height
  if (full - PRY.height - lowTop >= PRY.between + PRY.mouth) slots.push(prySlot(lowTop - PRY.height, lowTop))
  const railHigh = tmp(Manifold.difference([wholeRail, ...slots]))
  const zc = (zMin + zMax) / 2
  const flip = (x: Manifold) => tmp(tmp(x.translate([0, 0, -zc])).mirror([0, 0, 1])).translate([0, 0, zc])
  const railLow = tmp(flip(railHigh))
  const pourCut = inside(-floor - 1, full + 1)
  /** The V at the seam, reaching `h` past it from the left wall, up the whole wall and `past` its ends. */
  const seamV = (h: number, past: number) => {
    const [y0, y1, at] = [-floor - past, full + past, zMax + base + SEAM.at]
    // It starts inside the flange, so the two are one piece.
    const ring = (y: number): Vec3[] => [[-0.5, y, at - h], [-0.5, y, at + h], [0, y, at - h], [0, y, at + h], [h, y, at]]
    return loft(ring(y0), ring(y1))
  }
  /** Heights of the teeth across the seam: in the middle of what the pry slots leave whole, or one under them if that is too short. */
  const teeth = (() => {
    const clear = SEAM.height + SEAM.gap + SEAM.clear
    const from = (slots.length > 1 ? lowTop + PRY.mouth * 2 : -floor) + clear
    const to = full - PRY.height - clear
    if (to < from) {
      const under = slots.length > 1 ? PRY.lowFrom : full - PRY.height + floor
      return under >= 2 * (SEAM.height + SEAM.gap) + 1 ? [under / 2 - floor] : []
    }
    const count = Math.min(SEAM.teeth, 1 + Math.floor((to - from) / SEAM.pitch))
    return Array.from({ length: count }, (_, i) => (from + to) / 2 + (i - (count - 1) / 2) * SEAM.pitch)
  })()
  /** The tongue at the seam with its teeth, or with `past` what to cut for them. Every flank is at 45°, so they print standing. */
  const seamKey = (h: number, past: number) => {
    const [z0, z1] = [zMax + base + SEAM.at, zMax + base + L + past]
    const tooth = (y: number) => loft([z0, z1].flatMap((z): Vec3[] => [[-0.5, y - h, z], [-0.5, y + h, z], [0, y - h, z], [0, y + h, z], [h, y, z]]))
    return tmp(Manifold.union([seamV(h, past), ...teeth.map(tooth)]))
  }
  const tongue = seamKey(SEAM.height, 0)
  // The other wall's tongue, turned round: it comes in from the right at the low-z end.
  const grooveCut = tmp(flip(tmp(seamKey(SEAM.height + SEAM.gap, OVERCUT).mirror([1, 0, 0]))))
  /** The left wall's outside, where it is flat or gently curved: u runs along z. */
  const face = ((): Face => {
    const R = halfWidth + w
    // The thicker part round the board is clear space already, so letters may start 1 mm above it.
    const [low, high] = [stout > 0 ? stoutTop - LETTERS.margin + 1 : -floor, depth - chamfer]
    if (foot.round) return { width: 1.9 * R, low, high, bent: true, at: (u, v, n) => [-(R + n) * Math.cos(u / R), v, zc + (R + n) * Math.sin(u / R)] }
    if (foot.outline && foot.outline.length > 8) {
      // Round the flats on either side of the middle one, as far as 45°.
      const step = (2 * Math.PI) / foot.outline.length
      const one = 2 * R * Math.tan(step / 2)
      const at: Face['at'] = (u, v, n) => {
        const k = Math.round(u / one)
        const [c, d, s] = [Math.cos(k * step), Math.sin(k * step), u - k * one]
        return [-(R + n) * c + s * d, v, zc + (R + n) * d + s * c]
      }
      return { width: one * (2 * Math.floor(Math.PI / 4 / step) + 1), low, high, bent: true, at }
    }
    const flat: Face['at'] = (u, v, n) => [-R - n, v, zc + u]
    if (foot.outline) return { width: 2 * R * Math.tan(Math.PI / foot.outline.length), low, high, bent: false, at: flat }
    const width = zMax - zMin - 2 * chamfer
    if (!foot.back) return { width, low, high, bent: false, at: flat }
    // A side's flank leans in above its first flat: write below that, or follow the curve part of the way round.
    if (foot.back.length === 1) {
      const flank: Face = { width, low, high: Math.min(high, axisHeight + R * Math.tan(foot.back[0] / 2)), bent: false, at: flat }
      // A trimmed board leaves little of the flank, and then there is more room on the flat that leans in above it.
      const [c, d, half] = [Math.cos(foot.back[0]), Math.sin(foot.back[0]), R * Math.tan(foot.back[0] / 2)]
      const leaning: Face = { width, low: -half, high: Math.min(half, (high - axisHeight - R * d) / c), bent: false, at: (u, v, n) => [-(R + n) * c + v * d, axisHeight + (R + n) * d + v * c, zc + u] }
      return axisHeight < 0 && leaning.high - leaning.low > flank.high - flank.low ? leaning : flank
    }
    return { width, low, high: Math.min(high, axisHeight + R * 0.5), bent: true, at: (u, y, n) => {
      const v = y - axisHeight
      return v <= 0 ? flat(u, y, n) : [-(R + n) * Math.cos(v / R), axisHeight + (R + n) * Math.sin(v / R), zc + u]
    } }
  })()
  /** What holds a label on the outside of a wall that is used for other designs too. */
  const holder = (() => {
    const railTop = -floor + LABEL.sill + LABEL.height - LABEL.above
    if (!foot.shared || !m.amountsOnWalls || railTop > full) return null
    const [half, x, out] = [LABEL.width / 2, -halfWidth - base, LABEL.proud]
    const [edge, outside] = [half + LABEL.gap, half + LABEL.gap + LABEL.rail]
    const lip = LABEL.land + LABEL.gap
    /** A section in (u, n) stood up from the bench, on the +u side or the other. */
    const stand = (section: [number, number][], side: 1 | -1) => loft(...[-floor, railTop].map((y) => section.map(([u, n]): Vec3 => [x - n, y, zc + side * u])))
    const rails = ([1, -1] as const).flatMap((side) => [
      stand([[edge, -0.5], [outside, -0.5], [outside, out], [edge, out]], side),
      stand([[edge, lip], [edge + 1, lip], [edge + 1, out], [edge + lip - out, out]], side),
    ])
    const sill = box([x - out, -floor, zc - outside], [x + 0.5, -floor + LABEL.sill, zc + outside])
    // A wall that isn't flat gets a flat place for it, down to the bench so that nothing overhangs.
    const pad = foot.outline || foot.back || stout > 0 ? [box([x, -floor, zc - outside], [x + 12, railTop, zc + outside])] : []
    return [...rails, sill, ...pad]
  })()
  const shell = tmp(Manifold.difference([tmp(Manifold.union([skin, railHigh, railLow, ...(holder ?? [])])), pourCut, boardEdge(0, -floor - 1, 0), grooveCut]))
  /** The left wall's share of the ridges, kept inside its skin where that cuts the corners. */
  const leftHalf = tmp(loft(outlineAt(-w / 2, -floor), outlineAt(-w / 2, 0)).intersect(box([-halfWidth - w, -floor, zMin - w], [0, 0, zMax + w])))
  const ridges = ridge > 0 ? endV(0).map((v) => tmp(v.intersect(leftHalf))) : []
  const inHalf = box([-halfWidth, -floor, zMin - w / 2], [0, full, zMax + w / 2])
  const wallFor = (ring: Manifold[]) => tmp(Manifold.union([shell, tongue, ...ridges, ...ring.map((v) => tmp(v.intersect(inHalf))), ...snaps(0, [-1])]))
  const wallLeftA = wallFor(beads)
  // The right wall is the same piece turned round: the block is symmetrical end to end. Only the beads round a pot that
  // isn't in the middle differ, and there are then two kinds of wall.
  const twoKinds = beads.length > 0 && !!foot.axis
  const wallOther = twoKinds ? wallFor(sealV(0, -foot.axis!)) : wallLeftA
  const turnedRound = (x: Manifold) => tmp(tmp(tmp(x.translate([0, 0, -zc])).rotate([0, 180, 0])).translate([0, 0, zc]))
  const wallRightA = turnedRound(wallOther)

  /**
   * The walls with the plaster and water written on them, or a label to slot onto one: `print` lies on its back, and
   * `label` is where it goes. `fits` is false if there is no room for the words. `other` goes on the right wall, if there are two kinds.
   */
  const written = (words: ReturnType<typeof boxWords>, other = words) => {
    const plain = { walls: [wallLeftA, wallRightA] as const, label: null, print: null }
    if (holder) {
      const [half, thick, bevel] = [LABEL.width / 2, LABEL.thickness, LABEL.thickness - LABEL.land]
      const lettering = fitLetters(words, LABEL.width - 2 * bevel - 2, LABEL.height - 3, LABEL.least)
      if (!lettering) return { ...plain, fits: false }
      const section = (y: number) => ([[half, 0], [half, LABEL.land], [half - bevel, thick]] as const).flatMap(([u, n]): Vec3[] => [[u, y, n], [-u, y, n]])
      const flat: Face = { width: LABEL.width, low: 0, high: LABEL.height, bent: false, at: (u, v, n) => [u, v, thick + n] }
      const print = tmp(Manifold.union([loft(section(0), section(LABEL.height)), ...letterSolids(api, lettering, flat, keep)]))
      return { ...plain, print, label: tmp(tmp(print.rotate([0, -90, 0])).translate([-halfWidth - base - LABEL.gap / 2, -floor + LABEL.sill, zc])), fits: true }
    }
    const lettered = (wall: Manifold, says: typeof words) => {
      const lettering = fitLetters(says, face.width - 2 * LETTERS.margin, face.high - face.low - 2 * LETTERS.margin)
      return lettering && tmp(Manifold.union([wall, ...letterSolids(api, lettering, face, keep)]))
    }
    const left = lettered(wallLeftA, words)
    const right = twoKinds ? lettered(wallOther, other) : left
    if (!left || !right) return { ...plain, fits: false }
    return { ...plain, walls: [left, turnedRound(right)] as const, fits: true }
  }

  // --- Clips -----------------------------------------------------------------------------------------------------
  // Clip space: x across the joint, y up the rail, z out from the wall.
  const outer = F + P + k + CLIP.side
  const sg = CLIP.spineGap
  /** The spine's inner face, and the tunnel it runs in. */
  const spineIn = L + k + CLIP.web + sg
  const spineOut = spineIn + CLIP.spineThickness
  const backOut = spineOut + sg + CLIP.skin
  const jawFoot = CLIP.footGap - floor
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
  const bar = tmp(
    Manifold.hull([flat(gripAt(CLIP.bevel), spineIn, gripOut), flat(gripAt(0), spineIn + CLIP.bevel, gripOut - CLIP.bevel)]),
  )
  // A shallow groove for a finger each side of the spine, where the pull bears, with its edges eased.
  const fingerRadius = (CLIP.grooveHalf ** 2 + CLIP.grooveDepth ** 2) / (2 * CLIP.grooveDepth)
  const round = (r: number, z0: number, z1: number, r1 = r) => tmp(tmp(Manifold.cylinder(z1 - z0, r, r1, 96)).translate([0, 0, z0]))
  const gb = CLIP.grooveBevel
  const finger = tmp(
    Manifold.union([
      round(fingerRadius, spineIn - 1, gripOut + 1),
      round(fingerRadius + gb + 1, spineIn - 1, spineIn + gb, fingerRadius),
      round(fingerRadius, gripOut - gb, gripOut + 1, fingerRadius + gb + 1),
    ]),
  )
  const grip = tmp(Manifold.difference([bar, ...[-1, 1].map((s) => tmp(finger.translate([s * CLIP.grooveAt, jawTop + CLIP.grooveDepth - fingerRadius, 0])))]))
  // The key for the pry slots, on one end of the grip: a wedge lying on the bed, flared where it joins.
  const keyMid = jawTop + CLIP.gripHeight / 2
  const kw = PRY.keyWidth / 2
  const keyAt = (x: number, half: number, thick: number) => [-half, half].flatMap((y): Vec3[] => [[x, keyMid + y, spineIn], [x, keyMid + y, spineIn + thick]])
  const keyThick = (out: number) => PRY.keyRoot + ((PRY.keyTip - PRY.keyRoot) * out) / PRY.keyLength
  const key = tmp(
    Manifold.union([
      loft(keyAt(gw - 4, kw, PRY.keyRoot), keyAt(gw, kw, PRY.keyRoot), keyAt(gw + PRY.keyLength - 1, kw, keyThick(PRY.keyLength - 1)), keyAt(gw + PRY.keyLength, kw - 1, PRY.keyTip)),
      loft(keyAt(gw - 4, kw + 1, PRY.keyRoot), keyAt(gw, kw + 1, PRY.keyRoot), keyAt(gw + 0.9, kw - 0.5, keyThick(1))),
    ]),
  )
  const handle = tmp(Manifold.difference([tmp(Manifold.union([flat(poly(outline), spineIn, spineOut), grip, key])), prongSlot, slotEnd]))

  /** Onto the rail on the high-z side, and the one on the low-z side. */
  const onRails = (x: Manifold) => [tmp(tmp(x.rotate([0, 180, 0])).translate([0, 0, zMin - base])), tmp(x.translate([0, 0, zMax + base]))] as const

  /** Something that fills the end of a side board, cut back to clear the walls' ends, and the ridge and beads on them. */
  const clearOfEnds = (x: Manifold) => tmp(Manifold.difference([tmp(x.intersect(box([-halfWidth, -floor - 1, zMin + fit], [halfWidth, full, zMax - fit]))), ...(ridge > 0 ? endV(fit) : []), ...sealV(fit)]))

  return { clearOfEnds, turnedRound, twoKinds, box, pourSpace, full, chamfer, valley, makeBoard, airValve, walls: [wallLeftA, wallRightA] as readonly [Manifold, Manifold], written, jaw, handle, jaws: onRails(jaw), handles: onRails(handle), snapAt }
}
