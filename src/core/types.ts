import type { PackedMesh } from './meshCode'

/** The built-in test cup: a plain revolved form, Z up, foot at z = 0. All sizes in mm. */
export interface TestCupParams {
  height: number
  footDiameter: number
  bellyDiameter: number
  /** Height of the widest point above the foot. */
  bellyHeight: number
  rimDiameter: number
  /** Foot ring: how far the middle of the underside is hollowed out, and how wide the ring left standing is. */
  footRingDepth: number
  footRingWidth: number
}

/**
 * A plain cup with straight, tapered sides and a rounded foot edge: widest at the rim, so it pulls straight out of a
 * one-piece mould. All sizes in mm.
 */
export interface TaperedCupParams {
  height: number
  rimDiameter: number
  footDiameter: number
  /** Radius of the rounded edge between the wall and the foot. */
  footRadius: number
}

/** Which way, and how strongly, a curve leaves a point: an offset from it, fired mm. */
export interface Handle {
  across: number
  up: number
}

export type PointKind = 'sharp' | 'rounded' | 'smooth'

/** How a curve goes through one of its points (src/core/curve.ts). */
export interface CurveShape {
  /** The first and last points of a curve are ends, whatever kind they are. */
  kind: PointKind
  /** For a rounded corner, mm. Smaller where there isn't room for it. */
  cornerRadius: number
  /** The stretch from here to the next point is a straight line. */
  straight: boolean
  /** Towards the point before and the point after. Null is automatic. */
  handleIn: Handle | null
  handleOut: Handle | null
}

/** A point on the pot's outline. Fired mm. */
export interface ControlPoint extends CurveShape {
  height: number
  radius: number
}

/** A line to measure and snap to in the Profile view. It never shapes the mould. Fired mm. */
export interface Guide {
  id: string
  /** Level, at a height; upright, at a distance from the axis; or leaning. */
  kind: 'height' | 'radius' | 'angle'
  /**
   * What `distance` is measured from: 'base' is the table or the axis, 'foot' and 'rim' the pot's own edges, and anything
   * else is the id of another guide of the same kind. An angled guide goes through the edge of the foot or rim.
   */
  from: string
  /** Up, or away from the axis. */
  distance: number
  /** Lean from upright, outwards on the way up. For an angled guide. */
  degrees: number
  /** Shown as a diameter. For a radius from the axis. */
  asDiameter: boolean
}

export type TextureType = 'none' | 'waves' | 'flutes' | 'facets' | 'bubbles' | 'image'

/** A greyscale picture: one byte per pixel, row by row from the top, as base64. */
export interface TextureImage {
  name: string
  width: number
  height: number
  data: string
}

/** A place that brings the texture out, or smooths it away, near it. Fired mm. */
export interface Attractor {
  id: string
  kind: 'point' | 'plane'
  /** Signed: negative is left of the axis in the Profile view. */
  distanceFromAxis: number
  height: number
  /** The other end of a plane's line. */
  secondDistanceFromAxis: number
  secondHeight: number
  /** Degrees round the pot from the Profile view's plane. */
  angle: number
  reach: number
  effect: 'grow' | 'fade'
  /** 0 to 100%. */
  strength: number
}

