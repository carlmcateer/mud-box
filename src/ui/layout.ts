import { bedOf, fitsBed, type BedSize } from '../core/printBed'
import { sideAngle } from '../core/textures'
import type { MeshArrays, MouldResult, PartName, PieceKind } from '../core/types'
import { packPlates, plateOrigin } from '../core/plates'
import { labelLines, pieceLabel } from './labels'

/** What `layoutView` can lay out. `plaster` is the opened mould with the pot in it. */
export type LayoutMode = 'plaster' | 'pieces' | 'assembled'

export const COLORS: Record<PieceKind | 'plaster' | 'shape' | 'paleShape' | 'locking' | 'tooBig', string> = {
  plaster: '#f1ece2',
  board: '#4f8fd6',
  wall: '#7fb2e5',
  clip: '#e0a23a',
  handle: '#c97b2a',
  plug: '#d9534f',
  'end-plug': '#5fae8b',
  'well-plug': '#5fae8b',
  'cup-handle': '#9a7fd1',
  label: '#f2c14e',
  'pry-bar': '#d9534f',
  shape: '#c2410c',
  /** The pot when part of it locks into the plaster, pale so that the red parts show. */
  paleShape: '#e3bfa2',
  locking: '#dc2626',
  tooBig: '#dc2626',
}
/** How far each part is pulled away from the cup in the plaster and assembled views, mm: sides the way they come off. */
export function explode(result: MouldResult, name: PartName, by = 40): [number, number, number] {
  if (name === 'foot') return [0, 0, -70]
  // Far enough for the pot to be out of it.
  if (name === 'base') return [0, 0, -(result.seam ?? 0) - 45]
  // Two halves, apart by twice that.
  if (name === 'bottom-half') return [0, 0, -by]
  if (name === 'top-half') return [0, 0, by]
  const sides = result.parts.filter((p) => p.name.startsWith('side-'))
  const angle = sideAngle(sides.findIndex((p) => p.name === name), sides.length)
  return [by * Math.cos(angle), by * Math.sin(angle), 0]
}
const GAP = 15
/** The names on the ground in front of the pieces, mm: the height of a line, about how wide a letter is, the gap to the piece,
 * and the space kept behind the row in front so that its pieces don't hide them. */
export const NAME = { line: 13, letter: 6, gap: 6, behind: 50 }

export interface Item {
  key: string
  mesh: MeshArrays
  color: string
  opacity: number
  position: [number, number, number]
  /** Turned about Z, degrees. */
  turn?: number
  what: PieceKind | 'plaster' | 'shape' | 'locking'
}
export interface Layout {
  items: Item[]
  /** What is written on the ground, and the middle of its top edge. */
  names?: { key: string; lines: string[]; position: [number, number, number] }[]
  /** What the camera frames (model space, Z up), and a key that changes when it should re-frame. */
  center: [number, number, number]
  size: number
  fitKey: string
  /** Where the camera starts, when it isn't the usual corner (see Scene). */
  from?: [number, number, number]
}

/** The pot by itself, with whatever locks into the plaster in red. */
function potItems(result: MouldResult, opacity: number, position: [number, number, number]): Item[] {
  return [
    { key: 'cup', mesh: result.shape, color: result.locking ? COLORS.paleShape : COLORS.shape, opacity: result.locking ? 1 : opacity, position, what: 'shape' },
    ...(result.locking ? [{ key: 'locking', mesh: result.locking, color: COLORS.locking, opacity: 1, position, what: 'locking' } satisfies Item] : []),
  ]
}
/** How big a view has to be to show something this tall from the usual angle. */
const TALL = 0.72
const heightOf = (m: MeshArrays) => m.positions.reduce((most, v, i) => (i % 3 === 2 ? Math.max(most, v) : most), 0)

/** How far it reaches out on the side away from the handle, if it has one. */
const plainReachOf = (m: MeshArrays) => m.positions.reduce((most, v, i) => (i % 3 === 0 ? Math.max(most, -v) : most), 0)
const reachOf = (m: MeshArrays) => m.positions.reduce((most, v, i) => (i % 3 === 0 ? Math.max(most, v) : most), 0)

