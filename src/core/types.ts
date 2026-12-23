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

/** How the plaster mould and its PLA boxes are sized. All in mm. */
export interface MouldSettings {
  /** Plaster around the piece: beside it and below the foot. The top is flush with the rim. */
  plasterThickness: number
  boxWallThickness: number
  boxFloorThickness: number
  /** Radius of each registration key where it meets the parting face. */
  keyRadius: number
  /** How far each key reaches into the plaster part that holds the hollow. */
  keyDepth: number
  /** Gap between a key bump and its hollow, all round. */
  keyClearance: number
  /** Distance from the outer edge of the plaster to each key centre. */
  keyInset: number
}

export interface Project {
  shape: TestCupParams
  mould: MouldSettings
}

/** Indexed triangles, x y z per vertex, mm. */
export interface MeshArrays {
  positions: Float32Array
  indices: Uint32Array
}

export type PartName = 'side-a' | 'side-b'

export interface MouldPartResult {
  name: PartName
  /** The plaster part, in cup space (Z up, axis through the origin). */
  plaster: MeshArrays
  /** The PLA box around that plaster part, in cup space. */
  box: MeshArrays
  /** The same box laid floor-down on the print bed, centred, Z up: the export geometry. */
  boxPrint: MeshArrays
  /** Box size as printed (x, y, z), mm. */
  boxSize: [number, number, number]
  /** Plaster volume of the part, mm³. */
  plasterVolume: number
}

export interface MouldResult {
  /** The piece itself, in cup space. */
  shape: MeshArrays
  parts: MouldPartResult[]
  warnings: string[]
}
