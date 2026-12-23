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