export interface TextureSettings {
  type: TextureType
  /** How far it stands out from (or cuts into) the plain wall, fired mm. */
  amplitude: number
  /** Waves round the pot, as asked for: what is made is shared out evenly between the mould's sides (`wavesAround`). */
  count: number
  /** Grooves round the pot, shared out the same way, and whether each is hollow or a flat face (whose depth follows from their number). */
  fluteCount: number
  fluteCut: 'scooped' | 'flat'
  /** %: how uneven the facets are. */
  facetRandomness: number
  /** Left smooth above the foot and below the rim, mm. */
  plainFoot: number
  plainRim: number
  /** The size of a bubble, or of a facet. */
  bubbleWidth: number
  bubbleHeight: number
  image: TextureImage | null
  imageFit: 'wrap' | 'tile'
  /** Wrap: % of the pot. Tile: width of a tile, mm. */
  imageScale: number
  /** % round the pot, and up it. */
  imageHorizontalPosition: number
  imageVerticalPosition: number
  imageRepeatHorizontal: boolean
  imageRepeatVertical: boolean
  imageInvert: boolean
  /** %: how much the texture weakens away from the peak, and how high up that is. */
  gradientStrength: number
  gradientPeak: number
  attractors: Attractor[]
  /** Texture left away from every grow attractor, %. */
  attractorOutside: number
  /** Moulds with sides only: degrees from each seam over which the texture fades in. */
  seamFadeAngle: number
  /** The same up from the foot and down from the rim, mm. 0 carries the texture right to the end. */
  footFadeHeight: number
  rimFadeHeight: number
}

export interface TwistSettings {
  /** Turn from foot to rim. */
  degrees: number
  easing: 'linear' | 'easeIn' | 'easeOut' | 'easeInOut'
}

/** A point on the curve of the hollow under the foot. Fired mm. `across` in its handles is inwards, as `inset` is. */
export interface FootRingPoint extends CurveShape {
  height: number
  /** In from the edge of the foot, so the ring keeps its width when the pot changes. */
  inset: number
}

/** The hollow inside the foot ring, drawn as its own curve. */
export interface FootRing {
  enabled: boolean
  /** From the ring's inner edge, on the table, up to the edge of the flat middle. */
  points: FootRingPoint[]
}

/** A point on the centre line of the cup's handle. Fired mm. */
export interface CupHandlePoint extends CurveShape {
  height: number
  /** Out from the straight line between the places where the handle joins the pot, so that it follows the pot's size. The two ends are on the wall itself. */
  out: number
}

/** A point on half of a handle's section, as shares of its size, %. In its handles, `up` is through the thickness. */
export interface HandleSectionPoint extends CurveShape {
  /** Through its thickness: 100 on the outside, -100 next to the fingers. */
  through: number
  /** Out from the seam: 100 at the edge. */
  across: number
}

export interface HandleSize {
  /** From side to side, across the seam. */
  width: number
  /** From the outside to the fingers. */
  thickness: number
}

/**
 * The handle of a cup, cast in one with it: a section swept along a centre line. (A curve's `Handle` is something else, and
 * so is a clip's.) It lies on the seam, on the right in the Profile view.
 */
export interface CupHandle {
  enabled: boolean
  /** From the lower join to the upper one. */
  points: CupHandlePoint[]
  /** Half of the section, from the fingers' side to the outside. The other half mirrors it. */
  section: HandleSectionPoint[]
  /** At the upper join, half way along, and at the lower join. Fired mm. */
  top: HandleSize
  middle: HandleSize
  bottom: HandleSize
  /** How much bigger it gets all round where it meets the pot. Fired mm. */
  topFlare: number
  bottomFlare: number
}

/** A pot drawn in the app, as its fired size. */
export interface PotDesign {
  /** Foot to rim. The curve starts on the first and ends on the last. */
  points: ControlPoint[]
  footRing: FootRing
  handle: CupHandle
  texture: TextureSettings
  twist: TwistSettings
}

/** A pot drawn as a profile, one from an STL or STEP file, or one of the two built-in cups that older designs use. */
export type PotSource = 'test-cup' | 'profile' | 'import'

/**
 * A pot from an STL or STEP file, as `preparePot` makes it: solid, with a flat opening whose middle is on the axis, Z up,
 * foot at z = 0. All in fired mm at 100% and before it is turned.
 */
export interface ImportedPot {
  /** The file's name. */
  name: string
  mesh: PackedMesh
  /** The widest it is at each height, foot to rim, without any handle: (radius, height). */
  outline: [number, number][]
  /** Its size in x and y, handle and all. */
  width: number
  depth: number
  scalePercent: number
  /** Turned about its axis before the mould is split, so this is where the seams go. */
  turnDegrees: number
}

