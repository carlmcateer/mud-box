import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { buildMould } from '../core/mould'
import { finishedPiece } from '../core/piece'
import type { MouldResult, Project } from '../core/types'
import { loadManifold } from '../geom/manifold'

/** All the typed-array buffers in a result, so they move to the main thread without a copy. */
function buffers(r: MouldResult): ArrayBuffer[] {
  const meshes = [r.shape, ...(r.locking ? [r.locking] : []), ...r.parts.flatMap((p) => [p.plaster, p.poured]), ...r.pieces.map((p) => p.print), ...r.assembly.map((p) => p.mesh)]
  return meshes.flatMap((m) => [m.positions.buffer as ArrayBuffer, m.indices.buffer as ArrayBuffer])
}

// Builds moulds off the UI thread. Each request carries an id; only the newest matters.
self.onmessage = async (e: MessageEvent<{ id: number; project: Project; detail?: number; pieceWall?: number; pieceRim?: number }>) => {
  const { id, project, detail, pieceWall, pieceRim } = e.data
  const post = (msg: unknown, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(msg, transfer)
  try {
    const api = await loadManifold(wasmUrl)
    // With a wall thickness, only the finished pot is wanted, for the preview.
    if (pieceWall !== undefined) {
      const piece = finishedPiece(api, project, pieceWall, pieceRim)
      return post({ id, piece }, [piece.positions.buffer as ArrayBuffer, piece.indices.buffer as ArrayBuffer])
    }
    const result = buildMould(api, project, detail)
    post({ id, result }, buffers(result))
  } catch (err) {
    post({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
