import type { PieceResult } from './types'

/** Printer sizes to check pieces against: the bed is square and the height the same. */
export const PRINT_BEDS = [180, 220, 256, 300, 350] as const
export type PrintBed = (typeof PRINT_BEDS)[number]
export const DEFAULT_BED: PrintBed = 256

/** Whether a piece fits as it comes: turned a quarter at most, and not tipped over (its layers matter). */
export const fitsBed = (size: PieceResult['size'], bed: number) => Math.max(...size) <= bed

/** The warning for pieces that are too big, or null. */
export function bedWarning(pieces: Pick<PieceResult, 'name' | 'size'>[], bed: number, label: (name: string) => string): string | null {
  const big = pieces.filter((p) => !fitsBed(p.size, bed))
  if (big.length === 0) return null
  return `${big.length === 1 ? 'One piece is' : `${big.length} pieces are`} too big for your printer (${bed} mm): ${big.map((p) => label(p.name)).join(', ')}.`
}

/** A printer to set a Bambu Studio project up for, by the names of Bambu Studio's own presets, which hold all the settings. */
export interface SlicerPrinter {
  id: string
  label: string
  bed: PrintBed
  preset: { machine: string; process: string; filament: string }
}
export const SLICER_PRINTERS: SlicerPrinter[] = [
  { id: 'a1-mini', label: 'A1 mini', bed: 180, preset: { machine: 'Bambu Lab A1 mini 0.4 nozzle', process: '0.20mm Standard @BBL A1M', filament: 'Generic PLA @BBL A1M' } },
  { id: 'p1s', label: 'P1S', bed: 256, preset: { machine: 'Bambu Lab P1S 0.4 nozzle', process: '0.20mm Standard @BBL X1C', filament: 'Generic PLA' } },
  { id: 'a1', label: 'A1', bed: 256, preset: { machine: 'Bambu Lab A1 0.4 nozzle', process: '0.20mm Standard @BBL A1', filament: 'Generic PLA @BBL A1' } },
  { id: 'p1p', label: 'P1P', bed: 256, preset: { machine: 'Bambu Lab P1P 0.4 nozzle', process: '0.20mm Standard @BBL P1P', filament: 'Bambu PLA Basic @BBL P1P' } },
  { id: 'p2s', label: 'P2S', bed: 256, preset: { machine: 'Bambu Lab P2S 0.4 nozzle', process: '0.20mm Standard @BBL P2S', filament: 'Generic PLA @BBL P2S' } },
  { id: 'x1c', label: 'X1 Carbon', bed: 256, preset: { machine: 'Bambu Lab X1 Carbon 0.4 nozzle', process: '0.20mm Standard @BBL X1C', filament: 'Generic PLA' } },
]
export const printersFor = (bed: number) => SLICER_PRINTERS.filter((p) => p.bed === bed)
/** The printer chosen, or the first for this bed size if it doesn't go with it. Undefined when no printer here has such a bed. */
export const printerFor = (id: string, bed: number): SlicerPrinter | undefined => printersFor(bed).find((p) => p.id === id) ?? printersFor(bed)[0]
