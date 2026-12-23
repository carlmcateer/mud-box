import type { BlockShape, BoxSize, MouldSettings, Project, TaperedCupParams, TestCupParams } from './types'

/** A small, plain cup about 80 mm tall: quick and cheap to print and pour (design decision 3). */
export function defaultShape(): TestCupParams {
  return { height: 80, footDiameter: 50, bellyDiameter: 66, bellyHeight: 32, rimDiameter: 60, footRingDepth: 3, footRingWidth: 6 }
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
    blockShape: 'box',
    boxSize: 'fit',
    // 2 mm: about what reference moulds that come apart well use.
    boxWallThickness: 2,
    boxFloorThickness: 4,
    keyRadius: 6,
    keyDepth: 2.4,
    keyClearance: 0.3,
    keyInset: 15,
    clipClearance: 0.15,
    clipBrimEars: true,
    reliefCutWidth: 1,
    reliefSkin: 1.2,
    edgeChamfer: 5,
    sandingAllowance: 5,
    galleryHeight: 15,
    galleryLedge: 4,
    footStyle: 'outside',
    airRelease: true,
    airSocketDiameter: 18,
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
  gripWidth: 70,
  gripHeight: 24,
  gripThickness: 8,
  gripRadius: 8,
  gusset: 2,
  bevel: 1,
  /** Finger grooves on the grip's underside, one each side of the spine: centre, half width, depth and bevel. */
  grooveAt: 20.5,
  grooveHalf: 9,
  grooveDepth: 2.5,
  grooveBevel: 1.5,
}

/**
 * Pry slots where the two walls' flanges meet, and the key on the end of each clip handle's grip that fits them. Turned
 * like a screwdriver, it spreads the walls sideways, the way they come off, and never touches the plaster.
 */
export const PRY = {
  /** How far out from the wall a slot starts: the flange inside that stays whole, so the seam doesn't leak. */
  from: 3.5,
  /** Half a slot's width (the share cut from each wall) at its inner end and at the flange's tip. */
  inner: 1.2,
  mouth: 2.1,
  /** Slot height, where the lower one starts above the bench (room for the grip to turn), and the PLA left between. */
  height: 14,
  lowFrom: 8,
  between: 6,
  /** Key: width, length, and thickness at its tip and root. It lies on the bed, so only its upper face slopes. */
  keyWidth: 12,
  keyLength: 6,
  keyTip: 2,
  keyRoot: 3.7,
}

/**
 * Brim ears on a standing clip jaw: a disc at each corner, two layers thick at 0.2 mm, its centre `out` beyond the
 * corner both ways so it joins the jaw along a short edge that cuts easily. `overlap` fuses it to the jaw.
 */
export const EARS = { radius: 9, thickness: 0.4, out: 3, overlap: 0.5 }

/**
 * How the box fits together: the board sits inside the ring of walls, with a V-shaped bead round its edge held in a
 * groove in them, so it can't drop out, lift or shift once the walls are clipped. Either wall still slides straight
 * off sideways. `fit` is the gap all round and `bead` how far the bead stands out.
 */
export const SEAT = { fit: 0.2, bead: 1 }

const degrees = Math.PI / 180

/** The slip well's sides lean out by this much, so the spare clay and the PLA former both pull free. */
export const GALLERY_FLARE = 15 * degrees

/**
 * The foot part: a tapered disc on it plugs into the two sides and centres them round the foot. It starts at the
 * foot's own edge, so a side board has no outward step there and prints standing on its rim end. The boss on top of
 * the disc hollows out the foot ring. Both taper, so the part pulls straight down.
 */
export const FOOT = {
  discHeight: 6,
  /** Gap left round the disc. Small, because the joint meets the pot at the edge of its foot. */
  discGap: 0.1,
  discDraft: 15 * degrees,
  recessDraft: 20 * degrees,
  /** Inset foot: depth of the V groove round its middle, which a ridge in the sides locks into. */
  lock: 2,
  /** Least PLA under the deepest point of its board. */
  minFloor: 2,
}

/**
 * The air valve: a loose plug, flush with the foot of the cup, in a 45° seat. Wet plaster presses it shut; air from the
 * socket under the board fills the chamber beneath it, lifts it and spreads between the plaster and the PLA.
 */
export const AIR = {
  /** Plug radius on a foot with room for it, the least worth having, and the flat kept round it. */
  radius: 12,
  minRadius: 6.5,
  margin: 2,
  /** Straight edge at the plug's face and the gap round it, then the height of the sloping seat and its gap. */
  land: 0.6,
  landGap: 0.2,
  seat: 3,
  seatGap: 0.05,
  /** Chamber under the plug, so the air pushes on all of it. */
  chamber: 0.5,
  /** The channel down to the socket, and the longest the plug's finned stem reaches into it. */
  channelRadius: 3,
  minChannel: 3,
  stem: 12,
  stemGap: 0.3,
  finThickness: 1.6,
  /** Solid PLA kept round the valve, where the relief cuts stop. */
  surround: 4,
}

/** Least board under the plug's face for the whole valve and its 45° socket. */
export const airDepth = (socketDiameter: number) => AIR.land + AIR.seat + AIR.chamber + AIR.minChannel + socketDiameter / 2 - AIR.channelRadius

/** Least plaster beside the slip well and the foot disc, as a share of the plaster thickness. */
export const MIN_SURROUND = 2 / 3

/**
 * Fixed plaster blocks, mm: `width` across, `height` along the pot in a three-part mould's sides, and `depth` of a
 * one-piece block. Walls and clips depend only on these and the settings, so they suit any design that fits.
 */
