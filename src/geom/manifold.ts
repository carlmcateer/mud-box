import Module from 'manifold-3d'
import type { Manifold } from 'manifold-3d'
import type { MeshArrays } from '../core/types'

export type ManifoldApi = Awaited<ReturnType<typeof Module>>

let ready: Promise<ManifoldApi> | null = null

/**
 * Loads the manifold-3d wasm once. In the browser pass the URL of `manifold.wasm` (Vite `?url` import);
 * under Node (vitest) the package finds the file itself.
 */
export function loadManifold(wasmUrl?: string): Promise<ManifoldApi> {
  ready ??= Module(wasmUrl ? { locateFile: () => wasmUrl } : undefined).then((api) => {
    api.setup()
    return api
  })
  return ready
}

/** Indexed triangle arrays from a manifold (positions only). */
export function toArrays(m: Manifold): MeshArrays {
  const mesh = m.getMesh()
  const n = mesh.numProp
  const count = mesh.vertProperties.length / n
  const positions = new Float32Array(count * 3)
  for (let i = 0; i < count; i++) {
    positions[i * 3] = mesh.vertProperties[i * n]
    positions[i * 3 + 1] = mesh.vertProperties[i * n + 1]
    positions[i * 3 + 2] = mesh.vertProperties[i * n + 2]
  }
  return { positions, indices: new Uint32Array(mesh.triVerts) }
}
