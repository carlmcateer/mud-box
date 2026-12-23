import { useEffect, useRef, useState } from 'react'
import type { MouldResult, Project } from '../core/types'

/**
 * The mould for a project, built in a Web Worker so editing stays smooth. The last finished result stays on screen
 * until the newest arrives; requests made while one is running collapse into a single follow-up.
 */
export function useMould(project: Project): { result: MouldResult | null; busy: boolean; error: string | null } {
  const [result, setResult] = useState<MouldResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const worker = useRef<Worker | null>(null)
  const latest = useRef(0)
  const inFlight = useRef(false)
  const queued = useRef<Project | null>(null)

  const send = (p: Project) => {
    latest.current++
    inFlight.current = true
    setBusy(true)
    worker.current?.postMessage({ id: latest.current, project: p })
  }

  useEffect(() => {
    const w = new Worker(new URL('../workers/mould.worker.ts', import.meta.url), { type: 'module' })
    worker.current = w
    w.onmessage = (e: MessageEvent<{ id: number; result?: MouldResult; error?: string }>) => {
      inFlight.current = false
      if (e.data.id === latest.current) {
        if (e.data.result) {
          setResult(e.data.result)
          setError(null)
        }
        if (e.data.error) setError(e.data.error)
      }
      const next = queued.current
      if (next) {
        queued.current = null
        send(next)
      } else setBusy(false)
    }
    return () => {
      w.terminate()
      worker.current = null
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    if (inFlight.current) queued.current = project
    else send(project)
  }, [project])

  return { result, busy, error }
}
