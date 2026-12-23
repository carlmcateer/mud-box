import type { MouldSettings, Project, TaperedCupParams, TestCupParams } from './types'

/** A small, plain cup about 80 mm tall: quick and cheap to print and pour (design decision 3). */
export function defaultShape(): TestCupParams {
  return { height: 80, footDiameter: 50, bellyDiameter: 66, bellyHeight: 32, rimDiameter: 60 }
}

/** A tapered cup with about 7° of draft, for the one-piece mould. */
export function defaultTaperedCup(): TaperedCupParams {
  return { height: 80, rimDiameter: 80, footDiameter: 60, footRadius: 5 }
}

/** Least draft a tapered cup can be set to, degrees, so it always pulls out of a one-piece mould. */
export const MIN_DRAFT = 3

/** Starting values from the design doc, section 3. Most still need a real print or pour to confirm. */
export function defaultMould(): MouldSettings {
  return {
    plasterThickness: 30,
    // 2 mm: about what reference moulds that come apart well use.
    boxWallThickness: 2,
    boxFloorThickness: 3,
    keyRadius: 6,
    keyDepth: 3,
    keyClearance: 0.3,
    keyInset: 15,
    clipClearance: 0.15,
    reliefCutWidth: 1,
    reliefSkin: 1.2,
    edgeChamfer: 5,
    sandingAllowance: 5,
  }
}

/**
 * The T-rail where two walls meet: a flange on each wall end, back to back, each with a dovetail bead at its tip.
 * The bead's inner face slopes at 45°, so the clip draws the flanges together when plaster pushes the walls apart,
 * and the clip's lips print without supports when it lies on its back.
 */
export const RAIL = {
  /** Flange thickness, so a rail pair is twice this across the neck. */
  flange: 3,
  /** How far the flange stands out from the wall's outer face. */
  length: 9,
  /** How far the bead stands proud of the flange (and so the length of its slope), and its flat at the tip. */
  beadProud: 3,
  beadLand: 1.2,
}

/**
 * The sliding clip, in two parts so that each prints with its layers along its load:
 * - the **jaw** prints standing up, so its layers run round the C and resist it opening;
 * - the **handle** prints flat, so its layers run along the pull. Its spine passes through a tunnel in the jaw's back
 *   and snaps out under the far end, so pulling up squeezes the jaw instead of pulling its layers apart.
 */
export const CLIP = {
  /** Gap between the wall and the jaw's lips, and between the board and the jaw's foot. */
  wallGap: 1.8,
  footGap: 0.5,
  /** Jaw: PLA beside the beads, between the beads and the tunnel, and outside the tunnel. */
  side: 5,
  web: 3,
  skin: 2.5,
  /** Stop that rests on the rail ends. */
  cap: 5,
  /** Lead-in at the foot: how far up it runs, and how much wider it opens. */
  leadLength: 4,
  leadExtra: 0.8,
  /** Handle spine, and its gap in the tunnel all round. */
  spineWidth: 12,
  spineThickness: 5,
  spineGap: 0.2,
  /** Snap: two prongs with barbs that spring out in a recess at the jaw's foot. */
  prongLength: 30,
  prongSlot: 4,
  barb: 1.5,
  recess: 8,
  /** Grip: size, thickness, corner radius, the gusset into the spine and the bevel round its edges. */
  gripWidth: 60,
  gripHeight: 24,
  gripThickness: 8,
  gripRadius: 8,
  gusset: 2,
  bevel: 1,
}

/**
 * Roof-shaped pegs on the board, one under each rail. Half of each fits a pocket in each wall's flange, open at the
 * joint, so a closed ring of walls can't shift but either wall slides straight off sideways.
 */
export const PEG = { halfWidth: 1.8, from: 1, to: 5, fit: 0.25, split: 0.8, tabLength: 6, tabHalfWidth: 12 }

export function defaultProject(): Project {
  return { mouldType: 'two-part', shape: defaultShape(), taperedCup: defaultTaperedCup(), mould: defaultMould() }
}

/** Gap kept between a key and the piece, and the least floor left under a key dip, mm. */
export const KEY_MARGIN = 2
export const MIN_FLOOR_UNDER_KEY = 1.2

const num = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.min(Math.max(n, min), max)
}

