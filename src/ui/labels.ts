import type { MouldType, PartName } from '../core/types'

const PIECE_LABEL: Record<string, string> = {
  'side-board': 'Side board',
  'side-a-board': 'Side A board',
  'side-b-board': 'Side B board',
  'side-wall': 'Side wall',
  'side-clip-jaw': 'Side clip jaw',
  'side-clip-handle': 'Side clip handle',
  'foot-board': 'Foot board',
  'foot-air-plug': 'Foot air plug',
  'foot-wall': 'Foot wall',
  'foot-clip-jaw': 'Foot clip jaw',
  'foot-clip-handle': 'Foot clip handle',
  'one-piece-board': 'Board',
  'one-piece-air-plug': 'Air plug',
  'one-piece-wall': 'Wall',
  'one-piece-clip-jaw': 'Clip jaw',
  'one-piece-clip-handle': 'Clip handle',
}
export const pieceLabel = (name: string) => PIECE_LABEL[name] ?? name
export const PART_LABEL: Record<PartName, string> = { 'side-a': 'Side A', 'side-b': 'Side B', foot: 'Foot', 'one-piece': 'Whole mould' }

export function sharingNote(mouldType: MouldType, sidesMatch: boolean): string {
  if (mouldType === 'one-piece') return 'Let the plaster dry fully before casting.'
  if (!sidesMatch) return 'The texture makes the two sides different, so each has its own board. They can share walls and clips if you pour one at a time: then print half as many. The foot has its own.'
  return 'The two sides are the same piece, so they can share a board, walls and clips if you pour one at a time: then print half as many. The foot has its own.'
}
