/**
 * Undo and redo of the project (design and print), not the view or UI settings.
 *
 * Every change to `project` is recorded, but a burst counts as one step: everything between a pointer down and up
 * (a drag of a point, the gumball or a slider), or changes less than 600 ms apart (typing, keyboard nudges).
 * The history lives in memory only and is lost on reload.
 */
import { useSyncExternalStore } from 'react'
import type { Project } from '../core/types'
import { createHistory } from '../core/undo'
import { useStore } from './store'

const history = createHistory()
let applying = false
const listeners = new Set<() => void>()
let snap = { canUndo: false, canRedo: false }
function emit() {
  const next = { canUndo: history.canUndo(), canRedo: history.canRedo() }
  if (next.canUndo === snap.canUndo && next.canRedo === snap.canRedo) return
  snap = next
  listeners.forEach((l) => l())
}

useStore.subscribe((s, prev) => {
  if (applying || s.project === prev.project) return
  history.record(prev.project, performance.now())
  emit()
})

function apply(p: Project | null) {
  if (!p) return
  applying = true
  try {
    useStore.getState().restoreProject(p)
  } finally {
    applying = false
  }
  emit()
}

export const undo = () => apply(history.undo(useStore.getState().project))
export const redo = () => apply(history.redo(useStore.getState().project))

/** Whether there is anything to undo or redo, for the top-bar buttons. */
export function useHistory() {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l)
      return () => listeners.delete(l)
    },
    () => snap,
  )
}

const isTextField = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  if (!el) return false
  if (el.tagName === 'TEXTAREA' || el.isContentEditable) return true
  if (el.tagName !== 'INPUT') return false
  const type = (el as HTMLInputElement).type
  return type === 'text' || type === 'number' || type === 'search' || type === 'email' || type === 'url' || type === ''
}

if (typeof window !== 'undefined') {
  window.addEventListener('pointerdown', () => history.setGesture(true), true)
  window.addEventListener('pointerup', () => history.setGesture(false), true)
  window.addEventListener('pointercancel', () => history.setGesture(false), true)
  window.addEventListener('keydown', (e) => {
    const mod = e.metaKey || e.ctrlKey
    if (!mod || e.altKey) return
    const k = e.key.toLowerCase()
    const isUndo = k === 'z' && !e.shiftKey
    const isRedo = (k === 'z' && e.shiftKey) || (k === 'y' && e.ctrlKey && !e.metaKey)
    if (!isUndo && !isRedo) return
    if (isTextField(e.target)) return // the field's own undo
    e.preventDefault()
    if (history.inGesture()) return
    if (isUndo) undo()
    else redo()
  })
}
