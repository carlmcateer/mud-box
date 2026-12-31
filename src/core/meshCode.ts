import { unzlibSync, zlibSync } from 'fflate'
import type { MeshArrays } from './types'

/**
 * A mesh as text, small enough to be saved in the browser with the design: 16-bit positions within its bounds (about
 * 0.002 mm on a mug) and each corner as its distance from the last, compressed.
 */
export interface PackedMesh {
  vertices: number
  triangles: number
  data: string
}
export const PACKED = { triangles: 120_000, vertices: 70_000, characters: 3_000_000 }
const HEADER = 24
const sizeOf = (vertices: number, triangles: number) => HEADER + vertices * 6 + triangles * 12

export function packMesh({ positions, indices }: MeshArrays): PackedMesh {
  const [vertices, triangles] = [positions.length / 3, indices.length / 3]
  const bytes = new Uint8Array(sizeOf(vertices, triangles))
  const view = new DataView(bytes.buffer)
  for (let axis = 0; axis < 3; axis++) {
    let [low, high] = [Infinity, -Infinity]
    for (let i = axis; i < positions.length; i += 3) [low, high] = [Math.min(low, positions[i]), Math.max(high, positions[i])]
    view.setFloat32(axis * 8, low, true)
    view.setFloat32(axis * 8 + 4, high, true)
    for (let i = 0; i < vertices; i++) view.setUint16(HEADER + (axis * vertices + i) * 2, high > low ? Math.round(((positions[i * 3 + axis] - low) / (high - low)) * 65535) : 0, true)
  }
  let last = 0
  indices.forEach((v, i) => {
    view.setInt32(HEADER + vertices * 6 + i * 4, v - last, true)
    last = v
  })
  const packed = zlibSync(bytes, { level: 9 })
  let text = ''
  for (let i = 0; i < packed.length; i += 0x8000) text += String.fromCharCode(...packed.subarray(i, i + 0x8000))
  return { vertices, triangles, data: btoa(text) }
}

/** Null if it is damaged, so a bad file can't crash the app or fill its memory. */
export function unpackMesh({ vertices, triangles, data }: PackedMesh): MeshArrays | null {
  const whole = (n: unknown, most: number): n is number => Number.isInteger(n) && (n as number) >= 4 && (n as number) <= most
  if (!whole(vertices, PACKED.vertices) || !whole(triangles, PACKED.triangles) || typeof data !== 'string' || data.length > PACKED.characters) return null
  try {
    // Given the size it must be, it never takes more memory than that.
    const bytes = unzlibSync(Uint8Array.from(atob(data), (c) => c.charCodeAt(0)), { out: new Uint8Array(sizeOf(vertices, triangles)) })
    if (bytes.length !== sizeOf(vertices, triangles)) return null
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
    const positions = new Float32Array(vertices * 3)
    for (let axis = 0; axis < 3; axis++) {
      const [low, high] = [view.getFloat32(axis * 8, true), view.getFloat32(axis * 8 + 4, true)]
      if (!Number.isFinite(low) || !Number.isFinite(high) || Math.abs(low) > 1000 || Math.abs(high) > 1000) return null
      for (let i = 0; i < vertices; i++) positions[i * 3 + axis] = low + ((high - low) * view.getUint16(HEADER + (axis * vertices + i) * 2, true)) / 65535
    }
    const indices = new Uint32Array(triangles * 3)
    let last = 0
    for (let i = 0; i < indices.length; i++) {
      last += view.getInt32(HEADER + vertices * 6 + i * 4, true)
      if (last < 0 || last >= vertices) return null
      indices[i] = last
    }
    return { positions, indices }
  } catch {
    return null
  }
}
