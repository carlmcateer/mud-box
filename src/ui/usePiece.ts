import { prototypeMesh } from '../core/piece'
import { useEffect, useRef, useState } from 'react'
import type { MeshArrays, Project } from '../core/types'

const newWorker = () => new Worker(new URL('../workers/mould.worker.ts', import.meta.url), { type: 'module' })

/** Makes the finished pot once, at its fired size, to print in plastic. */
export function makePrototype(project: Project, wallThickness: number, rimRadius: number): Promise<MeshArrays> {
  return new Promise<MeshArrays>((resolve, reject) => {
    const w = newWorker()
    const done = () => w.terminate()
    w.onmessage = (e: MessageEvent<{ piece?: MeshArrays; error?: string }>) => {
      done()
      if (e.data.piece) resolve(prototypeMesh(e.data.piece, project))
      else reject(new Error(e.data.error ?? 'nothing came back'))
    }
    w.onerror = (e) => {
      done()
      reject(new Error(e.message))
    }
    w.postMessage({ id: 1, project, pieceWall: wallThickness, pieceRim: rimRadius })
  })
}

/**
 * The hollow pot for the preview, made in a worker of its own while `on`. Null until the first one is ready. Given a
 * mould's `cavity`, it comes with the slip that fills the rest of it.
 */
export function usePiece(project: Project, wallThickness: number, rimRadius: number, on: boolean, cavity?: MeshArrays): { piece: MeshArrays | null; slip: MeshArrays | null } {
  const [made, setMade] = useState<{ piece: MeshArrays | null; slip: MeshArrays | null }>({ piece: null, slip: null })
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
      w.onmessage = (e: MessageEvent<{ piece?: MeshArrays; slip?: MeshArrays | null }>) => {
        if (e.data.piece) setMade({ piece: e.data.piece, slip: e.data.slip ?? null })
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
