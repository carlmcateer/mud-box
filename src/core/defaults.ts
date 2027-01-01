import { curveShape, fromControlPoints, MAX_CORNER, type CurveNode } from './curve'
import { GUIDE_FROM, MAX_GUIDES } from './guides'
import { unpackMesh, type PackedMesh } from './meshCode'
import { defaultPlaster, EXTRA_PLASTER, WATER_RATIO } from './plaster'
import type { ImportedPot, FootStyle, CupHandle, CupHandlePoint, CurveShape, HandleSectionPoint, HandleSize, Guide, FootRing, FootRingPoint, MouldType, BlockShape, BoxSize, ControlPoint, MouldSettings, PlasterSettings, PotDesign, TextureImage, TextureSettings, TextureType, TwistSettings, Attractor, Project, TaperedCupParams, TestCupParams } from './types'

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
/** An air valve helps a one-piece block, or a two-part mould's bottom half, most. A mould with sides has small parts that flex off their boards. */
export function defaultMould(mouldType: MouldType = 'three-part', footStyle: FootStyle = 'inset'): MouldSettings {
  // It covers the whole foot, so it needs help to come off.
  const block = sideCount(mouldType) === 0 || footStyle === 'seam'
  return {
    plasterThickness: 30,
    blockShape: 'box',
    boxSize: 'fit',
    // 2 mm: about what reference moulds that come apart well use.
    boxWallThickness: 2,
    // 6 mm leaves room for a V round its edge that holds: at 4 mm the first real print was loose.
    boxFloorThickness: 6,
    snapHeight: 1.8,
    // Round ones 12 mm across and 2.4 mm deep snapped off the plaster at their base. This has 3.5 times the base, and is
    // as wide as it can be without making the box of the starting mug bigger.
    keyRadius: 7.5,
    keyLength: 28,
    keyDepth: 3.1,
    keyClearance: 0.3,
    keyInset: 15,
    // 0.15 was loose on the first real print.
    clipClearance: 0.05,
    // 0.2 let the foot board rattle in its walls in the second real print.
    boardClearance: 0.1,
    brimEars: true,
    reliefCutWidth: 1,
    // A block poured over the whole foot comes off with its air valve.
    reliefCutCount: sideCount(mouldType) === 0 ? 0 : 3,
    reliefSkin: 1.2,
    hollowBoards: true,
    shellThickness: 3,
    // Not tested with a real pour yet.
    endPlugs: false,
    // Not tested with a real pour yet, but the user asked for it: the plaster it leaves is the same.
    trimBoards: true,
    // The same: the user's idea, for more leverage than fingers have and less plastic.
    clipSlots: true,
    pryBars: false,
    edgeChamfer: 5,
    sandingAllowance: 5,
    galleryHeight: 15,
    galleryLedge: 4,
    footStyle,
    airRelease: block,
    airSocketDiameter: 18,
    amountsOnWalls: true,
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
 * Brim ears: strips on the bed beside a piece that stands on little plastic for its height, less than `steady` mm² for
 * each mm. Each strip is `width` wide, or `inside` in the middle of a wall, where there is room. It follows the piece's
 * edge `gap` away from it, and is joined to it by tabs `tab` wide that go `overlap` into it: the tabs are all there is to
 * snip. They are `pitch` apart, but `far` along the middle of a wall, more than `near` from its corners: the ends lift
 * first. Notches up to twice `bridge` wide are passed straight by.
 *
 * They were four discs on one 2 mm neck each, and an inset foot's wall came off the bed. Then the strips were only outside
 * the walls, short of the seam, with tabs up to 20 mm apart, and a side wall lifted at its ends and came off.
 *
 * Inside a wall the board has almost no room to spare, so there each tab starts in a `recess` in the wall and narrows to
 * `root` at the back of it. It breaks off there, below the surface.
 */
export const EARS = { width: 5, inside: 8, gap: 1.5, tab: 1.5, root: 1, pitch: 8, far: 16, near: 40, thickness: 0.6, overlap: 0.5, bridge: 5, steady: 20, recess: { depth: 0.6, height: 0.8, side: 0.5 } }

/**
 * How the box fits together: the board sits inside the ring of walls, with a V-shaped bead round its edge held in a
 * groove in them, so it can't drop out, lift or shift once the walls are clipped. Either wall still slides straight
 * off sideways. The gap all round is a setting, `boardClearance`. `bead` is how far the bead stands out, less only on a
 * thin board: it leaves `land` of straight edge above and below it. The walls are thick enough there to leave `behind`.
 * A side board stands on one of its square ends to print, so there the groove is in the board and the walls have the
 * ridge. It leaves `endLand` above and below, two lines wide on the bed, so it is a little smaller than the bead.
 */
export const SEAT = { bead: 2.5, land: 0.5, endLand: 0.8, behind: 1.2 }

/** The gap can't be 0: the grooves in a board are cut by it. */
export const BOARD_CLEARANCE = { min: 0.05, max: 0.4 }

/**
 * What clicks each wall home on the board: an upright rib inside each of its ends, `snapHeight` high (a setting, from
 * `least` to `most`) with 45° flanks, that springs into a notch in the board's edge, `gap` bigger, or `spare` more than the
 * board's own clearance if that is more, so that a notch never holds the board. It is `slope` more where it crosses a
 * side board's groove. `at` is how far from the seam it is, or this share of a small block's half width.
 */
export const SNAP = { least: 0.5, most: 2.5, gap: 0.3, spare: 0.2, slope: 0.06, at: 10, share: 0.25, below: 0.4 }

/**
 * The V where the two walls meet: a tongue up one end of each wall and a groove up the other, so both are the same
 * piece. `at` is its middle, out from the wall's outside, short of the pry slots; `gap` is how much deeper the groove is.
 * Teeth of the same shape lie across the flange from it to the tip, under the clip, and stop one wall sliding up past the
 * other: up to `teeth` of them, `pitch` apart and `clear` of the pry slots.
 */
export const SEAM = { at: 1, height: 1.6, gap: 0.2, teeth: 3, pitch: 7, clear: 1.5 }

/**
 * Raised letters on the walls, mm: capitals between `least` and `most` high, drawn with a pen `weight` of their height
 * wide but never narrower than `stroke`. They stand `proud` of the wall and start `into` it. `margin` is kept clear round them.
 */
export const LETTERS = { most: 9, least: 4, weight: 0.16, stroke: 0.9, proud: 0.6, into: 0.4, margin: 3 }

/**
 * The label for a fixed box, whose walls are used again for other designs. It drops into a holder on the outside of the
 * wall: two rails whose lips lean over its bevelled edges, on a sill that stands on the bench. All of it prints as it stands.
 */
export const LABEL = {
  width: 60,
  height: 30,
  thickness: 2,
  /** Straight edge at its back, below the 45° bevel, and the gap to the rails and the wall. */
  land: 0.6,
  gap: 0.2,
  /** The rails: how far they stand out from the wall, how wide each is at the wall, and how much of the label stands above them. */
  proud: 2.4,
  rail: 3.3,
  above: 5,
  sill: 2,
  /** Smallest letters on it. It prints lying down, so they can be finer than on a wall. */
  least: 3,
}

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
  /** Narrowest foot ring a drawn pot may have. */
  minRing: 3,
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
  landGap: 0.1,
  seat: 3,
  seatGap: 0.05,
  /** Chamber under the plug, so the air pushes on all of it. */
  chamber: 0.5,
  /** The channel down to the socket, and the longest the plug's finned stem reaches into it. */
  channelRadius: 3,
  minChannel: 3,
  stem: 12,
  stemGap: 0.15,
  /**
   * How far the pips on the fins press into the channel. Only just: it stops the plug floating up in wet plaster, but
   * 5 psi of air pushes on it with no more than 15 N.
   */
  grip: 0.02,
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

/** Shrinkage a new design starts with, % (docs/plan.md, section 3; still to be tested with a real cast). */
export const DEFAULT_SHRINKAGE = 12

const points = (...at: [height: number, radius: number][]): ControlPoint[] => at.map(([height, radius]) => ({ height, radius, ...curveShape() }))

/** Starting shapes, fired mm. Tumbler and Bowl widen all the way up, so they suit a one-piece mould. */
export const PRESETS: { name: string; suits: 'any mould' | 'a three-part mould'; points: ControlPoint[] }[] = [
  { name: 'Cup', suits: 'a three-part mould', points: points([0, 25], [20, 30.5], [45, 32.5], [80, 30]) },
  { name: 'Tumbler', suits: 'any mould', points: points([0, 30], [40, 35], [80, 40]) },
  { name: 'Bowl', suits: 'any mould', points: points([0, 25], [8, 35], [24, 47.5], [60, 62]) },
  { name: 'Vase', suits: 'a three-part mould', points: points([0, 28], [40, 38.5], [70, 32], [98, 22.5], [120, 29]) },
  { name: 'Bottle', suits: 'a three-part mould', points: points([0, 30], [50, 30], [96, 18.5], [128, 12], [140, 13]) },
]

export function defaultPot(): PotDesign {
  return { points: PRESETS[0].points.map((p) => ({ ...p })), footRing: defaultFootRing(), handle: defaultCupHandle(), texture: defaultTexture(), twist: { degrees: 0, easing: 'linear' } }
}

/** 6 mm wide and 3 mm deep, curving over to a flat middle with room for the air valve. */
export const defaultFootRing = (): FootRing => ({ enabled: true, points: [{ height: 0, inset: 6, ...curveShape() }, { height: 3, inset: 7, ...curveShape('rounded', { cornerRadius: 2.5 }) }, { height: 3, inset: 11, ...curveShape() }] })

/** A straight-sided foot ring, as the built-in cup's is. */
export const ringFrom = (depth: number, width: number): FootRing =>
  depth < 0.1 ? { ...defaultFootRing(), enabled: false } : { enabled: true, points: [{ height: 0, inset: width, ...curveShape() }, { height: depth, inset: width + depth * Math.tan(FOOT.recessDraft), ...curveShape() }] }

/**
 * A cup's handle, mm. Its limits are fired sizes. The rest are the mould's own, in cast mm:
 * - each half prints flat as a piece of its own, on a base `keel` deep that narrows at 45° into a seat in the side board,
 *   at least `floor` above the board's back, and rests on the bottom of the seat but for `rest`;
 * - two `pegs` with a diamond section, `radius` from the middle to a corner, hold it there, with `wall` left round their
 *   sockets. They are straight for `straight` above the board, then pointed. A socket is `gap` bigger, and a pip on each
 *   side of a peg presses `grip` into it. A handle too thin for pegs of `least` has none.
 */
export const CUP_HANDLE = {
  points: { min: 3, max: 40 },
  /** Least height between the two joins. */
  span: 10,
  section: { min: 3, max: 24 },
  width: { min: 6, max: 50 },
  thickness: { min: 6, max: 40 },
  flare: { min: 0, max: 15 },
  /** Less room than this between the handle and the pot is tight for a finger, fired mm. */
  fingers: 20,
  keel: 2,
  floor: 3,
  rest: 0.05,
  pegs: { radius: 2.2, least: 1, wall: 0.8, straight: 1.5, gap: 0.1, grip: 0.02 },
}

const sectionPoint = (through: number, across: number, handle?: [across: number, up: number]): HandleSectionPoint => ({
  through,
  across,
  ...curveShape('smooth', handle ? { handleIn: { across: 0 - handle[0], up: 0 - handle[1] }, handleOut: { across: handle[0], up: handle[1] } } : {}),
})
/** Sections to start from. A `round` one is as thick as it is wide. */
export const HANDLE_SECTIONS: { name: string; section: HandleSectionPoint[]; round?: boolean }[] = [
  { name: 'Oval', section: [sectionPoint(-100, 0, [55, 0]), sectionPoint(0, 100, [0, 55]), sectionPoint(100, 0, [-55, 0])] },
  { name: 'Strap', section: [sectionPoint(-100, 0, [72, 6]), sectionPoint(0, 100, [0, 66]), sectionPoint(100, 0, [-72, 6])] },
  { name: 'D', section: [sectionPoint(-100, 0, [80, 6]), sectionPoint(-45, 100, [0, 38]), sectionPoint(100, 0, [-62, 0])] },
  { name: 'Round', section: [sectionPoint(-100, 0, [55, 0]), sectionPoint(0, 100, [0, 55]), sectionPoint(100, 0, [-55, 0])], round: true },
]
export const sectionOf = (name: string): HandleSectionPoint[] => (HANDLE_SECTIONS.find((s) => s.name === name) ?? HANDLE_SECTIONS[0]).section.map((p) => ({ ...p }))

/** The points of a handle that suits a pot of this height, fired mm: about 25 mm of room for the fingers. */
export function handlePointsFor(potHeight: number): CupHandlePoint[] {
  // On a tall pot it is no bigger than on a mug, and stays near the top.
  const span = Math.min(potHeight * 0.56, 60)
  const from = Math.min(potHeight * 0.225, potHeight * 0.79 - span)
  const round = (v: number) => Math.round(v * 2) / 2
  const room = Math.min(1, span / 45)
  return ([[0, 0], [0.26, 22], [0.62, 31], [0.92, 22], [1, 0]] as const).map(([up, out]) => ({ height: round(from + up * span), out: round(out * room), ...curveShape() }))
}

/** All guesses, still to be tested with a real cast. */
export function defaultCupHandle(potHeight = 80): CupHandle {
  const size = (): HandleSize => ({ width: 16, thickness: 9 })
  return { enabled: false, points: handlePointsFor(potHeight), section: sectionOf('Oval'), top: size(), middle: size(), bottom: size(), topFlare: 4, bottomFlare: 4 }
}

/** How many sides a mould pulls apart into, besides its foot. */
export const sideCount = (t: MouldType): number => ({ 'one-piece': 0, 'two-part': 0, 'three-part': 2, 'four-part': 3, 'five-part': 4 })[t]

/** The foot part is round, so with one the texture fades out over at least this much, fired mm. */
export const MIN_ROUND_FADE = 1
/**
 * The fades each kind of mould starts with. Two sides run almost along the pull at their seams, so a texture must fade
 * there; three or four don't, and nor do flat faces that meet at the seam. A one-piece or two-part mould has no foot part, nor has one with a base, and there a fade is what locks upright waves in.
 */
export const defaultFades = (t: MouldType, texture?: Pick<TextureSettings, 'type' | 'fluteCut'>, footStyle: FootStyle = 'inset'): Pick<TextureSettings, 'seamFadeAngle' | 'footFadeHeight'> => ({ seamFadeAngle: sideCount(t) > 2 || (texture?.type === 'flutes' && texture.fluteCut === 'flat') ? 0 : 45, footFadeHeight: sideCount(t) === 0 || footStyle === 'seam' ? 0 : 4 })

/** How many flutes to start with, for each cut, and the fewest and most. */
export const FLUTES = { scooped: 24, flat: 12, min: 6, max: 120 }

/** The sizes are guesses, still to be tested with a real cast (docs/plan.md, section 3). */
export function defaultTexture(): TextureSettings {
  return {
    type: 'none',
    amplitude: 1,
    count: 12,
    fluteCount: FLUTES.scooped,
    fluteCut: 'scooped',
    facetRandomness: 0,
    plainFoot: 0,
    plainRim: 0,
    bubbleWidth: 10,
    bubbleHeight: 10,
    image: null,
    imageFit: 'wrap',
    imageScale: 100,
    imageHorizontalPosition: 0,
    imageVerticalPosition: 0,
    imageRepeatHorizontal: true,
    imageRepeatVertical: true,
    imageInvert: false,
    gradientStrength: 0,
    gradientPeak: 50,
    attractors: [],
    attractorOutside: 0,
    ...defaultFades('three-part'),
    rimFadeHeight: 0,
  }
}

export function defaultProject(): Project {
  return { name: DEFAULT_NAME, mouldType: 'three-part', shrinkagePercent: DEFAULT_SHRINKAGE, potSource: 'profile', pot: defaultPot(), imported: null, shape: defaultShape(), taperedCup: defaultTaperedCup(), mould: defaultMould(), seamHeight: null, plaster: defaultPlaster(), guides: [] }
}

/**
 * A side board's pot, hollowed out into a shell that bends (hollow.ts), mm. `shell` is how thick it may be.
 * Down the back is a `gap` with a `bar` on each side, the smaller pair for a small pot. The bars stand `rise` above the
 * plate inside, and their edges are eased. The finger holes behind them keep `ends` clear at both ends of the board, and
 * there is room for a fingertip to go `deep` past the plate.
 */
export const HOLLOW = {
  shell: { min: 2.4, max: 6 },
  narrowest: 3,
  grips: [{ gap: 8, bar: 10 }, { gap: 6, bar: 8 }],
  rise: 6,
  ease: 1.5,
  ends: 16,
  finger: { width: 24, least: [18, 15], length: 80, shortest: 45, deep: 10 },
  /** A trimmed board (TRIM) keeps its bars this far off the shell, where the pot is narrow. */
  barClear: 2.5,
  /** Lines along the inside of the shell where it bends. They stop `clear` of its ends. */
  notch: { depth: 1.2, leaves: 1.4, width: 2.5, clear: 5 },
}

/**
 * How far up a side board's plate goes when what the plaster never touches is trimmed off (`trimLift`), mm: in steps of
 * `step`, staying `under` the plaster's lowest edge. Finger holes stay at least `fingers` long, room for three, if they
 * were to begin with. Less than `least` isn't worth it.
 */
export const TRIM = { step: 0.5, under: 0.5, fingers: 60, least: 2 }

/**
 * Slots in the back of a trimmed board, one in the solid wedge on each side of its shell, mm. The plain end of a clip's grip
 * goes `deep` in (the deepest that fits), jaw and all, `gap` clear all round. Pushed towards each other, the two clips fold
 * the board about the top of its shell. `wall` is left beside a slot, and `skin` under the face the plaster touches. The
 * mouth is eased by `lead`. The back is open but for a `strip` at each end, whose halves stop `between` mm apart: they meet
 * before the shell bends too far.
 */
export const CLIP_SLOT = { deep: [18, 16, 14], gap: 0.3, wall: 3, skin: 3, lead: 1, strip: 10, between: 6 }

/**
 * The pry bar, mm: a longer, rounder clip's grip, one for each hand. The `blade` is as long as the deepest slot, and the same section
 * as a clip's grip; the key at the other end is a clip's. `shape` is the handle, as how far along it, how wide and how thick. It is no
 * wider than what fits over the bench when its key is in the lower pry slot, whichever way it is turned.
 */
export const PRY_BAR = { blade: 18, handle: 100, step: 2.5, around: 36, shape: [[0, 24, 8], [32, 26, 16], [68, 26, 16], [97, 20, 9], [100, 16, 7]] as [number, number, number][] }

/**
 * The plugs for the ends of a hollow side board, mm. Each goes `depth` in and fits the shell's mouth and the two bars, with
 * the board's own clearance. The `bevel` round its outer edge clears any bits of brim ear left inside the rim. It is
 * pulled out by a `web` between two pockets, each `pocket` wide, that leave a `skin` all round. A mouth smaller than
 * `narrowest` (its radius) has no room for them, and gets no plug.
 */
export const END_PLUG = { depth: 12, bevel: 1, web: 4, pocket: 16, skin: 3, narrowest: 21 }

/**
 * The bead on the walls' ends that goes into a groove round the pot's outline on the ends of a hollow board, and keeps
 * plaster out of it. It runs down into the ridge along the board, so the two are one bead. The ends of the walls spring by
 * its `height` as they slide on and off. `in` is from the pot's surface to its middle: the shell is at least twice that
 * for `along` its ends, which leaves two lines of PLA on each side of the groove.
 */
export const SEAL = { height: 1, in: 2, along: 3 }

/**
 * The loose plug that forms the slip well of a two-part mould's top half, mm. Its stem, in a socket in the pot's rim,
 * is `stemGap` clear all round, but for ribs that press into the socket by `grip` so that it can't float. It stands
 * `above` the poured plaster, so none runs over it. Where there is room, two pockets leave a `web` across it to pinch;
 * otherwise it stands `knob` above the plaster.
 */
export const WELL_PLUG = { stem: 10, stemRadius: 10, leastStem: 2.5, stemGap: 0.15, grip: 0.04, ribs: 4, around: 3, above: 2, knob: 14, web: 10, pocket: 16, deep: 14, least: 10, edge: 3 }

/** Relief cuts in a board, and the least plastic left between two, mm. */
export const RELIEF_CUTS = { min: 0, max: 9, between: 3 }

/** Gap kept between a key and the piece, and the least floor left under a key dip, mm. */
export const KEY_MARGIN = 2
/**
 * The keys between a base and the sides on it: long pyramids on the base, one at each upright seam. Every face is at 45°
 * or steeper, because half of each prints standing up on a side board. `width` is half of one's width, and nearly its height.
 */
export const BASE_KEY = { width: 8, least: 1, length: 26, rise: 1.03, blunt: 0.6 }
/** The longest a key can be, mm. A small mould has room for less. */
export const KEY_LENGTH = 80
/** A fixed box makes a long key this narrow (its radius) before a design has to move up a size. */
export const NARROW_KEY = 6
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

/** Fewest and most control points, and the least radius of the foot and rim, which the mould's own parts need. */
export const POINTS = { min: 2, max: 200, endRadius: 5 }

type OldPoint = { height?: unknown; radius?: unknown; inset?: unknown; weight?: unknown }
/** Saved when points only pulled on the curve: none of them says what kind it is. */
const isOld = (list: object[]) => list.every((p) => !('kind' in p))

function sanitizeShapeOf(raw: Partial<CurveShape>): CurveShape {
  const handle = (h: unknown) => {
    const { across, up } = object<{ across: number; up: number }>(h)
    return typeof across === 'number' && typeof up === 'number' && Number.isFinite(across) && Number.isFinite(up) ? { across: num(across, 0, -400, 400), up: num(up, 0, -400, 400) } : null
  }
  return { kind: oneOf(raw.kind, ['sharp', 'rounded', 'smooth'], 'smooth'), cornerRadius: num(raw.cornerRadius, 2, 0, MAX_CORNER), straight: raw.straight === true, handleIn: handle(raw.handleIn), handleOut: handle(raw.handleOut) }
}

/** Saved to a thousandth of a mm, which is as good as exact. */
const tidy = (v: number) => Math.round(v * 1000) / 1000
const tidyNode = ({ x, y, ...shape }: CurveNode) => {
  const h = (v: CurveShape['handleIn']) => v && { across: tidy(v.across), up: tidy(v.up) }
  return { x: tidy(x), y: tidy(y), shape: { ...shape, handleIn: h(shape.handleIn), handleOut: h(shape.handleOut) } }
}

export function sanitizePoints(raw: unknown): ControlPoint[] {
  const list = (Array.isArray(raw) ? raw : []).filter((p) => p && typeof p === 'object').slice(0, POINTS.max) as Partial<ControlPoint>[]
  if (list.length < POINTS.min) return defaultPot().points
  const last = list.length - 1
  const place = (p: { height?: unknown; radius?: unknown }, i: number, end: number) => ({ height: i === 0 ? 0 : num(p.height, 0, i === end ? 20 : 0, 300), radius: num(p.radius, 30, i === 0 || i === end ? POINTS.endRadius : 0.5, 200) })
  if (isOld(list)) {
    const old = list.map((p, i) => ({ ...place(p, i, last), w: num((p as OldPoint).weight, 1, 0.05, 20) })).map(({ height, radius, w }) => ({ x: radius, y: height, w }))
    return fromControlPoints(old).map(tidyNode).map(({ x, y, shape }) => ({ height: y, radius: x, ...shape }))
  }
  return list.map((p, i) => ({ ...place(p, i, last), ...sanitizeShapeOf(p) }))
}

export const MAX_ATTRACTORS = 12
const bool = (v: unknown, fallback: boolean) => (typeof v === 'boolean' ? v : fallback)
const object = <T>(v: unknown) => (v && typeof v === 'object' ? v : {}) as Partial<T>

/** A picture is kept only if it is whole: a sensible size, and exactly one byte for each pixel. */
function sanitizeImage(raw: unknown): TextureImage | null {
  const { name, width, height, data } = object<TextureImage>(raw)
  const side = (n: unknown): n is number => Number.isInteger(n) && (n as number) >= 2 && (n as number) <= 1024
  if (!side(width) || !side(height) || typeof data !== 'string' || data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) return null
  const bytes = (data.length * 3) / 4 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
  return bytes === width * height ? { name: typeof name === 'string' ? name.slice(0, 200) : 'picture', width, height, data } : null
}

function sanitizeAttractor(raw: unknown, i: number): Attractor {
  const a = object<Attractor>(raw)
  return {
    id: typeof a.id === 'string' && a.id ? a.id.slice(0, 40) : `attractor-${i}`,
    kind: a.kind === 'plane' ? 'plane' : 'point',
    distanceFromAxis: num(a.distanceFromAxis, 0, -1000, 1000),
    height: num(a.height, 0, -1000, 1000),
    secondDistanceFromAxis: num(a.secondDistanceFromAxis, 100, -1000, 1000),
    secondHeight: num(a.secondHeight, 0, -1000, 1000),
    angle: num(a.angle, 0, -360, 360),
    reach: num(a.reach, 40, 1, 2000),
    effect: a.effect === 'fade' ? 'fade' : 'grow',
    strength: num(a.strength, 100, 0, 100),
  }
}

export function sanitizeTexture(raw: unknown): TextureSettings {
  const [d, t] = [defaultTexture(), object<TextureSettings>(raw)]
  const types: TextureType[] = ['none', 'waves', 'flutes', 'facets', 'bubbles', 'image']
  return {
    // Two banded patterns that were taken out become the waves they were made of.
    type: ['verticalWaves', 'alternative'].includes(t.type as string) ? 'waves' : oneOf(t.type, types, 'none'),
    amplitude: num(t.amplitude, d.amplitude, 0, 10),
    count: Math.round(num(t.count, d.count, 1, 200)),
    fluteCount: Math.round(num(t.fluteCount, d.fluteCount, FLUTES.min, FLUTES.max)),
    fluteCut: oneOf(t.fluteCut, ['scooped', 'flat'], 'scooped'),
    facetRandomness: num(t.facetRandomness, d.facetRandomness, 0, 100),
    plainFoot: num(t.plainFoot, d.plainFoot, 0, 300),
    plainRim: num(t.plainRim, d.plainRim, 0, 300),
    bubbleWidth: num(t.bubbleWidth, d.bubbleWidth, 2, 500),
    bubbleHeight: num(t.bubbleHeight, d.bubbleHeight, 2, 500),
    image: sanitizeImage(t.image),
    imageFit: t.imageFit === 'tile' ? 'tile' : 'wrap',
    imageScale: num(t.imageScale, d.imageScale, 10, 400),
    imageHorizontalPosition: num(t.imageHorizontalPosition, d.imageHorizontalPosition, 0, 100),
    imageVerticalPosition: num(t.imageVerticalPosition, d.imageVerticalPosition, 0, 100),
    imageRepeatHorizontal: bool(t.imageRepeatHorizontal, d.imageRepeatHorizontal),
    imageRepeatVertical: bool(t.imageRepeatVertical, d.imageRepeatVertical),
    imageInvert: bool(t.imageInvert, d.imageInvert),
    gradientStrength: num(t.gradientStrength, d.gradientStrength, 0, 100),
    gradientPeak: num(t.gradientPeak, d.gradientPeak, 0, 100),
    attractors: (Array.isArray(t.attractors) ? t.attractors : []).slice(0, MAX_ATTRACTORS).map(sanitizeAttractor),
    attractorOutside: num(t.attractorOutside, d.attractorOutside, 0, 100),
    seamFadeAngle: num(t.seamFadeAngle, d.seamFadeAngle, 0, 90),
    // One fade did both ends at first.
    footFadeHeight: num(t.footFadeHeight ?? (t as { edgeFadeHeight?: number }).edgeFadeHeight, d.footFadeHeight, 0, 100),
    rimFadeHeight: num(t.rimFadeHeight, d.rimFadeHeight, 0, 100),
  }
}

export function sanitizeTwist(raw: unknown): TwistSettings {
  const t = object<TwistSettings>(raw)
  return { degrees: num(t.degrees, 0, -720, 720), easing: oneOf(t.easing, ['linear', 'easeIn', 'easeOut', 'easeInOut'], 'linear') }
}

export const RING_POINTS = { min: 2, max: 40 }

/** `old` is how the foot ring was saved before it had a curve. */
function sanitizeFootRing(raw: unknown, old: { footRingDepth?: unknown; footRingWidth?: unknown }): FootRing {
  const d = defaultFootRing()
  if (!raw || typeof raw !== 'object') {
    if (typeof old.footRingDepth !== 'number' || typeof old.footRingWidth !== 'number') return d
    return old.footRingDepth === 3 && old.footRingWidth === 6 ? d : ringFrom(num(old.footRingDepth, 3, 0, 15), num(old.footRingWidth, 6, 2, 120))
  }
  const r = object<FootRing>(raw)
  const list = (Array.isArray(r.points) ? r.points : []).filter((p) => p && typeof p === 'object').slice(0, RING_POINTS.max) as Partial<FootRingPoint>[]
  const enabled = bool(r.enabled, true)
  if (list.length < RING_POINTS.min) return { enabled, points: d.points }
  const place = (p: { height?: unknown; inset?: unknown }, i: number) => ({ height: i === 0 ? 0 : num(p.height, 0, 0, 40), inset: num(p.inset, 6, FOOT.minRing, 200) })
  if (isOld(list)) {
    const nodes = fromControlPoints(list.map(place).map(({ height, inset }) => ({ x: inset, y: height, w: 1 })))
    return { enabled, points: nodes.map(tidyNode).map(({ x, y, shape }) => ({ height: y, inset: x, ...shape })) }
  }
  return { enabled, points: list.map((p, i) => ({ ...place(p, i), ...sanitizeShapeOf(p) })) }
}

function sanitizeCupHandle(raw: unknown, potHeight: number): CupHandle {
  const h = object<CupHandle>(raw)
  const d = defaultCupHandle(potHeight)
  const list = <T extends object>(from: unknown, max: number) => (Array.isArray(from) ? from : []).filter((p) => p && typeof p === 'object').slice(0, max) as Partial<T>[]
  const drawn = list<CupHandlePoint>(h.points, CUP_HANDLE.points.max)
  const points = drawn.length < CUP_HANDLE.points.min ? d.points : drawn.map((p, i): CupHandlePoint => ({ height: num(p.height, 0, 0, 300), out: i === 0 || i === drawn.length - 1 ? 0 : num(p.out, 20, -100, 200), ...sanitizeShapeOf(p) }))
  // It runs from the lower join up to the upper one.
  const [low, high] = [points[0], points[points.length - 1]]
  high.height = Math.max(high.height, CUP_HANDLE.span)
  low.height = Math.min(low.height, high.height - CUP_HANDLE.span)
  const half = list<HandleSectionPoint>(h.section, CUP_HANDLE.section.max)
  const last = half.length - 1
  const section = half.length < CUP_HANDLE.section.min ? d.section : half.map((p, i): HandleSectionPoint => ({ through: i === 0 ? -100 : i === last ? 100 : num(p.through, 0, -100, 100), across: i === 0 || i === last ? 0 : num(p.across, 50, 0, 100), ...sanitizeShapeOf(p) }))
  const size = (v: unknown, fallback: HandleSize): HandleSize => {
    const { width, thickness } = object<HandleSize>(v)
    return { width: num(width, fallback.width, CUP_HANDLE.width.min, CUP_HANDLE.width.max), thickness: num(thickness, fallback.thickness, CUP_HANDLE.thickness.min, CUP_HANDLE.thickness.max) }
  }
  const flare = (v: unknown, fallback: number) => num(v, fallback, CUP_HANDLE.flare.min, CUP_HANDLE.flare.max)
  return { enabled: h.enabled === true, points, section, top: size(h.top, d.top), middle: size(h.middle, d.middle), bottom: size(h.bottom, d.bottom), topFlare: flare(h.topFlare, d.topFlare), bottomFlare: flare(h.bottomFlare, d.bottomFlare) }
}

export function sanitizePot(raw: Partial<PotDesign> | undefined): PotDesign {
  const p = raw ?? {}
  // What fits depends on the shape, so `fitFootRing` limits these further when the pot is built.
  const points = sanitizePoints(p.points)
  return { points, footRing: sanitizeFootRing(p.footRing, p as object), handle: sanitizeCupHandle(p.handle, points[points.length - 1].height), texture: sanitizeTexture(p.texture), twist: sanitizeTwist(p.twist) }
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

/**
 * Largest bevel that leaves 1 mm of flat round each key (sides, then corners) and stays clear of the piece. A one-piece
 * mould has no keys: there it leaves 5 mm of flat beside the slip well.
 */
export function maxEdgeChamfer(m: Pick<MouldSettings, 'plasterThickness' | 'keyRadius' | 'keyInset'>, mouldType?: MouldType): number {
  if (mouldType === 'one-piece') return m.plasterThickness * MIN_SURROUND - 5
  const corner = 1 + Math.SQRT2
  return Math.min((m.plasterThickness * MIN_SURROUND - 1) / corner, m.keyInset - m.keyRadius - 1, (2 * m.keyInset - Math.SQRT2 * (m.keyRadius + 1)) / corner)
}

export function sanitizeMould(raw: Partial<MouldSettings> | undefined, mouldType?: MouldType): MouldSettings {
  const d = defaultMould(mouldType)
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
    snapHeight: num(m.snapHeight, d.snapHeight, SNAP.least, SNAP.most),
    clipClearance: num(m.clipClearance, d.clipClearance, 0, 0.5),
    boardClearance: num(m.boardClearance, d.boardClearance, BOARD_CLEARANCE.min, BOARD_CLEARANCE.max),
    // Only the clips had them once, under another name.
    brimEars: bool(m.brimEars, bool((m as { clipBrimEars?: unknown }).clipBrimEars, d.brimEars)),
    reliefCutWidth: num(m.reliefCutWidth, d.reliefCutWidth, 0.4, 3),
    reliefCutCount: Math.round(num(m.reliefCutCount, d.reliefCutCount, RELIEF_CUTS.min, RELIEF_CUTS.max)),
    reliefSkin,
    hollowBoards: bool(m.hollowBoards, d.hollowBoards),
    shellThickness: num(m.shellThickness, d.shellThickness, HOLLOW.shell.min, HOLLOW.shell.max),
    endPlugs: bool(m.endPlugs, d.endPlugs),
    // A design saved without it may have been printed, and walls of another height wouldn't fit its boards.
    trimBoards: bool(m.trimBoards, m.keyRadius === undefined && d.trimBoards),
    clipSlots: bool(m.clipSlots, m.keyRadius === undefined && d.clipSlots),
    pryBars: bool(m.pryBars, d.pryBars),
    // The bevels stay clear of the piece and the keys, corners included; the collar must exist to be sanded off.
    edgeChamfer: num(m.edgeChamfer, d.edgeChamfer, 0, maxEdgeChamfer({ plasterThickness, keyRadius, keyInset }, mouldType)),
    sandingAllowance: num(m.sandingAllowance, d.sandingAllowance, 1, 20),
    galleryHeight: num(m.galleryHeight, d.galleryHeight, 5, 60),
    galleryLedge: num(m.galleryLedge, d.galleryLedge, 0, 15),
    // A design saved without it had the only foot there was then.
    footStyle: m.footStyle === 'inset' || m.footStyle === 'seam' ? m.footStyle : 'outside',
    airRelease: typeof m.airRelease === 'boolean' ? m.airRelease : d.airRelease,
    airSocketDiameter: num(m.airSocketDiameter, d.airSocketDiameter, 10, 30),
    amountsOnWalls: bool(m.amountsOnWalls, d.amountsOnWalls),
    keyRadius,
    // Saved before keys had a length: round. Its plaster parts may already be cast.
    keyLength: num(m.keyLength, m.keyRadius === undefined ? d.keyLength : 0, 2 * keyRadius, KEY_LENGTH),
    keyDepth: num(m.keyDepth, d.keyDepth, keyClearance + 0.2, keyRadius * MAX_KEY_SLOPE),
    keyClearance,
    keyInset,
  }
}

/** The last shape that was read back well: this runs on every change, and the shape itself hardly ever does. */
let checked: PackedMesh = { vertices: 0, triangles: 0, data: '' }
export const IMPORT_SCALE = { min: 10, max: 1000 }
export function sanitizeImported(raw: unknown): ImportedPot | null {
  const p = object<ImportedPot>(raw)
  const packed = object<PackedMesh>(p.mesh)
  if (typeof packed.data !== 'string') return null
  const mesh = { vertices: packed.vertices!, triangles: packed.triangles!, data: packed.data }
  if (packed.data !== checked.data || mesh.vertices !== checked.vertices || mesh.triangles !== checked.triangles) {
    if (!unpackMesh(mesh)) return null
    checked = mesh
  }
  const outline = (Array.isArray(p.outline) ? p.outline : []).slice(0, 2000).filter((q): q is [number, number] => Array.isArray(q) && q.length === 2 && q.every((v) => typeof v === 'number' && Number.isFinite(v)))
  // It must rise from the foot, or it isn't an outline.
  if (outline.length < 2 || outline.some(([radius, height], i) => radius <= 0 || radius > 1000 || height > 1000 || (i === 0 ? height !== 0 : height < outline[i - 1][1]))) return null
  const [height, widest] = [outline[outline.length - 1][1], 2 * Math.max(...outline.map(([r]) => r))]
  const [width, depth] = [num(p.width, widest, 1, 1000), num(p.depth, widest, 1, 1000)]
  const across = Math.max(width, depth, widest)
  const turn = num(p.turnDegrees, 0, -100_000, 100_000)
  return {
    name: typeof p.name === 'string' ? p.name.slice(0, 200) : 'Imported pot',
    mesh,
    outline,
    width,
    depth,
    scalePercent: num(p.scalePercent, 100, Math.max(IMPORT_SCALE.min, (100 * 20) / height), Math.max(IMPORT_SCALE.min, (100 * 20) / height, Math.min(IMPORT_SCALE.max, (100 * 300) / height, (100 * 250) / across))),
    turnDegrees: ((turn % 360) + 360) % 360,
  }
}

export function sanitizePlaster(raw: unknown): PlasterSettings {
  const [d, p] = [defaultPlaster(), object<PlasterSettings>(raw)]
  return {
    waterRatio: num(p.waterRatio, d.waterRatio, WATER_RATIO.min, WATER_RATIO.max),
    extraPercent: num(p.extraPercent, d.extraPercent, EXTRA_PLASTER.min, EXTRA_PLASTER.max),
    units: oneOf(p.units, ['g', 'kg', 'lb'], d.units),
  }
}

export function sanitizeGuides(raw: unknown): Guide[] {
  const list = (Array.isArray(raw) ? raw : []).filter((g) => g && typeof g === 'object').slice(0, MAX_GUIDES) as Partial<Guide>[]
  const guides = list.map((g, i): Guide => {
    const kind = oneOf<Guide['kind']>(g.kind, ['height', 'radius', 'angle'], 'height')
    return { id: typeof g.id === 'string' && g.id ? g.id.slice(0, 60) : `guide-${i}`, kind, from: typeof g.from === 'string' ? g.from : '', distance: num(g.distance, 0, -500, 500), degrees: num(g.degrees, 0, -89, 89), asDiameter: g.asDiameter === true }
  })
  // Each is measured from an edge, or from an earlier or later guide of its kind.
  return guides.map((g) => (GUIDE_FROM[g.kind].includes(g.from) || (g.kind !== 'angle' && guides.some((o) => o.id === g.from && o.kind === g.kind && o.id !== g.id)) ? g : { ...g, from: GUIDE_FROM[g.kind][0] }))
}

/** Clamp every field of anything loaded (storage, files) into a valid project. */
export function normalizeProject(raw: unknown): Project {
  // Nothing saved is a new design. A saved one is old if fields are missing, and must still build the same mould.
  if (!raw || typeof raw !== 'object') return defaultProject()
  const r = raw as Partial<Project>
  const mouldType = oneOf<MouldType>(r.mouldType, ['one-piece', 'two-part', 'three-part', 'four-part', 'five-part'], 'three-part')
  const pot = sanitizePot(r.pot)
  const imported = sanitizeImported(r.imported)
  // Saved when one fade did both ends, which locked every texture into a one-piece mould.
  if (mouldType === 'one-piece' && (r.pot?.texture as { edgeFadeHeight?: number } | undefined)?.edgeFadeHeight === 4) pot.texture.footFadeHeight = 0
  return {
    name: typeof r.name === 'string' ? r.name.slice(0, 80) : DEFAULT_NAME,
    mouldType,
    // Before shrinkage was added, sizes meant "as it comes out of the mould".
    shrinkagePercent: num(r.shrinkagePercent, 0, 0, 40),
    // A file's shape that can't be read back leaves the drawn pot.
    potSource: r.potSource === 'import' ? (imported ? 'import' : 'profile') : r.potSource === 'profile' ? 'profile' : 'test-cup',
    pot,
    imported,
    shape: sanitizeShape(r.shape),
    taperedCup: sanitizeTaperedCup(r.taperedCup),
    mould: sanitizeMould(r.mould, mouldType),
    seamHeight: typeof r.seamHeight === 'number' && Number.isFinite(r.seamHeight) ? num(r.seamHeight, 0, 0, 300) : null,
    plaster: sanitizePlaster(r.plaster),
    guides: sanitizeGuides(r.guides),
  }
}

/** The settings that start differently for another kind of mould or of foot: its own, unless you changed them. */
export function followKind({ pot: { texture }, mould, mouldType: type }: Pick<Project, 'pot' | 'mould' | 'mouldType'>, mouldType: MouldType, footStyle: FootStyle) {
  const [was, now] = [defaultFades(type, texture, mould.footStyle), defaultFades(mouldType, texture, footStyle)]
  const fade = (key: keyof typeof was) => (texture[key] === was[key] ? now[key] : texture[key])
  const [before, after] = [defaultMould(type, mould.footStyle), defaultMould(mouldType, footStyle)]
  return {
    mould: {
      airRelease: mould.airRelease === before.airRelease ? after.airRelease : mould.airRelease,
      reliefCutCount: mould.reliefCutCount === before.reliefCutCount ? after.reliefCutCount : mould.reliefCutCount,
    },
    fades: { seamFadeAngle: fade('seamFadeAngle'), footFadeHeight: fade('footFadeHeight') },
  }
}
