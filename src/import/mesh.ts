import type { MeshArrays } from '../core/types'

// Reading files. Adapted from Mud Wire's src/import/mesh.ts, which keeps only the outer wall; here the whole solid is kept.

/** A model as it is in its file: one or more bodies, in file units, any way up. */
export interface RawModel {
  name: string
  bodies: MeshArrays[]
  /** A STEP file says what its units are. An STL doesn't. */
  knowsUnits: boolean
}

export const UP_AXES = ['z', '-z', 'y', '-y', 'x', '-x'] as const
export type UpAxis = (typeof UP_AXES)[number]

export const UNITS: { label: string; scale: number }[] = [
  { label: 'mm', scale: 1 },
  { label: 'cm', scale: 10 },
  { label: 'm', scale: 1000 },
  { label: 'inch', scale: 25.4 },
]

/** Files bigger than this would run the browser out of memory. */
export const MAX_FILE_BYTES = 200 * 1024 * 1024
export const isModelFile = (name: string) => /\.(stl|step|stp)$/i.test(name)

const inOrder = (count: number) => Uint32Array.from({ length: count }, (_, i) => i)

export async function parseStl(buffer: ArrayBuffer, name: string): Promise<RawModel> {
  const { STLLoader } = await import('three/examples/jsm/loaders/STLLoader.js')
  let positions: Float32Array
  try {
    positions = Float32Array.from(new STLLoader().parse(buffer).getAttribute('position').array)
  } catch {
    throw new Error(`“${name}” can’t be read as an STL file.`)
  }
  if (positions.length < 36 || !positions.every(Number.isFinite)) throw new Error(`“${name}” has no solid shape in it.`)
  return { name, bodies: [{ positions, indices: inOrder(positions.length / 3) }], knowsUnits: false }
}

/** What `occt-import-js` gives back, as far as it is used here. */
interface StepResult {
  success: boolean
  meshes: { attributes: { position: { array: number[] } }; index: { array: number[] } }[]
}
export interface StepReader {
  ReadStepFile: (content: Uint8Array, settings: object) => StepResult
}

export function parseStep(occt: StepReader, buffer: ArrayBuffer, name: string): RawModel {
  const read = occt.ReadStepFile(new Uint8Array(buffer), { linearUnit: 'millimeter', linearDeflectionType: 'absolute_value', linearDeflection: 0.05, angularDeflection: 0.15 })
  const bodies = (read?.success && read.meshes ? read.meshes : []).map((m) => ({ positions: Float32Array.from(m.attributes.position.array), indices: Uint32Array.from(m.index.array) })).filter((m) => m.indices.length >= 12)
  if (bodies.length === 0) throw new Error(`“${name}” can’t be read as a STEP file, or it has no solid in it.`)
  return { name, bodies, knowsUnits: true }
}

export function boundsOf(bodies: MeshArrays[]): { min: [number, number, number]; max: [number, number, number] } {
  const [min, max]: [number, number, number][] = [[Infinity, Infinity, Infinity], [-Infinity, -Infinity, -Infinity]]
  for (const { positions: p } of bodies)
    for (let i = 0; i < p.length; i++) {
      min[i % 3] = Math.min(min[i % 3], p[i])
      max[i % 3] = Math.max(max[i % 3], p[i])
    }
  return { min, max }
}

/** Turns, never mirrors, so that `up` in the file points up. */
const TURNS: Record<UpAxis, (x: number, y: number, z: number) => [number, number, number]> = {
  z: (x, y, z) => [x, y, z],
  '-z': (x, y, z) => [x, -y, -z],
  y: (x, y, z) => [x, -z, y],
  '-y': (x, y, z) => [x, z, -y],
  x: (x, y, z) => [-z, y, x],
  '-x': (x, y, z) => [z, y, -x],
}

/** The model in mm, Z up, its middle on the axis and standing on z = 0. */
export function placeModel(raw: RawModel, up: UpAxis, scale: number): MeshArrays[] {
  const turned = raw.bodies.map(({ positions: p, indices }) => {
    const positions = new Float32Array(p.length)
    for (let i = 0; i < p.length; i += 3) positions.set(TURNS[up](p[i], p[i + 1], p[i + 2]).map((v) => v * scale), i)
    return { positions, indices }
  })
  const { min, max } = boundsOf(turned)
  const from = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, min[2]]
  for (const { positions: p } of turned) for (let i = 0; i < p.length; i++) p[i] -= from[i % 3]
  return turned
}

/** A first guess at which way is up: CAD files are Z up, and a pot that lies along Y is usually from a program that is Y up. */
export function guessUp(raw: RawModel): UpAxis {
  const { min, max } = boundsOf(raw.bodies)
  const [x, y, z] = max.map((v, i) => v - min[i])
  return y > z * 1.3 && y > x * 1.3 ? 'y' : 'z'
}

/** A first guess at an STL's units: whichever makes it the size of a pot. */
export function guessScale(raw: RawModel): number {
  if (raw.knowsUnits) return 1
  const { min, max } = boundsOf(raw.bodies)
  const longest = Math.max(...max.map((v, i) => v - min[i]))
  return longest >= 20 ? 1 : longest >= 2 ? 10 : longest >= 0.02 && longest < 0.5 ? 1000 : 10
}
