import { useEffect, useRef, useState } from 'react'
import { textureReach } from '../core/textures'
import type { MouldResult, Project } from '../core/types'

/** A coarser grid for the quick builds, and how long to wait before the full one, ms. */
const QUICK_DETAIL = 0.5
const SETTLED = 300
interface Request {
  project: Project
  detail: number
}

/**
 * The mould for a project, built in a Web Worker so editing stays smooth. The last finished result stays on screen
 * until the newest arrives; requests made while one is running collapse into a single follow-up.
 *
 * A textured pot takes longer, so while it is being changed it is built coarsely, and in full once it has been left alone
 * for a moment. `busy` stays true until the full one is in, so a coarse mould can't be downloaded.
 */
export function useMould(project: Project): { result: MouldResult | null; busy: boolean; error: string | null } {
  const [result, setResult] = useState<MouldResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [busy, setBusy] = useState(true)
  const worker = useRef<Worker | null>(null)
  const latest = useRef(0)
  const inFlight = useRef(false)
  const queued = useRef<Request | null>(null)
  const waiting = useRef(false)

  const send = (request: Request) => {
    latest.current++
    inFlight.current = true
    setBusy(true)
    worker.current?.postMessage({ id: latest.current, ...request })
  }
  const ask = (request: Request) => {
    if (inFlight.current) queued.current = request
    else send(request)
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
      } else if (!waiting.current) setBusy(false)
    }
    return () => {
      w.terminate()
      worker.current = null
      inFlight.current = false
    }
  }, [])

  useEffect(() => {
    if (project.potSource !== 'profile' || textureReach(project.pot.texture) === 0) return ask({ project, detail: 1 })
    ask({ project, detail: QUICK_DETAIL })
    waiting.current = true
    const settled = setTimeout(() => {
      waiting.current = false
      ask({ project, detail: 1 })
    }, SETTLED)
    return () => {
      clearTimeout(settled)
      waiting.current = false
    }
  }, [project])

  return { result, busy, error }
}