/** The finished pot by itself, at its fired size: `scale` is fired mm per cast mm. */
export function pieceLayout(piece: MeshArrays, scale: number): Layout {
  const [right, left] = [reachOf(piece) * scale, plainReachOf(piece) * scale]
  const tall = heightOf(piece) * scale
  // A handle makes it wider on one side.
  const [wide, middle] = right > left + 1 ? [right + left, (right - left) / 2] : [right * 2, 0]
  return { items: [{ key: 'pot', mesh: piece, color: COLORS.shape, opacity: 1, position: [0, 0, 0], what: 'shape' }], center: [middle, 0, tall * 0.42], size: Math.max(tall, wide) * 1.08, fitKey: 'pot' }
}

/** Only the plaster parts, opened up. */
export function plasterLayout(result: MouldResult): Layout {
  const layout = layoutView(result, 'plaster')
  return { ...layout, items: layout.items.filter((x) => x.what === 'plaster') }
}

const smooth = (u: number) => (u <= 0 ? 0 : u >= 1 ? 1 : u * u * (3 - 2 * u))

/** Taking the pot out of the mould: its steps, and where everything is at `t`, from 0 (closed) to 1 (apart). */
export interface Release {
  steps: { label: string; from: number; to: number }[]
  at: (t: number) => Item[]
  center: [number, number, number]
  size: number
  fitKey: string
}

/** How low the lowest of some placed meshes is. */
const lowestOf = (items: Pick<Item, 'mesh' | 'position'>[]) => Math.min(...items.map(({ mesh, position }) => mesh.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), Infinity) + position[2]))

/**
 * The order it really comes apart in. An outside foot or a base drops off first and an inset foot last, since the sides hold it.
 * A part that catches on the pot is red all over from the moment it moves; so is the pot in a one-piece mould.
 */
export function releaseLayout(result: MouldResult, piece: MeshArrays | null, footInset: boolean): Release {
  const pot = piece ?? result.shape
  const cup = heightOf(result.shape)
  const catches = (name: PartName) => result.lockedParts.includes(name)
  const potColor = result.locking ? COLORS.paleShape : COLORS.shape
  const patches = (position: Item['position']): Item[] => (result.locking ? [{ key: 'locking', mesh: result.locking, color: COLORS.locking, opacity: 1, position, what: 'locking' }] : [])
  if (result.parts[0].name === 'one-piece') {
    const [block] = result.parts
    const travel = heightOf(block.plaster) + 15
    return {
      steps: [{ label: 'The pot lifts out', from: 0.05, to: 0.95 }],
      at: (t) => {
        const up = smooth((t - 0.05) / 0.9)
        const at: Item['position'] = [0, 0, travel * up]
        return [
          { key: 'one-piece', mesh: block.plaster, color: COLORS.plaster, opacity: 1, position: [0, 0, 0], what: 'plaster' },
          { key: 'cup', mesh: pot, color: catches('one-piece') && up > 0 ? COLORS.locking : potColor, opacity: 1, position: at, what: 'shape' },
          ...patches(at),
        ]
      },
      center: [0, 0, travel * 0.6],
      size: Math.max(travel + cup, 2 * reachOf(block.plaster)) * 0.95,
      fitKey: 'release-one-piece',
    }
  }
  if (result.parts[0].name === 'bottom-half') {
    // The spare clay has been trimmed out of the slip well, or that would hold the top half on.
    const seam = result.seam ?? 0
    const [bottom, top] = result.parts
    const [topOff, potOut] = [cup - seam + 45, seam + 15]
    // It stands on the ground.
    const ground = -bottom.plaster.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), 0)
    const high = ground + heightOf(top.plaster) + topOff + potOut
    const steps = [{ label: 'The top half lifts off', from: 0.05, to: 0.5 }, { label: 'The pot lifts out', from: 0.5, to: 0.95 }]
    return {
      steps,
      at: (t) => {
        const [a, b] = steps.map((s) => smooth((t - s.from) / (s.to - s.from)))
        const at: Item['position'] = [0, 0, ground + potOut * b]
        return [
          { key: bottom.name, mesh: bottom.plaster, color: COLORS.plaster, opacity: 1, position: [0, 0, ground], what: 'plaster' },
          { key: top.name, mesh: top.plaster, color: catches('top-half') && a > 0 ? COLORS.locking : COLORS.plaster, opacity: 1, position: [0, 0, ground + topOff * a + potOut * b], what: 'plaster' },
          { key: 'cup', mesh: pot, color: catches('bottom-half') && b > 0 ? COLORS.locking : potColor, opacity: 1, position: at, what: 'shape' },
          ...patches(at),
        ]
      },
      center: [0, 0, high * 0.42],
      size: Math.max((high + 40) * TALL * 1.1, 2 * reachOf(bottom.plaster)),
      fitKey: 'release-two-part',
    }
  }
  const base = result.parts.some((p) => p.name === 'base')
  const footStep = { label: base ? 'The sides and the pot lift off the base' : 'The foot comes off', from: footInset ? 0.62 : 0.05, to: footInset ? 0.95 : 0.38 }
  const sideStep = { label: 'The sides pull away', from: footInset ? 0.05 : 0.38, to: footInset ? 0.62 : 0.95 }
  const out = plainReachOf(result.shape) + 25
  const half = Math.max(...result.parts.map((p) => reachOf(p.plaster)))
  // The base stays on the ground, and the rest of the mould lifts off it.
  const down = base ? -explode(result, 'base')[2] : 0
  const ground = base ? -lowestOf([{ mesh: result.parts[result.parts.length - 1].plaster, position: [0, 0, 0] }]) : 0
  const upBy = (t: number) => ground + down * smooth((t - footStep.from) / (footStep.to - footStep.from))
  return {
    steps: footInset ? [sideStep, footStep] : [footStep, sideStep],
    at: (t) => [
      { key: 'cup', mesh: pot, color: potColor, opacity: 1, position: [0, 0, base ? upBy(t) : 0], what: 'shape' },
      ...patches([0, 0, base ? upBy(t) : 0]),
      ...result.parts.map((p): Item => {
        const under = p.name === 'foot' || p.name === 'base'
        const step = under ? footStep : sideStep
        const moved = smooth((t - step.from) / (step.to - step.from))
        const [x, y] = explode(result, p.name, out)
        return { key: p.name, mesh: p.plaster, color: catches(p.name) && moved > 0 ? COLORS.locking : COLORS.plaster, opacity: 1, position: under ? [0, 0, base ? ground : -65 * moved] : [x * moved, y * moved, base ? upBy(t) : 0], what: 'plaster' }
      }),
    ],
    center: [0, 0, base ? (ground + down + cup) * 0.5 : cup / 2 - 45],
    size: Math.max(base ? (ground + down + cup + 60) * TALL : 0, (half + out) * 1.85, (Math.max(...result.parts.map((p) => heightOf(p.plaster))) + 95) * TALL),
    fitKey: `release-${result.parts.length}${base ? '-base' : ''}`,
  }
}

