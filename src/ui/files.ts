import { parseSession } from '../io/session'
import { useStore } from '../state/store'
import { downloadSession } from './downloads'

export const saveSession = () => downloadSession(useStore.getState().project)

/** Opens a saved design. The one it replaces can be brought back with undo. */
export async function openFile(file: File) {
  const st = useStore.getState()
  const n = file.name.toLowerCase()
  try {
    if (/\.(stl|step|stp|obj|3mf|mudwire)$/.test(n)) throw new Error('Mud Box can’t open shapes from other programs yet. Draw yours in the Form tab, or open a .mudbox design.')
    if (!/\.(mudbox|json)$/.test(n)) throw new Error(`“${file.name}” isn’t a Mud Box design. Look for a file ending in .mudbox.`)
    st.loadProject(parseSession(await file.text()))
    st.notify({ kind: 'info', text: `Opened “${file.name}”. Undo brings back the design it replaced.` })
  } catch (e) {
    st.notify({ kind: 'error', text: e instanceof Error ? e.message : String(e) })
  }
}

/** Shows a file picker and opens the chosen design. */
export function pickSession() {
  const input = document.createElement('input')
  input.type = 'file'
  input.accept = '.mudbox,.json'
  input.onchange = () => {
    const f = input.files?.[0]
    if (f) openFile(f)
  }
  input.click()
}
