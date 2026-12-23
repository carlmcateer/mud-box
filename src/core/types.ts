/**
 * The built-in test cup: a plain revolved form, Z up, foot at z = 0. All sizes in mm.
 * In stage 2 an uploaded STL, STEP or .mudwire shape takes its place.
 */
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

/** One block for a cup that pulls straight out, or two sides split on the axis plus a foot. */
export type MouldType = 'one-piece' | 'three-part'

/**
 * Where a three-part mould's foot goes: a slab under the two sides, the same size as them, or a round plug inside them
 * that they lock round.
 */
export type FootStyle = 'outside' | 'inset'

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
  /** Radius of each registration key where it meets the parting face. */
  keyRadius: number
  /** How far each key reaches into the plaster part that holds the hollow. */
  keyDepth: number
  /** Gap between a key bump and its hollow, all round. */
  keyClearance: number
  /** Distance from the outer edge of the plaster to each key centre. */
  keyInset: number
  /** Gap between each clip and the rails it slides over, all round. */
  clipClearance: number
  /** Thin discs at the corners of each clip jaw's print, to hold it to the bed. Cut off after printing. */
  clipBrimEars: boolean
  /** Width of each relief cut in the board's underside. */
  reliefCutWidth: number
  /** PLA left between the top of a relief cut and the plaster: the hinge the board bends on. */
  reliefSkin: number
  /** 45° chamfer on every outside edge of the plaster (bar the seam's ends in a three-part mould). */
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
}

export interface Project {
  /** What the design is called: shown in the top bar and used for its saved file. */
  name: string
  mouldType: MouldType
  /** The cup for the three-part mould. */
  shape: TestCupParams
  /** The cup for the one-piece mould. */
  taperedCup: TaperedCupParams
  mould: MouldSettings
}

/** Indexed triangles, x y z per vertex, mm. */
export interface MeshArrays {
  positions: Float32Array
  indices: Uint32Array
}

export type PartName = 'side-a' | 'side-b' | 'foot' | 'one-piece'

export interface MouldPartResult {
  name: PartName
  /** The finished plaster part, sanded back to the chamfer, in cup space (Z up). */
  plaster: MeshArrays
  /** The same part as poured, with the sanding allowance still on. A one-piece mould is board-down here. */
  poured: MeshArrays
  /** Plaster to pour for the part, sanding allowance included, mm³. */
  pouredVolume: number
}

export type PieceKind = 'board' | 'wall' | 'clip' | 'handle' | 'plug'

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
  parts: MouldPartResult[]
  pieces: PieceResult[]
  assembly: PlacedPiece[]
  /** Least draft angle of the cup, degrees, for a one-piece mould. */
  draftAngle: number | null
  warnings: string[]
}
