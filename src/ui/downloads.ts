import type { MouldResult } from '../core/types'
import { pieceFileName, writeBinaryStl } from '../io/stl'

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

/**
 * One STL per distinct piece, laid out for printing; the file name says how many to print. Files are spaced out
 * a little so browsers keep them all.
 */
export function downloadPieceStls(result: MouldResult) {
  const now = new Date()
  result.pieces.forEach((p, i) => {
    const bytes = writeBinaryStl(p.print.positions, p.print.indices)
    setTimeout(() => downloadBlob(new Blob([bytes as BlobPart], { type: 'model/stl' }), pieceFileName(p.name, p.count, now)), i * 400)
  })
}