/** One block for a cup that pulls straight out, a top and a bottom half split across the pot, or two, three or four matching sides plus a foot. */
export type MouldType = 'one-piece' | 'two-part' | 'three-part' | 'four-part' | 'five-part'

/**
 * Where a three-part mould's foot goes: a slab under the two sides, the same size as them, or a round plug inside them
 * that they lock round. With `seam` it is a **base** that takes in the pot as far up as `Project.seamHeight`, and the sides
 * stand on it.
 */
export type FootStyle = 'outside' | 'inset' | 'seam'

/** Outline of the plaster seen down the pot's axis. */
export type BlockShape = 'box' | 'octagon' | 'round'

/** Sized to fit the design, or one of three fixed sizes whose walls and clips suit any design that fits. */
export type BoxSize = 'fit' | 'small' | 'medium' | 'large'

/** How the plaster mould and its PLA pieces are sized. All in mm. */
export interface MouldSettings {
  /** Plaster around the piece: beside it and below the foot. */
  plasterThickness: number
  blockShape: BlockShape
  boxSize: BoxSize
  boxWallThickness: number
  /** Thickness of the board under the parting face. */
  boxFloorThickness: number
  /** How far the ribs that click the walls onto the board stand out. */
  snapHeight: number
  /** Half the width of each registration key where it meets the parting face. */
  keyRadius: number
  /** Its length, along the pot's height. Twice the radius is a round one. */
  keyLength: number
  /** How far each key reaches into the plaster part that holds the hollow. */
  keyDepth: number
  /** Gap between a key bump and its hollow, all round. */
  keyClearance: number
  /** Distance from the outer edge of the plaster to each key centre. */
  keyInset: number
  /** Gap between each clip and the rails it slides over, all round. */
  clipClearance: number
  /** Gap between each board's edge and the walls round it, V included. It comes off the board, so the walls never change. */
  boardClearance: number
  /** Thin strips that hold every piece with little plastic on the bed for its height. Cut off after printing. */
  brimEars: boolean
  /** Width of each relief cut in the board's underside. */
  reliefCutWidth: number
  /** Relief cuts in each board, evenly spaced across it. The foot's board has none. */
  reliefCutCount: number
  /** PLA left between the top of a relief cut and the plaster: the hinge the board bends on. */
  reliefSkin: number
  /** Make the pot on each side board a hollow shell with grips on its back, in place of relief cuts. */
  hollowBoards: boolean
  /** How thick that shell is. */
  shellThickness: number
  /** Loose plugs that fill both ends of a hollow side board's shell while its plaster is poured. */
  endPlugs: boolean
  /** With three or four sides, leave off what is under the plaster's lowest edge: the side boards, walls and clips are less tall. */
  trimBoards: boolean
  /** In place of finger grips, a trimmed hollow board has a slot in each of its halves for the grip of a clip, to lever it by, and most of its back is open. */
  clipSlots: boolean
  /** A pair of pry bars to print for those slots, and for the walls. The same pair does for every mould. */
  pryBars: boolean
  /** 45° chamfer on every outside edge of the plaster (bar the seam's ends in a mould with sides). */
  edgeChamfer: number
  /** Extra plaster above the chamfer, in a straight collar, to sand back flat. */
  sandingAllowance: number
  /** Slip well above the rim: its height, and the flat ledge round the rim that the spare clay is trimmed on. */
  galleryHeight: number
  galleryLedge: number
  footStyle: FootStyle
  /** Air valve in the foot of the cup, to blow set plaster off a one-piece board or a foot board. */
  airRelease: boolean
  /** Width of the cone-shaped socket for a blow gun's rubber tip, where it opens under the board. */
  airSocketDiameter: number
  /** The plaster and water for each pour in raised letters on its walls, or on a label that slides onto a fixed box. */
  amountsOnWalls: boolean
}

export type WeightUnits = 'g' | 'kg' | 'lb'

