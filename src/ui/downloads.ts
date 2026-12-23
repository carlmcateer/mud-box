import { strToU8, zipSync } from 'fflate'
import type { MouldResult, PieceResult, Project } from '../core/types'
import { serializeSession, sessionFileName, safeName } from '../io/session'
import { packPlates } from '../core/plates'
import { printerFor, type PrintBed } from '../core/printBed'
import { write3mf } from '../io/threemf'
import { makePrototype } from './usePiece'
import { fileStamp, pieceFileName, writeBinaryStl } from '../io/stl'
import { pieceLabel, PART_LABEL, sharingNote } from './labels'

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

export function downloadSession(project: Project) {
  downloadBlob(new Blob([serializeSession(project)], { type: 'application/json' }), sessionFileName(project))
}

export function downloadPiece(p: PieceResult) {
  downloadBlob(new Blob([writeBinaryStl(p.print.positions, p.print.indices) as BlobPart], { type: 'model/stl' }), pieceFileName(p.name, p.count))
}

/** The print list that goes in the zip. */
export function printList(project: Project, result: MouldResult): string {
  return [
    `${project.name || 'Untitled mould'}: what to print`,
    '',
    ...(project.shrinkagePercent > 0 ? [`Made bigger for ${project.shrinkagePercent}% clay shrinkage.`, ''] : []),
    ...result.pieces.map((p) => `${p.count} x ${pieceLabel(p.name)}: ${p.size.map((n) => n.toFixed(0)).join(' x ')} mm`),
    '',
    'Print every piece the way up it comes in its file, without supports.',
    sharingNote(project.mouldType, result.sidesMatch),
    '',
    'Plaster to pour (mix a little more):',
    ...result.parts.map((p) => `${PART_LABEL[p.name]}: ${(p.pouredVolume / 1000).toFixed(0)} cm3`),
    '',
    'Before pouring, coat every face the plaster touches with mould release.',
    ...(result.warnings.length ? ['', 'Warnings:', ...result.warnings] : []),
    '',
  ].join('\r\n')
}

/** Everything for a mould in one zip: an STL per distinct piece (its name says how many), the print list and the design. */
export function mouldZip(project: Project, result: MouldResult, now = new Date()): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const p of result.pieces) files[pieceFileName(p.name, p.count, now)] = writeBinaryStl(p.print.positions, p.print.indices)
  files['print-list.txt'] = strToU8(printList(project, result))
  files[sessionFileName(project, now)] = strToU8(serializeSession(project))
  return zipSync(files, { level: 6 })
}

export function downloadEverything(project: Project, result: MouldResult) {
  const now = new Date()
  downloadBlob(new Blob([mouldZip(project, result, now) as BlobPart], { type: 'application/zip' }), `mudbox_${safeName(project.name)}_${fileStamp(now)}.zip`)
}

/** All the pieces on build plates, as a Bambu Studio project. */
export function downloadPlates(project: Project, result: MouldResult, bed: PrintBed, printer: string) {
  const setUpFor = printerFor(printer, bed)
  if (!setUpFor) return
  const file = write3mf({ title: project.name || 'Untitled mould', pieces: result.pieces, plates: packPlates(result.pieces, bed), bed, printer: setUpFor, label: pieceLabel })
  downloadBlob(new Blob([file as BlobPart], { type: 'model/3mf' }), `mudbox_${safeName(project.name)}_${fileStamp(new Date())}.3mf`)
}

/** The finished pot itself, at its fired size, to print in plastic. */
export async function downloadPrototype(project: Project, wallThickness: number, rimRadius: number) {
  const { positions, indices } = await makePrototype(project, wallThickness, rimRadius)
  downloadBlob(new Blob([writeBinaryStl(positions, indices) as BlobPart], { type: 'model/stl' }), pieceFileName('prototype', 1))
}
