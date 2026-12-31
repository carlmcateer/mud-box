import { Upload } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { openFile } from './files'

/** Full-window drop target for saved designs and shapes from other programs. */
export function DropZone() {
  const [over, setOver] = useState(false)
  const depth = useRef(0)
  useEffect(() => {
    const hasFiles = (e: DragEvent) => Array.from(e.dataTransfer?.types ?? []).includes('Files')
    const on = {
      dragenter: (e: DragEvent) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current++
        setOver(true)
      },
      dragover: (e: DragEvent) => {
        if (hasFiles(e)) e.preventDefault()
      },
      dragleave: () => {
        depth.current = Math.max(0, depth.current - 1)
        if (depth.current === 0) setOver(false)
      },
      drop: (e: DragEvent) => {
        if (!hasFiles(e)) return
        e.preventDefault()
        depth.current = 0
        setOver(false)
        const f = e.dataTransfer?.files?.[0]
        if (f) openFile(f)
      },
    }
    const all = Object.entries(on) as [keyof typeof on, (e: DragEvent) => void][]
    for (const [k, f] of all) window.addEventListener(k, f)
    return () => {
      for (const [k, f] of all) window.removeEventListener(k, f)
    }
  }, [])
  if (!over) return null
  return (
    <div className="pointer-events-none fixed inset-0 z-40 flex items-center justify-center bg-accent/10 p-8 backdrop-blur-[1px]">
      <div className="flex h-full w-full flex-col items-center justify-center gap-3 rounded-3xl border-2 border-dashed border-accent bg-panel/70 text-accent">
        <Upload size={36} />
        <div className="text-lg font-semibold">Drop to open</div>
        <div className="text-sm text-muted">A .mudbox design, or an STL or STEP shape</div>
      </div>
    </div>
  )
}