/** Every copy of every piece on print beds, side by side as Bambu Studio shows them. */
export function bedsLayout(result: MouldResult, bed: BedSize): Layout & { beds: [number, number][] } {
  const plates = packPlates(result.pieces, bed)
  const origins = plates.map((_, i) => plateOrigin(i, plates.length, bed))
  const { width, depth } = bedOf(bed)
  const right = Math.max(...origins.map(([x]) => x)) + width
  const front = Math.min(...origins.map(([, y]) => y))
  return {
    beds: origins,
    items: plates.flatMap((plate, i) =>
      plate.items.map(({ piece, copy, turn, x, y }): Item => {
        const p = result.pieces[piece]
        return { key: `${p.name}-${copy}`, mesh: p.print, color: fitsBed(p.size, bed) ? COLORS[p.kind] : COLORS.tooBig, opacity: 1, position: [origins[i][0] + x, origins[i][1] + y, 0], turn, what: p.kind }
      }),
    ),
    center: [right / 2, (front + depth) / 2, 20],
    size: Math.max(right, depth - front) * 0.68,
    fitKey: `beds-${bed}-${plates.length}`,
  }
}

/** Where everything goes in a view. Shared by the 3D view and the help clips. `open` scales how far the parts are pulled apart. */
export function layoutView(result: MouldResult, view: LayoutMode, bed: BedSize = Infinity, open = 1): Layout {
  if (view === 'pieces') {
    // As printed: one of each distinct piece, with the foot's in a row of their own in front. Each row's front edges line
    // up, with the names on the ground along them.
    const inFront = (p: { name: string }) => p.name.startsWith('foot-') || p.name.startsWith('top-half-')
    const rows = [result.pieces.filter((p) => !inFront(p)), result.pieces.filter(inFront)].filter((r) => r.length > 0)
    const named = rows.map((row) => row.map((p) => {
      const lines = labelLines(pieceLabel(p.name))
      return { p, lines, wide: Math.max(p.size[0], ...lines.map((l) => l.length * NAME.letter)) }
    }))
    const widths = named.map((r) => r.reduce((sum, { wide }) => sum + wide + GAP, -GAP))
    const deep = rows.map((r) => Math.max(...r.map((p) => p.size[1])))
    const pitch = deep[deep.length - 1] + NAME.behind + NAME.gap + 2 * NAME.line
    const placed = named.flatMap((row, i) => {
      let x = -widths[i] / 2
      const front = (rows.length - 1 - i) * pitch
      return row.map(({ p, lines, wide }) => {
        const middle = x + wide / 2
        x += wide + GAP
        return { p, at: [middle, front + p.size[1] / 2, 0] as [number, number, number], name: { key: p.name, lines, position: [middle, front - NAME.gap, 0] as [number, number, number] } }
      })
    })
    const back = (rows.length - 1) * pitch + deep[0]
    return {
      items: placed.map(({ p, at }) => ({ key: p.name, mesh: p.print, color: fitsBed(p.size, bed) ? COLORS[p.kind] : COLORS.tooBig, opacity: 1, position: at, what: p.kind })),
      names: placed.map(({ name }) => name),
      center: [0, back / 2 - NAME.line, 20],
      size: Math.max(...widths) * 0.62,
      // From nearly straight in front, so that the names read easily.
      from: [0.24, 0.66, 0.95],
      fitKey: `pieces-${result.parts[0].name}-${result.pieces.length}`,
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
      size: Math.max(Math.max(boardWidth, boardLength) * 1.7, boardHeight * (withPieces ? 1.9 : 2.8) * TALL),
      fitKey: `one-piece-${view}`,
    }
  }
  if (result.parts[0].name === 'bottom-half') {
    // One above the other, with the pot between them, and as far apart as it takes to see it.
    const [bottom, top] = result.parts
    const cup = heightOf(result.shape)
    const by = (withPieces ? 45 : cup * 0.55 + 10) * open
    const items: Item[] = potItems(result, 0.85, [0, 0, 0])
    if (withPieces) items.length = 0
    for (const p of [bottom, top]) {
      const position = explode(result, p.name, by)
      items.push({ key: p.name, mesh: withPieces ? p.poured : p.plaster, color: COLORS.plaster, opacity: 1, position, what: 'plaster' })
      if (withPieces) result.assembly.filter((x) => x.side === p.name).forEach((x, i) => items.push({ key: `${p.name}-${i}`, mesh: x.mesh, color: COLORS[x.kind], opacity: x.kind === 'wall' ? 0.35 : 1, position, what: x.kind }))
    }
    const wide = 2 * reachOf(bottom.poured)
    const [low, high] = [result.parts.reduce((least, p) => p.plaster.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), least), 0) - by, heightOf(top.poured) + by]
    // Standing on the ground, not half under it.
    const ground = -Math.min(...items.map((x) => x.mesh.positions.reduce((m, v, i) => (i % 3 === 2 ? Math.min(m, v) : m), Infinity) + x.position[2]), low)
    return { items: items.map((x) => ({ ...x, position: [x.position[0], x.position[1], x.position[2] + ground] })), center: [0, 0, ground + (low + high) / 2], size: Math.max(wide * (withPieces ? 1.9 : 1.5), (high - low + 30) * TALL * 1.25), fitKey: `two-part-${view}` }
  }
  // Frame on the board: its print size is (width, length, …) and the cup stands in the middle of its length.
  const [boardW, boardL, boardH] = result.pieces[0].size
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
  if (result.parts.some((p) => p.name === 'base')) {
    // It stands on the ground: a base is too big to leave half under it.
    const [low, high] = [lowestOf(items), Math.max(...items.map((x) => heightOf(x.mesh) + x.position[2]))]
    const raised = items.map((x): Item => ({ ...x, position: [x.position[0], x.position[1], x.position[2] - low] }))
    return { items: raised, center: [0, 0, (high - low) * 0.45], size: Math.max(Math.max(boardW, boardL) * (manySides ? 3.1 : 2.3), (high - low + 30) * TALL * 1.2), fitKey: `cup-${manySides}-base` }
  }
  return { items, center: [0, 0, cupTop / 2 - 40], size: Math.max(Math.max(boardW, boardL) * (manySides ? 3.1 : 2.3), (boardH + 150) * TALL), fitKey: `cup-${manySides}` }
}