/** How the plaster is mixed. */
export interface PlasterSettings {
  /** Parts of water to 100 parts of plaster, by weight. */
  waterRatio: number
  /** Mixed over and above what fills the box, %. */
  extraPercent: number
  units: WeightUnits
}

export interface Project {
  /** What the design is called: shown in the top bar and used for its saved file. */
  name: string
  mouldType: MouldType
  /** Total linear shrinkage of the clay from the mould to the fired pot, %. The cups below are fired sizes. */
  shrinkagePercent: number
  potSource: PotSource
  pot: PotDesign
  /** The pot in use when `potSource` is `import`. Null when there is none. */
  imported: ImportedPot | null
  /** The built-in cup for a mould with sides. */
  shape: TestCupParams
  /** The built-in cup for the one-piece mould. */
  taperedCup: TaperedCupParams
  mould: MouldSettings
  /** How high up the pot a two-part mould splits, or the base of one with sides ends, fired mm. Null follows the shape (`restingSeam`, `restingBase`). */
  seamHeight: number | null
  plaster: PlasterSettings
  /** Lines to draw by in the Profile view. */
  guides: Guide[]
}

/** Indexed triangles, x y z per vertex, mm. */
export interface MeshArrays {
  positions: Float32Array
  indices: Uint32Array
}

export type PartName = 'side-a' | 'side-b' | 'side-c' | 'side-d' | 'foot' | 'base' | 'one-piece' | 'bottom-half' | 'top-half'

export interface MouldPartResult {
  name: PartName
  /** The finished plaster part, sanded back to the chamfer, in cup space (Z up). */
  plaster: MeshArrays
  /** The same part as poured, with the sanding allowance still on. A one-piece mould is board-down here. */
  poured: MeshArrays
  /** Plaster to pour for the part, sanding allowance included, mm³. */
  pouredVolume: number
  /** Where its board bends when it is flexed, mm across from its middle: its relief cuts, or the top of a hollow shell. */
  bends: number[]
  /** The board is a hollow shell. */
  hollow: boolean
  /** The middle of the inner end of each slot in its back for a clip's grip, in the same space as `plaster`. */
  slots: [number, number, number][]
}

export type PieceKind = 'board' | 'wall' | 'clip' | 'handle' | 'plug' | 'end-plug' | 'well-plug' | 'cup-handle' | 'label' | 'pry-bar'

/** One printable PLA piece. */
export interface PieceResult {
  /** File-name stem, e.g. `side-a-board`, `side-wall`. */
  name: string
  kind: PieceKind
  /** How many to print for the whole mould. */
  count: number
  /** Laid out for printing: Z up, standing on z = 0, centred. */
  print: MeshArrays
  /** Size as printed (x, y, z), mm. */
  size: [number, number, number]
}

/** A piece placed where it sits round its poured plaster (same space as `poured`). */
export interface PlacedPiece {
  kind: PieceKind
  side: PartName
  mesh: MeshArrays
}

export interface MouldResult {
  /** The cup itself, without the clay in the slip well, in cup space. */
  shape: MeshArrays
  /** Everything slip fills: the cup and the slip well, in cup space. */
  cavity: MeshArrays
  parts: MouldPartResult[]
  pieces: PieceResult[]
  assembly: PlacedPiece[]
  /** The parts of the cup's wall that lock into the plaster, in cup space, to show in red. */
  locking: MeshArrays | null
  /** The plaster parts it locks into. */
  lockedParts: PartName[]
  /** All the sides are the same piece, made on one board. */
  sidesMatch: boolean
  /** The cup has a handle, cast in one with it. */
  handled: boolean
  /** The pot has a handle, whether its halves are pieces of their own (`handled`) or part of an imported shape. */
  hasHandle: boolean
  /** The pot came from an STL or STEP file. */
  imported: boolean
  /** Least draft angle of the cup, degrees, for a one-piece mould. */
  draftAngle: number | null
  /** Where a two-part mould splits, or the base of one with sides ends, cast mm up the pot. */
  seam: number | null
  warnings: string[]
}
