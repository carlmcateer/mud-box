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

/** One block for a cup that pulls straight out, or two sides split on the axis. */
export type MouldType = 'one-piece' | 'two-part'

/** How the plaster mould and its PLA pieces are sized. All in mm. */
export interface MouldSettings {
  /** Plaster around the piece: beside it and below the foot. The top is flush with the rim. */
  plasterThickness: number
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
  /** Width of each relief cut in the board's underside. */
  reliefCutWidth: number
  /** PLA left between the top of a relief cut and the plaster: the hinge the board bends on. */
  reliefSkin: number
  /** 45° chamfer on every outside edge of the plaster (bar the seam's rim edge in a two-part mould). */
  edgeChamfer: number
  /** Extra plaster above the chamfer, in a straight collar, to sand back flat. */
  sandingAllowance: number
}

export interface Project {
  mouldType: MouldType
  /** The cup for the two-part mould. */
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

export type PartName = 'side-a' | 'side-b' | 'one-piece'

export interface MouldPartResult {
  name: PartName
  /** The finished plaster part, sanded back to the chamfer, Z up: in cup space, or opening-up for a one-piece mould. */
  plaster: MeshArrays
  /** The same part as poured, with the sanding allowance still on. A one-piece mould is board-down here. */
  poured: MeshArrays
  /** Plaster to pour for the part, sanding allowance included, mm³. */
  pouredVolume: number
}

export type PieceKind = 'board' | 'wall' | 'clip' | 'handle'

/** One printable PLA piece. */
export interface PieceResult {
  /** File-name stem, e.g. `board-side-a`, `wall`, `clip`. */
  name: string
  kind: PieceKind
  /** How many to print for both sides. */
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
  /** The cup itself, in the same space as the finished plaster. */
  shape: MeshArrays
  parts: MouldPartResult[]
  pieces: PieceResult[]
  assembly: PlacedPiece[]
  /** Least draft angle of the cup, degrees, for a one-piece mould. */
  draftAngle: number | null
  warnings: string[]
}