export function sanitizeShape(raw: Partial<TestCupParams> | undefined): TestCupParams {
  const d = defaultShape()
  const s = raw ?? {}
  const height = num(s.height, d.height, 20, 300)
  return {
    height,
    footDiameter: num(s.footDiameter, d.footDiameter, 10, 250),
    bellyDiameter: num(s.bellyDiameter, d.bellyDiameter, 10, 250),
    bellyHeight: num(s.bellyHeight, d.bellyHeight, height * 0.1, height * 0.9),
    rimDiameter: num(s.rimDiameter, d.rimDiameter, 10, 250),
  }
}

/** The foot is held narrow enough to keep `MIN_DRAFT` up the wall. */
export function sanitizeTaperedCup(raw: Partial<TaperedCupParams> | undefined): TaperedCupParams {
  const d = defaultTaperedCup()
  const s = raw ?? {}
  const height = num(s.height, d.height, 20, 200)
  const taper = 2 * height * Math.tan((MIN_DRAFT * Math.PI) / 180)
  const rimDiameter = num(s.rimDiameter, d.rimDiameter, 15 + taper, 250)
  const footDiameter = num(s.footDiameter, d.footDiameter, 15, rimDiameter - taper)
  return { height, rimDiameter, footDiameter, footRadius: num(s.footRadius, d.footRadius, 1, Math.min(15, footDiameter / 3, height / 3)) }
}

/** Largest bevel that leaves 1 mm of flat round each key (sides, then corners) and stays clear of the piece. */
export function maxEdgeChamfer(m: Pick<MouldSettings, 'plasterThickness' | 'keyRadius' | 'keyInset'>): number {
  const corner = 1 + Math.SQRT2
  return Math.min(m.plasterThickness / corner - 1, m.keyInset - m.keyRadius - 1, (2 * m.keyInset - Math.SQRT2 * (m.keyRadius + 1)) / corner)
}

export function sanitizeMould(raw: Partial<MouldSettings> | undefined): MouldSettings {
  const d = defaultMould()
  const m = raw ?? {}
  const plasterThickness = num(m.plasterThickness, d.plasterThickness, 15, 80)
  // A key must fit in the plaster beside the piece, with a margin on both sides.
  const keyRadius = num(m.keyRadius, d.keyRadius, 2, (plasterThickness - 2 * KEY_MARGIN) / 2)
  const keyInset = num(m.keyInset, d.keyInset, keyRadius + KEY_MARGIN, plasterThickness - keyRadius - KEY_MARGIN)
  const keyClearance = num(m.keyClearance, d.keyClearance, 0, 1.5)
  const boxFloorThickness = num(m.boxFloorThickness, d.boxFloorThickness, 1.5, 10)
  // A relief cut must leave its skin and at least 0.5 mm of cut in the board.
  const reliefSkin = num(m.reliefSkin, d.reliefSkin, 0.4, boxFloorThickness - 0.5)
  return {
    plasterThickness,
    boxWallThickness: num(m.boxWallThickness, d.boxWallThickness, 0.8, 5),
    boxFloorThickness,
    clipClearance: num(m.clipClearance, d.clipClearance, 0.05, 0.5),
    reliefCutWidth: num(m.reliefCutWidth, d.reliefCutWidth, 0.4, 3),
    reliefSkin,
    // The bevels stay clear of the piece and the keys, corners included; the collar must exist to be sanded off.
    edgeChamfer: num(m.edgeChamfer, d.edgeChamfer, 0, maxEdgeChamfer({ plasterThickness, keyRadius, keyInset })),
    sandingAllowance: num(m.sandingAllowance, d.sandingAllowance, 1, 20),
    keyRadius,
    keyDepth: num(m.keyDepth, d.keyDepth, Math.max(1, keyClearance + 0.5), keyRadius),
    keyClearance,
    keyInset,
  }
}

/** Clamp every field of anything loaded (storage, files) into a valid project. */
export function normalizeProject(raw: unknown): Project {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Project>
  return {
    mouldType: r.mouldType === 'one-piece' ? 'one-piece' : 'two-part',
    shape: sanitizeShape(r.shape),
    taperedCup: sanitizeTaperedCup(r.taperedCup),
    mould: sanitizeMould(r.mould),
  }
}
