import { strToU8, zipSync } from 'fflate'
import { formatRatio, formatWeight, mixes } from '../core/plaster'
import type { MouldResult, PieceResult, Project } from '../core/types'
import { serializeSession, sessionFileName, safeName } from '../io/session'
import { packPlates } from '../core/plates'
import { printerFor, type PrintBed } from '../core/printBed'
import { write3mf } from '../io/threemf'
import { makePrototype } from './usePiece'
import { fileStamp, pieceFileName, writeBinaryStl } from '../io/stl'
import { pieceLabel, PART_LABEL, sharingNote } from './labels'

export function downloadBlob(blob: Blob, filename: string) {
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
  const { each, total } = mixes(result.parts, project.plaster)
  const weigh = (m: { plaster: number; water: number }) => `${formatWeight(m.plaster, project.plaster.units)} plaster, ${formatWeight(m.water, project.plaster.units)} water`
  return [
    `${project.name || 'Untitled mould'}: what to print`,
    '',
    ...(project.shrinkagePercent > 0 ? [`Made bigger for ${project.shrinkagePercent}% clay shrinkage.`, ''] : []),
    ...result.pieces.map((p) => `${p.count} x ${pieceLabel(p.name)}: ${p.size.map((n) => n.toFixed(0)).join(' x ')} mm`),
    '',
    'Print every piece the way up it comes in its file, without supports.',
    sharingNote(project.mouldType, result.sidesMatch),
    '',
    `Plaster and water, at ${formatRatio(project.plaster.waterRatio)} water to plaster by weight, with ${project.plaster.extraPercent}% extra:`,
    ...each.map(({ part, mix }) => `${PART_LABEL[part.name]}: ${weigh(mix)}`),
    ...(each.length > 1 ? [`Total: ${weigh(total)}`] : []),
    '',
    'Before pouring, coat every face the plaster touches with mould release.',
    ...(result.warnings.length ? ['', 'Warnings:', ...result.warnings] : []),
    '',
  ].join('\r\n')
}

/** Everything for a mould in one zip: an STL per distinct piece (its name says how many), the print list, the design and the guide. */
export function mouldZip(project: Project, result: MouldResult, now = new Date(), guide?: Uint8Array): Uint8Array {
  const files: Record<string, Uint8Array> = {}
  for (const p of result.pieces) files[pieceFileName(p.name, p.count, now)] = writeBinaryStl(p.print.positions, p.print.indices)
  files['print-list.txt'] = strToU8(printList(project, result))
  if (guide) files['guide.pdf'] = guide
  files[sessionFileName(project, now)] = strToU8(serializeSession(project))
  return zipSync(files, { level: 6 })
}

/** The guide as a PDF, with pictures of this mould. Everything it needs is only fetched now. */
async function makePdf(project: Project, result: MouldResult, wall: number, rim: number, now: Date): Promise<Uint8Array> {
  const [{ makeGuide }, pictures] = await Promise.all([
    import('../io/guide'),
    // Without 3D graphics it still has all its words.
    import('./guidePictures').then((m) => m.guidePictures(project, result, wall, rim)).catch(() => ({})),
  ])
  return makeGuide(project, result, pictures, now)
}

export interface Guide {
  pdf: Blob
  name: string
}
export async function guideFor(project: Project, result: MouldResult, wall: number, rim: number): Promise<Guide> {
  const now = new Date()
  const pdf = await makePdf(project, result, wall, rim, now)
  return { pdf: new Blob([pdf as BlobPart], { type: 'application/pdf' }), name: `mudbox_${safeName(project.name)}_guide_${fileStamp(now)}.pdf` }
}
export const downloadGuide = (guide: Guide) => downloadBlob(guide.pdf, guide.name)

export async function downloadEverything(project: Project, result: MouldResult, wall: number, rim: number) {
  const now = new Date()
  // The pieces matter most, so they don't wait on a guide that can't be made.
  const guide = await makePdf(project, result, wall, rim, now).catch(() => undefined)
  downloadBlob(new Blob([mouldZip(project, result, now, guide) as BlobPart], { type: 'application/zip' }), `mudbox_${safeName(project.name)}_${fileStamp(now)}.zip`)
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
