import { sideCount } from '../core/defaults'
import type { MouldResult, MouldType, PartName } from '../core/types'

const PIECE_LABEL: Record<string, string> = {
  'side-board': 'Side board',
  'side-a-board': 'Side A board',
  'side-b-board': 'Side B board',
  'side-c-board': 'Side C board',
  'side-d-board': 'Side D board',
  'side-foot-plug': 'End plug, foot end',
  'side-rim-plug': 'End plug, rim end',
  'side-a-handle': 'Side A half handle',
  'side-b-handle': 'Side B half handle',
  'side-wall': 'Side wall',
  'side-handle-wall': 'Side wall, handle side',
  'side-label': 'Side label',
  'side-clip-jaw': 'Side clip jaw',
  'side-clip-handle': 'Side clip handle',
  'foot-board': 'Foot board',
  'foot-air-plug': 'Foot air plug',
  'foot-wall': 'Foot wall',
  'foot-label': 'Foot label',
  'foot-clip-jaw': 'Foot clip jaw',
  'foot-clip-handle': 'Foot clip handle',
  'one-piece-board': 'Board',
  'one-piece-air-plug': 'Air plug',
  'one-piece-wall': 'Wall',
  'one-piece-label': 'Label',
  'one-piece-clip-jaw': 'Clip jaw',
  'one-piece-clip-handle': 'Clip handle',
  'bottom-half-board': 'Bottom board',
  'bottom-half-air-plug': 'Bottom air plug',
  'bottom-half-wall': 'Bottom wall',
  'bottom-half-label': 'Bottom label',
  'bottom-half-clip-jaw': 'Bottom clip jaw',
  'bottom-half-clip-handle': 'Bottom clip handle',
  'top-half-board': 'Top board',
  'top-half-well-plug': 'Top reservoir plug',
  'top-half-wall': 'Top wall',
  'top-half-label': 'Top label',
  'top-half-clip-jaw': 'Top clip jaw',
  'top-half-clip-handle': 'Top clip handle',
  'half-wall': 'Wall',
  'half-clip-jaw': 'Clip jaw',
  'half-clip-handle': 'Clip handle',
}
export const pieceLabel = (name: string) => PIECE_LABEL[name] ?? name
/** A piece's name on one or two lines, split where the longer line is shortest, so that names side by side don't run together. */
export function labelLines(label: string): string[] {
  const words = label.split(' ')
  const splits = words.slice(1).map((_, i) => [words.slice(0, i + 1).join(' '), words.slice(i + 1).join(' ')])
  const longest = (lines: string[]) => Math.max(...lines.map((l) => l.length))
  return splits.reduce((best, lines) => (longest(lines) < longest(best) ? lines : best), [label])
}
export const PART_LABEL: Record<PartName, string> = { 'side-a': 'Side A', 'side-b': 'Side B', 'side-c': 'Side C', 'side-d': 'Side D', foot: 'Foot', 'one-piece': 'Whole mould', 'bottom-half': 'Bottom half', 'top-half': 'Top half' }

export function sharingNote(mouldType: MouldType, { sidesMatch, handled }: Pick<MouldResult, 'sidesMatch' | 'handled'>): string {
  if (mouldType === 'one-piece') return 'Let the plaster dry fully before casting.'
  if (mouldType === 'two-part') return 'The two halves have their own boards. In a fixed box size they can share walls and clips if you pour one at a time: then print half as many.'
  const sides = sideCount(mouldType)
  const [count, fewer] = [['two', 'half as many'], ['three', 'a third as many'], ['four', 'a quarter as many']][sides - 2]
  if (!sidesMatch) return `${handled ? 'The handle' : 'The texture'} makes the ${count} sides different, so each has its own board. They can share walls and clips if you pour one at a time: then print ${fewer}. The foot has its own.`
  return `The ${count} sides are the same piece, so they can share a board, walls and clips if you pour one at a time: then print ${fewer}. The foot has its own.`
}
