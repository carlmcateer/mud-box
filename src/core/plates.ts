import { bedOf, fitsBed, type BedSize } from './printBed'
import type { PieceResult } from './types'

/**
 * Lays every copy of every piece out on as few print beds as it can. It works on the pieces' real outlines seen from
 * above, on a grid, so a clip can stand inside the U of a wall. Pieces only ever turn about the vertical: their layers matter.
 */
export interface PlacedOnBed {
  /** Which piece, as an index into the list given, and which copy of it (from 0). */
  piece: number
  copy: number
  /** Turned this far about Z, degrees, then moved by (x, y) from the bed's front left corner, mm. */
  turn: number
  x: number
  y: number
}
export interface Plate {
  items: PlacedOnBed[]
  /** Its one piece is bigger than the bed. */
  tooBig: boolean
}

/** Grid size, the space left at the bed's edges, and the least gap between pieces, mm. */
const CELL = 2
export const BED_MARGIN = 4
export const PIECE_GAP = 4
/** Bambu's X1 and P1 printers wipe the nozzle in this corner of their 256 mm bed, so nothing may stand there. */
export const KEEP_CLEAR = { bed: 256, x: 18, y: 28 }
export const keepsClear = (bed: BedSize) => bed === KEEP_CLEAR.bed

interface Footprint {
  w: number
  h: number
  /** 1 where the piece is, and the same grown by the gap (`grow` cells more on every side). */
  solid: Uint8Array
  /** Cells of the grown shape, relative to the solid's corner. */
  grown: [number, number][]
}

/** The cells a mesh covers seen from above, on a grid centred on the middle of its bounding box. */
function cellsOf(p: PieceResult): { w: number; h: number; solid: Uint8Array; centre: [number, number] } {
  const { positions: v, indices } = p.print
  const [lo, hi] = [[Infinity, Infinity], [-Infinity, -Infinity]]
  for (let i = 0; i < v.length; i += 3)
    for (const k of [0, 1]) {
      lo[k] = Math.min(lo[k], v[i + k])
      hi[k] = Math.max(hi[k], v[i + k])
    }
  const centre: [number, number] = [(lo[0] + hi[0]) / 2, (lo[1] + hi[1]) / 2]
  const w = Math.max(1, Math.ceil((hi[0] - lo[0]) / CELL - 1e-6))
  const h = Math.max(1, Math.ceil((hi[1] - lo[1]) / CELL - 1e-6))
  const solid = new Uint8Array(w * h)
  const [ox, oy] = [centre[0] - (w * CELL) / 2, centre[1] - (h * CELL) / 2]
  const at = (i: number, k: 0 | 1) => (v[indices[i] * 3 + k] - (k ? oy : ox)) / CELL
  for (let t = 0; t < indices.length; t += 3) {
    const [ax, ay, bx, by, cx, cy] = [at(t, 0), at(t, 1), at(t + 1, 0), at(t + 1, 1), at(t + 2, 0), at(t + 2, 1)]
    const cell = (n: number, most: number) => Math.min(most - 1, Math.max(0, Math.floor(n)))
    const [x0, x1] = [cell(Math.min(ax, bx, cx), w), cell(Math.max(ax, bx, cx), w)]
    const [y0, y1] = [cell(Math.min(ay, by, cy), h), cell(Math.max(ay, by, cy), h)]
    const wound = (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)
    // A cell is clear of the triangle if it lies wholly outside one of its edges.
    const edges = Math.abs(wound) < 1e-9 ? [] : [[ax, ay, bx, by], [bx, by, cx, cy], [cx, cy, ax, ay]].map(([px, py, qx, qy]) => {
      const s = Math.sign(wound)
      const [nx, ny] = [-(qy - py) * s, (qx - px) * s]
      return [nx, ny, nx * px + ny * py - Math.max(nx, 0) - Math.max(ny, 0)]
    })
    for (let y = y0; y <= y1; y++)
      for (let x = x0; x <= x1; x++) if (!solid[y * w + x] && edges.every(([nx, ny, least]) => nx * x + ny * y >= least)) solid[y * w + x] = 1
  }
  return { w, h, solid, centre }
}

