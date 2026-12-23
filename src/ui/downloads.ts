import type { MouldResult } from '../core/types'
import { boxFileName, writeBinaryStl } from '../io/stl'

function downloadBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 10_000)
}

/** One STL per box, laid floor-down and centred on the bed. The second file waits a moment so browsers keep both. */
export function downloadBoxStls(result: MouldResult) {
  const now = new Date()
  result.parts.forEach((p, i) => {
    const bytes = writeBinaryStl(p.boxPrint.positions, p.boxPrint.indices)
    setTimeout(() => downloadBlob(new Blob([bytes as BlobPart], { type: 'model/stl' }), boxFileName(p.name, now)), i * 400)
  })
}
