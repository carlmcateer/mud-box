import { useEffect, useMemo, useRef, useState } from 'react'
import type { Suggestion } from '../core/suggest'
import { useStore } from '../state/store'

/** Changes settle for this long before the kinds are judged again, ms. */
const SETTLED = 250

/** How every kind of mould suits the design, while this is on the screen. Null until it is known, or if the shape can't be made. */
export function useSuggestion(): { suggestion: Suggestion | null; busy: boolean } {
  const project = useStore((s) => s.project)
  // The kind of mould in use doesn't matter, but what is kept from it does: the fades of a texture, and how the foot is made.
  const { mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould } = project
  const judged = useMemo(() => ({ ...useStore.getState().project, mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould }), [mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould])
  const [suggestion, setSuggestion] = useState<Suggestion | null>(null)
  const [busy, setBusy] = useState(true)
  const worker = useRef<Worker | null>(null)
  const latest = useRef(0)
  useEffect(() => {
    const w = new Worker(new URL('../workers/suggest.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<{ id: number; suggestion?: Suggestion }>) => {
      if (e.data.id !== latest.current) return
      setSuggestion(e.data.suggestion ?? null)
      setBusy(false)
    }
    return () => {
      w.terminate()
      worker.current = null
    }
  }, [])
  useEffect(() => {
    setBusy(true)
    const later = setTimeout(() => worker.current?.postMessage({ id: ++latest.current, project: judged }), SETTLED)
    return () => clearTimeout(later)
  }, [judged])
  return { suggestion, busy }
}
