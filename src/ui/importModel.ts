import type { Project } from '../core/types'
import { MAX_FILE_BYTES, type RawModel, type UpAxis } from '../import/mesh'
import type { Imported, ImportReply, ImportRequest } from '../workers/import.worker'

/** One job in a worker of its own, which can be stopped. */
function run<T>(request: ImportRequest, transfer: Transferable[], pick: (reply: ImportReply) => T | undefined): { done: Promise<T>; stop: () => void } {
  const w = new Worker(new URL('../workers/import.worker.ts', import.meta.url), { type: 'module' })
  const done = new Promise<T>((resolve, reject) => {
    w.onmessage = (e: MessageEvent<ImportReply>) => {
      w.terminate()
      const found = pick(e.data)
      if (found) resolve(found)
      else reject(new Error(e.data.error ?? 'Nothing came back from the file.'))
    }
    w.onerror = (e) => {
      w.terminate()
      reject(new Error(e.message || 'This file took more memory than the browser has.'))
    }
  })
  w.postMessage(request, transfer)
  return { done, stop: () => w.terminate() }
}

/** What is in an STL or STEP file. */
export async function readModel(file: File): Promise<RawModel> {
  if (file.size > MAX_FILE_BYTES) throw new Error(`“${file.name}” is too big. Export it again with less detail.`)
  const buffer = await file.arrayBuffer()
  return run({ do: 'read', buffer, name: file.name }, [buffer], (r) => r.raw).done
}

/** A pot made of it, in the mould that suits it best. */
export const prepareModel = (raw: RawModel, up: UpAxis, scale: number, project: Project): { done: Promise<Imported>; stop: () => void } => run({ do: 'prepare', raw, up, scale, project }, [], (r) => r.imported)
