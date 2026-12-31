import { parseSession } from '../io/session'
import { isModelFile } from '../import/mesh'
import { useStore } from '../state/store'
import type { MouldResult } from '../core/types'
import { readModel } from './importModel'
import { downloadEverything, downloadGuide, downloadSession, guideFor } from './downloads'

export const saveSession = () => downloadSession(useStore.getState().project)

let making = false
/** The guide's pictures take a few seconds, so this says that something is happening. */
async function withGuide(result: MouldResult, what: string, make: (...of: Parameters<typeof downloadEverything>) => Promise<void>) {
  if (making) return
  making = true
  const { project, pieceWall, pieceRim, notify } = useStore.getState()
  notify({ kind: 'info', text: `Making your ${what}. This takes a few seconds…` })
  try {
    await make(project, result, pieceWall, pieceRim)
    notify(null)
  } catch (e) {
    notify({ kind: 'error', text: `Couldn’t make your ${what}: ${e instanceof Error ? e.message : e}` })
  } finally {
    making = false
  }
}
export const saveEverything = (result: MouldResult) => withGuide(result, 'download', downloadEverything)
export const saveGuide = (result: MouldResult) => withGuide(result, 'guide', async (...of) => downloadGuide(await guideFor(...of)))

/** Opens a saved design, or a shape from another program. The one it replaces can be brought back with undo. */
export async function openFile(file: File) {
  const st = useStore.getState()
  const n = file.name.toLowerCase()
  try {
    if (isModelFile(n)) {
      st.notify({ kind: 'info', text: `Reading “${file.name}”…` })
      const raw = await readModel(file)
      st.notify(null)
      return st.setPendingModel(raw)
    }
    if (/\.(obj|3mf|mudwire)$/.test(n)) throw new Error('Mud Box can’t open this kind of file. Export the shape as an STL or STEP file, and import that.')
    if (!/\.(mudbox|json)$/.test(n)) throw new Error(`“${file.name}” isn’t a Mud Box design or a shape. Look for a file ending in .mudbox, .stl or .step.`)
    st.loadProject(parseSession(await file.text()))
    st.notify({ kind: 'info', text: `Opened “${file.name}”. Undo brings back the design it replaced.` })
  } catch (e) {
    st.notify({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
  }
}

/** Shows a file picker and opens what is chosen. */
function pick(accept: string) {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = accept
  input.onchange = () => {
    const f = input.files?.[0]
    if (f) openFile(f)
  }
  input.click()
}
export const pickSession = () => pick('.mudbox,.json')
export const pickModel = () => pick('.stl,.step,.stp')
