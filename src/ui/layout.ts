import { fitsBed } from '../core/printBed'
import { sideAngle } from '../core/textures'
import type { MeshArrays, MouldResult, PartName, PieceKind } from '../core/types'
import type { ViewMode } from '../state/store'

export const COLORS: Record<PieceKind | 'plaster' | 'shape' | 'paleShape' | 'locking' | 'tooBig', string> = {
  plaster: '#f1ece2',
  board: '#4f8fd6',
  wall: '#7fb2e5',
  clip: '#e0a23a',
  handle: '#c97b2a',
  plug: '#d9534f',
  shape: '#c2410c',
  /** The pot when part of it locks into the plaster, pale so that the red parts show. */
  paleShape: '#e3bfa2',
  locking: '#dc2626',
  tooBig: '#dc2626',
}
/** How far each part is pulled away from the cup in the plaster and assembled views, mm: sides the way they come off. */
function explode(result: MouldResult, name: PartName, by = 40): [number, number, number] {
  if (name === 'foot') return [0, 0, -70]
  const sides = result.parts.filter((p) => p.name.startsWith('side-'))
  const angle = sideAngle(sides.findIndex((p) => p.name === name), sides.length)
  return [by * Math.cos(angle), by * Math.sin(angle), 0]
}
const GAP = 15

export interface Item {
  key: string
  mesh: MeshArrays
  color: string
  opacity: number
  position: [number, number, number]
  what: PieceKind | 'plaster' | 'shape' | 'locking'
}
export interface Layout {
  items: Item[]
  /** What the camera frames (model space, Z up), and a key that changes when it should re-frame. */
  center: [number, number, number]
  size: number
  fitKey: string
}

/** The pot by itself, with whatever locks into the plaster in red. */
function potItems(result: MouldResult, opacity: number, position: [number, number, number]): Item[] {
  return [
    { key: 'cup', mesh: result.shape, color: result.locking ? COLORS.paleShape : COLORS.shape, opacity: result.locking ? 1 : opacity, position, what: 'shape' },
    ...(result.locking ? [{ key: 'locking', mesh: result.locking, color: COLORS.locking, opacity: 1, position, what: 'locking' } satisfies Item] : []),
  ]
}
const heightOf = (m: MeshArrays) => m.positions.reduce((most, v, i) => (i % 3 === 2 ? Math.max(most, v) : most), 0)

/** The plaster view with the plaster taken away, to see the texture. */
export function potOnlyLayout(result: MouldResult): Layout {
  const tall = heightOf(result.shape)
  const wide = result.shape.positions.reduce((most, v, i) => (i % 3 === 0 ? Math.max(most, v) : most), 0) * 2
  return { items: potItems(result, 1, [0, 0, 0]), center: [0, 0, tall / 2], size: Math.max(tall, wide) * 0.95, fitKey: 'pot' }
}

/** Where everything goes in a view. Shared by the 3D view and the help clips. `open` scales how far the parts are pulled apart. */
export function layoutView(result: MouldResult, view: ViewMode, bed = Infinity, open = 1): Layout {
  if (view === 'pieces') {
    // As printed: one of each distinct piece on the bed, with the foot's in a row of their own in front.
    // An air plug is small, so it goes in front of its board, where nothing hides it.
    const plug = result.pieces.find((p) => p.kind === 'plug')
    const inRows = result.pieces.filter((p) => p !== plug)
    const rows = [inRows.filter((p) => !p.name.startsWith('foot-')), inRows.filter((p) => p.name.startsWith('foot-'))].filter((r) => r.length > 0)
    const widths = rows.map((r) => r.reduce((sum, p) => sum + p.size[0] + GAP, -GAP))
    const deepest = Math.max(...result.pieces.map((p) => p.size[1]))
    const placed = rows.flatMap((row, i) => {
      let x = -widths[i] / 2
      return row.map((p) => {
        const at: [number, number, number] = [x + p.size[0] / 2, ((rows.length - 1) / 2 - i) * (deepest + GAP), 0]
        x += p.size[0] + GAP
        return { p, at }
      })
    })
    const board = placed.find(({ p }) => plug && p.name === plug.name.replace('air-plug', 'board'))
    if (plug && board) placed.push({ p: plug, at: [board.at[0], board.at[1] - board.p.size[1] / 2 - GAP - plug.size[1] / 2, 0] })
    return {
      items: placed.map(({ p, at }) => ({ key: p.name, mesh: p.print, color: fitsBed(p.size, bed) ? COLORS[p.kind] : COLORS.tooBig, opacity: 1, position: at, what: p.kind })),
      center: [0, 0, 30],
      size: Math.max(...widths) * 0.75,
      fitKey: `pieces-${result.parts[0].name}`,
    }
  }
  const withPieces = view === 'assembled'
  if (result.parts[0].name === 'one-piece') {
    // Assembled: as poured, board down. Plaster: as used, opening up, with the cup lifted out.
    const [part] = result.parts
    const [boardWidth, boardLength, boardHeight] = result.pieces[0].size
    return {
      items: [
        { key: 'plaster', mesh: withPieces ? part.poured : part.plaster, color: COLORS.plaster, opacity: 1, position: [0, 0, 0], what: 'plaster' },
        ...(withPieces
          ? result.assembly.map((x, i): Item => ({ key: `piece-${i}`, mesh: x.mesh, color: COLORS[x.kind], opacity: x.kind === 'wall' ? 0.35 : 1, position: [0, 0, 0], what: x.kind }))
          : potItems(result, 1, [0, 0, boardHeight * 0.8 * open])),
      ],
      center: [0, 0, boardHeight * (withPieces ? 0.6 : 0.95)],
      size: Math.max(boardWidth, boardLength) * 1.7,
      fitKey: `one-piece-${view}`,
    }
  }
  // Frame on the board: its print size is (width, length, …) and the cup stands in the middle of its length.
  const [boardW, boardL] = result.pieces[0].size
  const cupTop = heightOf(result.shape)
  const items: Item[] = potItems(result, 0.85, [0, 0, 0])
  // Three or four boxes stand further out, or their walls would run into each other.
  const manySides = withPieces && result.parts.length > 3
  const by = manySides ? boardW / 2 + 40 : 40
  for (const p of result.parts) {
    const position = explode(result, p.name, by).map((v) => v * open) as [number, number, number]
    items.push({ key: p.name, mesh: withPieces ? p.poured : p.plaster, color: COLORS.plaster, opacity: 1, position, what: 'plaster' })
    if (withPieces)
      result.assembly.filter((x) => x.side === p.name).forEach((x, i) => items.push({ key: `${p.name}-${i}`, mesh: x.mesh, color: COLORS[x.kind], opacity: x.kind === 'wall' ? 0.35 : 1, position, what: x.kind }))
  }
  return { items, center: [0, 0, cupTop / 2 - 40], size: Math.max(boardW, boardL) * (manySides ? 3.1 : 2.3), fitKey: `cup-${manySides}` }
}
