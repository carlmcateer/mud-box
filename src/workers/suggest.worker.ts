import { suggestMould } from '../core/suggest'
import type { Project } from '../core/types'

// Works out how every kind of mould suits the pot, off the UI thread.
self.onmessage = (e: MessageEvent<{ id: number; project: Project }>) => {
  const { id, project } = e.data
  try {
    self.postMessage({ id, suggestion: suggestMould(project) })
  } catch (err) {
    self.postMessage({ id, error: err instanceof Error ? err.message : String(err) })
  }
}
