import wasmUrl from 'manifold-3d/manifold.wasm?url'
import { withOption, suggestMould, type MouldOption } from '../core/suggest'
import type { MeshArrays, Project } from '../core/types'
import { loadManifold } from '../geom/manifold'
import { parseStep, parseStl, placeModel, type RawModel, type UpAxis } from '../import/mesh'
import { preparePot, type Prepared } from '../import/prepare'

export type ImportRequest =
  | { do: 'read'; buffer: ArrayBuffer; name: string }
  | { do: 'prepare'; raw: RawModel; up: UpAxis; scale: number; project: Project }
export interface Imported extends Prepared {
  /** The design with the pot in the mould that suits it best. */
  project: Project
  option: MouldOption
}
export type ImportReply = { raw?: RawModel; imported?: Imported; error?: string }

/** The STEP reader is big, so it is only fetched for a STEP file. */
async function stepReader() {
  try {
    const [{ default: load }, { default: url }] = await Promise.all([import('occt-import-js'), import('occt-import-js/dist/occt-import-js.wasm?url')])
    return await load({ locateFile: () => url })
  } catch (e) {
    throw new Error(`The STEP reader could not be loaded. Go online and try again, or export the shape as an STL. (${e instanceof Error ? e.message : e})`)
  }
}

const buffers = (meshes: MeshArrays[]) => meshes.flatMap((m) => [m.positions.buffer as ArrayBuffer, m.indices.buffer as ArrayBuffer])

// Reads a file, or makes a pot of what was in one. Each worker does one job and is then closed, which frees its memory.
self.onmessage = async (e: MessageEvent<ImportRequest>) => {
  const post = (reply: ImportReply, transfer: Transferable[] = []) => (self as unknown as Worker).postMessage(reply, transfer)
  const ask = e.data
  try {
    if (ask.do === 'read') {
      const raw = /\.stl$/i.test(ask.name) ? await parseStl(ask.buffer, ask.name) : parseStep(await stepReader(), ask.buffer, ask.name)
      return post({ raw }, buffers(raw.bodies))
    }
    const api = await loadManifold(wasmUrl)
    const prepared = preparePot(api, placeModel(ask.raw, ask.up, ask.scale), ask.raw.name)
    const design: Project = { ...ask.project, potSource: 'import', imported: prepared.pot, seamHeight: null }
    const { options, best } = suggestMould(design)
    post({ imported: { ...prepared, project: withOption(design, options[best]), option: options[best] } })
  } catch (err) {
    post({ error: err instanceof Error ? err.message : String(err) })
  }
}