function quarterTurn({ w, h, solid }: { w: number; h: number; solid: Uint8Array }) {
  const turned = new Uint8Array(w * h)
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) turned[x * h + (h - 1 - y)] = solid[y * w + x]
  return { w: h, h: w, solid: turned }
}

function grow({ w, h, solid }: { w: number; h: number; solid: Uint8Array }): Footprint {
  const by = Math.ceil(PIECE_GAP / CELL)
  const grown: [number, number][] = []
  for (let y = -by; y < h + by; y++)
    for (let x = -by; x < w + by; x++) {
      let near = false
      for (let v = Math.max(0, y - by); v <= Math.min(h - 1, y + by) && !near; v++) for (let u = Math.max(0, x - by); u <= Math.min(w - 1, x + by) && !near; u++) near = solid[v * w + u] === 1
      if (near) grown.push([x, y])
    }
  return { w, h, solid, grown }
}

export function packPlates(pieces: PieceResult[], bed: BedSize): Plate[] {
  const { layout, most } = bedOf(bed)
  /** Cells along one side of the area to fill, and where they start. */
  const along = ([from, to]: [number, number]): [number, number] => {
    const cells = Math.floor((to - from - 2 * BED_MARGIN) / CELL + 1e-6)
    return [cells, (from + to - cells * CELL) / 2]
  }
  const [[n, left], [rows, front]] = [along(layout.x), along(layout.y)]
  const shapes = pieces.map((p) => {
    const cells = cellsOf(p)
    const turns = [{ w: cells.w, h: cells.h, solid: cells.solid }]
    for (let i = 0; i < 3; i++) turns.push(quarterTurn(turns[i]))
    return { centre: cells.centre, turns: turns.map(grow) }
  })
  /** Where the mesh's own origin goes when the middle of its outline is at (x, y). */
  const origin = (piece: number, turn: number, x: number, y: number) => {
    const [cx, cy] = shapes[piece].centre
    const [cos, sin] = [[1, 0], [0, 1], [-1, 0], [0, -1]][turn]
    return { turn: turn * 90, x: x - (cos * cx - sin * cy), y: y - (sin * cx + cos * cy) }
  }
  const area = (i: number) => pieces[i].size[0] * pieces[i].size[1]
  const length = (i: number) => Math.max(pieces[i].size[0], pieces[i].size[1])
  interface Open {
    taken: Uint8Array
    cells: { piece: number; copy: number; turn: number; x: number; y: number }[]
    /** Pieces that found no room here, so their other copies won't either. */
    full: Set<number>
  }
  const blocked = (x: number, y: number) => keepsClear(bed) && left + x * CELL < KEEP_CLEAR.x && front + y * CELL < KEEP_CLEAR.y
  const start = (): Open => {
    const taken = new Uint8Array(n * rows)
    for (let y = 0; y < rows; y++) for (let x = 0; x < n; x++) if (blocked(x, y)) taken[y * n + x] = 1
    return { taken, cells: [], full: new Set() }
  }
  /** The place nearest the front of the bed, then nearest the left. */
  const place = (plate: Open, piece: number) => {
    let best: { turn: number; x: number; y: number; far: number } | null = null
    shapes[piece].turns.forEach(({ w, h, grown }, turn) => {
      for (let y = 0; y + h <= rows && (!best || y + h <= best.far); y++)
        for (let x = 0; x + w <= n; x++) {
          if (best && y + h === best.far && x >= best.x) break
          if (grown.some(([u, v]) => x + u >= 0 && x + u < n && y + v >= 0 && y + v < rows && plate.taken[(y + v) * n + x + u])) continue
          best = { turn, x, y, far: y + h }
          break
        }
    })
    return best as { turn: number; x: number; y: number; far: number } | null
  }
  /** Fills beds with the pieces one at a time, those with the most `size` first. Gives up, with null, once it needs `limit` beds. */
  const fill = (size: (piece: number) => number, limit: number) => {
    const open: Open[] = []
    const alone: Plate[] = []
    const order = pieces.map((_, i) => i).sort((a, b) => (size(a) === size(b) ? 0 : size(b) - size(a)))
    for (const piece of order)
      for (let copy = 0; copy < pieces[piece].count; copy++) {
        if (open.length + alone.length >= limit) return null
        let done = false
        for (let i = 0; i <= open.length && !done; i++) {
          const plate = open[i] ?? start()
          if (plate.full.has(piece)) continue
          const spot = place(plate, piece)
          if (!spot) {
            plate.full.add(piece)
            continue
          }
          const { w, h, solid } = shapes[piece].turns[spot.turn]
          for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) if (solid[y * w + x]) plate.taken[(spot.y + y) * n + spot.x + x] = 1
          plate.cells.push({ piece, copy, turn: spot.turn, x: spot.x, y: spot.y })
          if (i === open.length) open.push(plate)
          done = true
        }
        // Too big for the margins: a bed of its own, in the middle.
        if (!done) {
          const [x, y] = pieces[piece].size
          const [w, d] = [most.x[1] - most.x[0], most.y[1] - most.y[0]]
          const turn = (x > w || y > d) && y <= w && x <= d ? 1 : 0
          alone.push({ items: [{ piece, copy, ...origin(piece, turn, (most.x[0] + most.x[1]) / 2, (most.y[0] + most.y[1]) / 2) }], tooBig: !fitsBed(pieces[piece].size, bed) })
        }
      }
    return open.length + alone.length < limit ? { open, alone } : null
  }
  // Which goes first can make a bed's difference, so try a few ways. The first is kept unless another needs fewer beds.
  // The last two start with the biggest piece and then go up from the smallest, which fills the inside of the walls first.
  const thenUp = (size: (i: number) => number) => {
    const biggest = Math.max(...pieces.map((_, i) => size(i)))
    return (i: number) => (size(i) === biggest ? Infinity : -size(i))
  }
  const { open, alone } = [length, thenUp(area), thenUp(length)].reduce(
    (best, size) => fill(size, best.open.length + best.alone.length) ?? best,
    fill(area, Infinity)!,
  )
  return [
    ...open.map(({ cells }): Plate => {
      const span = (from: (c: (typeof cells)[number]) => number, size: (c: (typeof cells)[number]) => number) => [Math.min(...cells.map(from)), Math.max(...cells.map((c) => from(c) + size(c)))]
      const [x0, x1] = span((c) => c.x, (c) => shapes[c.piece].turns[c.turn].w)
      const [y0, y1] = span((c) => c.y, (c) => shapes[c.piece].turns[c.turn].h)
      // Into the middle of the bed, unless that would put something in the corner to keep clear.
      const [dx, dy] = [(n - x0 - x1) / 2, (rows - y0 - y1) / 2]
      const clear = cells.every((c) => !blocked(c.x + dx, c.y + dy))
      return {
        items: cells.map((c) => {
          const { w, h } = shapes[c.piece].turns[c.turn]
          return { piece: c.piece, copy: c.copy, ...origin(c.piece, c.turn, left + (c.x + (clear ? dx : 0) + w / 2) * CELL, front + (c.y + (clear ? dy : 0) + h / 2) * CELL) }
        }),
        tooBig: false,
      }
    }),
    ...alone,
  ]
}

/** Where plate `i` of `count` starts when they are laid out side by side, mm: the way Bambu Studio and OrcaSlicer do it. */
export function plateOrigin(i: number, count: number, bed: BedSize): [number, number] {
  const { width, depth } = bedOf(bed)
  const root = Math.sqrt(count)
  const columns = root > Math.round(root) ? Math.round(root) + 1 : Math.round(root)
  return [(i % columns) * width * 1.2, -Math.floor(i / columns) * depth * 1.2]
}
