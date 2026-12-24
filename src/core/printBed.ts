import type { PieceResult } from './types'

/** Printer sizes to check pieces against. A number is a cube that size, mm; an H2D is Bambu Lab's own. */
export const PRINT_BEDS = [180, 220, 256, 300, 350, 'h2d'] as const
export type PrintBed = (typeof PRINT_BEDS)[number]
export const DEFAULT_BED: PrintBed = 256

/** A bed's size, and the parts of it to use, as [from, to] from its front left corner, mm. */
export interface Bed {
  width: number
  depth: number
  height: number
  /** Where pieces are laid out. */
  layout: { x: [number, number]; y: [number, number] }
  /** The most that one piece by itself can cover. */
  most: { x: [number, number]; y: [number, number] }
}
/**
 * An H2D has two nozzles, which each reach 325 of its 350 mm: from the left edge, or from 25 mm in. Pieces are laid out where
 * both do, so it doesn't matter which one prints them, and clear of the strip at the back that it checks for clumps in.
 * From Bambu Studio's own profile. One nozzle reaches 320 mm up, the other 325.
 */
const H2D: Bed = { width: 350, depth: 320, height: 320, layout: { x: [25, 325], y: [0, 310] }, most: { x: [0, 325], y: [0, 320] } }
/** A bed by its name or its size. */
export type BedSize = PrintBed | number
export function bedOf(bed: BedSize): Bed {
  if (bed === 'h2d') return H2D
  const all: [number, number] = [0, bed]
  return { width: bed, depth: bed, height: bed, layout: { x: all, y: all }, most: { x: all, y: all } }
}
export const bedLabel = (bed: BedSize) => (bed === 'h2d' ? 'H2D' : `${bed} mm`)

/** Whether a piece fits as it comes: turned a quarter at most, and not tipped over (its layers matter). */
export function fitsBed([x, y, z]: PieceResult['size'], bed: BedSize): boolean {
  const { height, most } = bedOf(bed)
  const [w, d] = [most.x[1] - most.x[0], most.y[1] - most.y[0]]
  return z <= height && ((x <= w && y <= d) || (y <= w && x <= d))
}

/** The warning for pieces that are too big, or null. */
export function bedWarning(pieces: Pick<PieceResult, 'name' | 'size'>[], bed: BedSize, label: (name: string) => string): string | null {
  const big = pieces.filter((p) => !fitsBed(p.size, bed))
  if (big.length === 0) return null
  return `${big.length === 1 ? 'One piece is' : `${big.length} pieces are`} too big for your printer (${bedLabel(bed)}): ${big.map((p) => label(p.name)).join(', ')}.`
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
  { id: 'h2d', label: 'H2D', bed: 'h2d', preset: { machine: 'Bambu Lab H2D 0.4 nozzle', process: '0.20mm Standard @BBL H2D', filament: 'Generic PLA @BBL H2D' } },
]
export const printersFor = (bed: BedSize) => SLICER_PRINTERS.filter((p) => p.bed === bed)
/** The printer chosen, or the first for this bed size if it doesn't go with it. Undefined when no printer here has such a bed. */
export const printerFor = (id: string, bed: BedSize): SlicerPrinter | undefined => printersFor(bed).find((p) => p.id === id) ?? printersFor(bed)[0]
