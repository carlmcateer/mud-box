import { prototypeMesh, type Cast } from '../core/piece'
import { useEffect, useRef, useState } from 'react'
import type { MeshArrays, Project } from '../core/types'
import { useStore } from '../state/store'

const newWorker = () => new Worker(new URL('../workers/mould.worker.ts', import.meta.url), { type: 'module' })

/** Makes the pot once, with the slip and spare clay that fill the rest of `cavity` if it is given. */
export function makeCast(project: Project, wallThickness: number, rimRadius: number, cavity?: MeshArrays): Promise<Cast> {
  return new Promise<Cast>((resolve, reject) => {
    const w = newWorker()
    const done = () => w.terminate()
    w.onmessage = (e: MessageEvent<Partial<Cast> & { error?: string }>) => {
      done()
      if (e.data.piece) resolve({ piece: e.data.piece, slip: e.data.slip ?? null, spare: e.data.spare ?? [] })
      else reject(new Error(e.data.error ?? 'nothing came back'))
    }
    w.onerror = (e) => {
      done()
      reject(new Error(e.message))
    }
    w.postMessage({ id: 1, project, pieceWall: wallThickness, pieceRim: rimRadius, cavity })
  })
}

/** The finished pot at its fired size, to print in plastic. */
export const makePrototype = async (project: Project, wallThickness: number, rimRadius: number): Promise<MeshArrays> => prototypeMesh((await makeCast(project, wallThickness, rimRadius)).piece, project)

/**
 * The hollow pot for the preview, made in a worker of its own while `on`. Null until the first one is ready. Given a
 * mould's `cavity`, it comes with the slip and the spare clay that fill the rest of it.
 */
export function usePiece(project: Project, wallThickness: number, rimRadius: number, on: boolean, cavity?: MeshArrays): Cast | null {
  const [made, setMade] = useState<Cast | null>(null)
  const worker = useRef<Worker | null>(null)
  const running = useRef(false)
  const next = useRef<object | null>(null)
  const id = useRef(0)

  useEffect(
    () => () => {
      worker.current?.terminate()
      worker.current = null
      running.current = false
    },
    [],
  )
  useEffect(() => {
    if (!on) return
    if (!worker.current) {
      const w = newWorker()
      // No pot is better than the last design's, which would look like this one's.
      const failed = (why: string) => {
        setMade(null)
        useStore.getState().notify({ kind: 'error', text: `The finished pot could not be made for the preview: ${why}` })
      }
      w.onerror = (e) => {
        // It may not run again, so the next change starts a new one.
        w.terminate()
        worker.current = null
        running.current = false
        next.current = null
        failed(e.message || 'the worker stopped')
      }
      w.onmessage = (e: MessageEvent<Partial<Cast> & { error?: string }>) => {
        if (e.data.piece) setMade({ piece: e.data.piece, slip: e.data.slip ?? null, spare: e.data.spare ?? [] })
        // With a newer one waiting, that one decides.
        else if (e.data.error && !next.current) failed(e.data.error)
        running.current = next.current !== null
        if (next.current) w.postMessage(next.current)
        next.current = null
      }
      worker.current = w
    }
    const request = { id: ++id.current, project, pieceWall: wallThickness, pieceRim: rimRadius, cavity }
    // Whatever was asked for while one is being made waits its turn, and only the newest of it counts.
    if (running.current) next.current = request
    else {
      running.current = true
      worker.current.postMessage(request)
    }
  }, [project, wallThickness, rimRadius, on, cavity])
  return made
}