export const BOX_SIZES: { name: Exclude<BoxSize, 'fit'>; width: number; height: number; depth: number }[] = [
  { name: 'small', width: 125, height: 125, depth: 100 },
  { name: 'medium', width: 160, height: 160, depth: 130 },
  { name: 'large', width: 200, height: 200, depth: 170 },
]
/** A fixed foot kit allows for a foot ring this deep, going up in steps of the same, so its walls keep their height. */
export const FOOT_RING_STEP = 5
/** Where a fixed box is taller than the cup needs, the slip well carries on up to the top, leaning out this much. */
export const WELL_EXTENSION_FLARE = 3 * degrees

export const DEFAULT_NAME = 'Untitled mould'

export function defaultProject(): Project {
  return { name: DEFAULT_NAME, mouldType: 'three-part', shape: defaultShape(), taperedCup: defaultTaperedCup(), mould: defaultMould() }
}

/** Gap kept between a key and the piece, and the least floor left under a key dip, mm. */
export const KEY_MARGIN = 2
export const MIN_FLOOR_UNDER_KEY = 1.2
/** Deepest key for its radius: any deeper and its rim is steeper than 45°, which side boards can't print standing up. */
export const MAX_KEY_SLOPE = 0.414

const num = (v: unknown, fallback: number, min: number, max: number): number => {
  const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback
  return Math.min(Math.max(n, min), max)
}

const oneOf = <T,>(v: unknown, options: T[], fallback: T): T => (options.includes(v as T) ? (v as T) : fallback)

export function sanitizeShape(raw: Partial<TestCupParams> | undefined): TestCupParams {
  const d = defaultShape()
  const s = raw ?? {}
  const height = num(s.height, d.height, 20, 300)
  const footDiameter = num(s.footDiameter, d.footDiameter, 10, 250)
  const footRingWidth = num(s.footRingWidth, d.footRingWidth, 2, footDiameter / 2 - 3)
  // The hollow tapers in, so it must run out of depth before it runs out of width.
  const deepest = (footDiameter / 2 - footRingWidth - 1) / Math.tan(FOOT.recessDraft)
  return {
    height,
    footDiameter,
    footRingWidth,
    footRingDepth: num(s.footRingDepth, d.footRingDepth, 0, Math.min(15, height / 4, deepest)),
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
  return Math.min((m.plasterThickness * MIN_SURROUND - 1) / corner, m.keyInset - m.keyRadius - 1, (2 * m.keyInset - Math.SQRT2 * (m.keyRadius + 1)) / corner)
}

export function sanitizeMould(raw: Partial<MouldSettings> | undefined): MouldSettings {
  const d = defaultMould()
  const m = raw ?? {}
  const plasterThickness = num(m.plasterThickness, d.plasterThickness, 15, 80)
  // A key must fit in the plaster beside the piece, with a margin on both sides.
  const keyRadius = num(m.keyRadius, d.keyRadius, 2, (plasterThickness - 2 * KEY_MARGIN) / 2)
  const keyInset = num(m.keyInset, d.keyInset, keyRadius + KEY_MARGIN, plasterThickness - keyRadius - KEY_MARGIN)
  const keyClearance = num(m.keyClearance, d.keyClearance, 0, keyRadius * MAX_KEY_SLOPE - 0.2)
  const boxFloorThickness = num(m.boxFloorThickness, d.boxFloorThickness, 2.5, 10)
  // A relief cut must leave its skin and at least 0.5 mm of cut in the board.
  const reliefSkin = num(m.reliefSkin, d.reliefSkin, 0.4, boxFloorThickness - 0.5)
  return {
    plasterThickness,
    blockShape: oneOf<BlockShape>(m.blockShape, ['box', 'octagon', 'round'], d.blockShape),
    boxSize: oneOf<BoxSize>(m.boxSize, ['fit', 'small', 'medium', 'large'], d.boxSize),
    boxWallThickness: num(m.boxWallThickness, d.boxWallThickness, 0.8, 5),
    boxFloorThickness,
    clipClearance: num(m.clipClearance, d.clipClearance, 0.05, 0.5),
    clipBrimEars: typeof m.clipBrimEars === 'boolean' ? m.clipBrimEars : d.clipBrimEars,
    reliefCutWidth: num(m.reliefCutWidth, d.reliefCutWidth, 0.4, 3),
    reliefSkin,
    // The bevels stay clear of the piece and the keys, corners included; the collar must exist to be sanded off.
    edgeChamfer: num(m.edgeChamfer, d.edgeChamfer, 0, maxEdgeChamfer({ plasterThickness, keyRadius, keyInset })),
    sandingAllowance: num(m.sandingAllowance, d.sandingAllowance, 1, 20),
    galleryHeight: num(m.galleryHeight, d.galleryHeight, 5, 60),
    galleryLedge: num(m.galleryLedge, d.galleryLedge, 0, 15),
    footStyle: m.footStyle === 'inset' ? 'inset' : 'outside',
    airRelease: typeof m.airRelease === 'boolean' ? m.airRelease : d.airRelease,
    airSocketDiameter: num(m.airSocketDiameter, d.airSocketDiameter, 10, 30),
    keyRadius,
    keyDepth: num(m.keyDepth, d.keyDepth, keyClearance + 0.2, keyRadius * MAX_KEY_SLOPE),
    keyClearance,
    keyInset,
  }
}

/** Clamp every field of anything loaded (storage, files) into a valid project. */
export function normalizeProject(raw: unknown): Project {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Partial<Project>
  return {
    name: typeof r.name === 'string' ? r.name.slice(0, 80) : DEFAULT_NAME,
    mouldType: r.mouldType === 'one-piece' ? 'one-piece' : 'three-part',
    shape: sanitizeShape(r.shape),
    taperedCup: sanitizeTaperedCup(r.taperedCup),
    mould: sanitizeMould(r.mould),
  }
}
