import type { Manifold } from 'manifold-3d'
import type { ManifoldApi } from '../geom/manifold'
import { DEFAULT_NAME, LETTERS } from './defaults'
import type { boxWords } from './plaster'

type Point = [number, number]
type Vec3 = [number, number, number]

/**
 * Letters as pen strokes, so that they print cleanly at any size: each is a width and its lines, on a capital 1 high.
 * Capitals, figures and what turns up in names, and the small letters of the units.
 */
const P: Point[] = [[0, 0], [0, 1], [0.42, 1], [0.6, 0.86], [0.6, 0.6], [0.42, 0.46], [0, 0.46]]
const ROUND_O: Point[] = [[0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.15], [0.15, 0]]
const GLYPHS: Record<string, { width: number; lines: Point[][] }> = {
  ' ': { width: 0.1, lines: [] },
  '0': { width: 0.6, lines: [ROUND_O] },
  '1': { width: 0.4, lines: [[[0, 0.78], [0.22, 1], [0.22, 0]], [[0, 0], [0.4, 0]]] },
  '2': { width: 0.6, lines: [[[0, 0.85], [0.15, 1], [0.45, 1], [0.6, 0.85], [0.6, 0.6], [0, 0], [0.6, 0]]] },
  '3': { width: 0.6, lines: [[[0, 0.85], [0.15, 1], [0.45, 1], [0.6, 0.85], [0.6, 0.67], [0.45, 0.53], [0.2, 0.53]], [[0.45, 0.53], [0.6, 0.38], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.15]]] },
  '4': { width: 0.6, lines: [[[0.45, 0], [0.45, 1], [0, 0.3], [0.6, 0.3]]] },
  '5': { width: 0.6, lines: [[[0.55, 1], [0.05, 1], [0.05, 0.58], [0.42, 0.58], [0.6, 0.42], [0.6, 0.15], [0.45, 0], [0.15, 0], [0, 0.12]]] },
  '6': { width: 0.6, lines: [[[0.5, 1], [0.2, 1], [0, 0.78], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.4], [0.45, 0.55], [0, 0.55]]] },
  '7': { width: 0.6, lines: [[[0, 1], [0.6, 1], [0.2, 0]]] },
  '8': { width: 0.6, lines: [[[0.15, 0.53], [0.45, 0.53], [0.58, 0.66], [0.58, 0.87], [0.45, 1], [0.15, 1], [0.02, 0.87], [0.02, 0.66], [0.15, 0.53], [0, 0.38], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.38], [0.45, 0.53]]] },
  '9': { width: 0.6, lines: [[[0.1, 0], [0.4, 0], [0.6, 0.22], [0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.6], [0.15, 0.45], [0.6, 0.45]]] },
  ':': { width: 0, lines: [[[0, 0.15]], [[0, 0.7]]] },
  '.': { width: 0, lines: [[[0, 0]]] },
  '-': { width: 0.4, lines: [[[0, 0.48], [0.4, 0.48]]] },
  '+': { width: 0.5, lines: [[[0, 0.48], [0.5, 0.48]], [[0.25, 0.23], [0.25, 0.73]]] },
  '/': { width: 0.45, lines: [[[0, 0], [0.45, 1]]] },
  '#': { width: 0.64, lines: [[[0.14, 0], [0.24, 1]], [[0.4, 0], [0.5, 1]], [[0, 0.33], [0.6, 0.33]], [[0.04, 0.67], [0.64, 0.67]]] },
  '(': { width: 0.22, lines: [[[0.22, 1], [0, 0.75], [0, 0.25], [0.22, 0]]] },
  ')': { width: 0.22, lines: [[[0, 1], [0.22, 0.75], [0.22, 0.25], [0, 0]]] },
  "'": { width: 0, lines: [[[0, 1], [0, 0.76]]] },
  '!': { width: 0, lines: [[[0, 1], [0, 0.34]], [[0, 0]]] },
  '&': { width: 0.66, lines: [[[0.66, 0], [0.12, 0.7], [0.12, 0.88], [0.24, 1], [0.38, 1], [0.48, 0.88], [0.48, 0.74], [0, 0.32], [0, 0.14], [0.14, 0], [0.36, 0], [0.62, 0.36]]] },
  A: { width: 0.64, lines: [[[0, 0], [0.32, 1], [0.64, 0]], [[0.1, 0.3], [0.54, 0.3]]] },
  B: { width: 0.6, lines: [[[0, 0], [0, 1], [0.4, 1], [0.56, 0.88], [0.56, 0.64], [0.42, 0.53], [0, 0.53]], [[0.42, 0.53], [0.6, 0.4], [0.6, 0.14], [0.42, 0], [0, 0]]] },
  C: { width: 0.6, lines: [[[0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15]]] },
  D: { width: 0.6, lines: [[[0, 0], [0, 1], [0.38, 1], [0.6, 0.78], [0.6, 0.22], [0.38, 0], [0, 0]]] },
  E: { width: 0.55, lines: [[[0.55, 1], [0, 1], [0, 0], [0.55, 0]], [[0, 0.52], [0.45, 0.52]]] },
  F: { width: 0.55, lines: [[[0.55, 1], [0, 1], [0, 0]], [[0, 0.52], [0.45, 0.52]]] },
  G: { width: 0.6, lines: [[[0.6, 0.85], [0.45, 1], [0.15, 1], [0, 0.85], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 0.46], [0.34, 0.46]]] },
  H: { width: 0.6, lines: [[[0, 0], [0, 1]], [[0.6, 0], [0.6, 1]], [[0, 0.52], [0.6, 0.52]]] },
  I: { width: 0, lines: [[[0, 0], [0, 1]]] },
  J: { width: 0.45, lines: [[[0.45, 1], [0.45, 0.15], [0.3, 0], [0.13, 0], [0, 0.14]]] },
  K: { width: 0.6, lines: [[[0, 0], [0, 1]], [[0.58, 1], [0, 0.4]], [[0.2, 0.6], [0.6, 0]]] },
  L: { width: 0.52, lines: [[[0, 1], [0, 0], [0.52, 0]]] },
  M: { width: 0.76, lines: [[[0, 0], [0, 1], [0.38, 0.35], [0.76, 1], [0.76, 0]]] },
  N: { width: 0.62, lines: [[[0, 0], [0, 1], [0.62, 0], [0.62, 1]]] },
  O: { width: 0.6, lines: [ROUND_O] },
  P: { width: 0.6, lines: [P] },
  Q: { width: 0.64, lines: [ROUND_O, [[0.36, 0.26], [0.64, -0.04]]] },
  R: { width: 0.6, lines: [P, [[0.3, 0.46], [0.6, 0]]] },
  S: { width: 0.6, lines: [[[0.6, 0.86], [0.45, 1], [0.15, 1], [0, 0.86], [0, 0.66], [0.15, 0.53], [0.45, 0.47], [0.6, 0.34], [0.6, 0.14], [0.45, 0], [0.15, 0], [0, 0.14]]] },
  T: { width: 0.64, lines: [[[0, 1], [0.64, 1]], [[0.32, 1], [0.32, 0]]] },
  U: { width: 0.6, lines: [[[0, 1], [0, 0.15], [0.15, 0], [0.45, 0], [0.6, 0.15], [0.6, 1]]] },
  V: { width: 0.64, lines: [[[0, 1], [0.32, 0], [0.64, 1]]] },
  W: { width: 0.84, lines: [[[0, 1], [0.21, 0], [0.42, 0.8], [0.63, 0], [0.84, 1]]] },
  X: { width: 0.62, lines: [[[0, 0], [0.62, 1]], [[0, 1], [0.62, 0]]] },
  Y: { width: 0.64, lines: [[[0, 1], [0.32, 0.48], [0.64, 1]], [[0.32, 0.48], [0.32, 0]]] },
  Z: { width: 0.6, lines: [[[0, 1], [0.6, 1], [0, 0], [0.6, 0]]] },
  g: { width: 0.5, lines: [[[0.5, 0.5], [0.36, 0.68], [0.14, 0.68], [0, 0.52], [0, 0.2], [0.14, 0.04], [0.36, 0.04], [0.5, 0.2]], [[0.5, 0.68], [0.5, -0.14], [0.36, -0.28], [0.06, -0.28]]] },
  k: { width: 0.5, lines: [[[0, 0], [0, 1]], [[0.45, 0.68], [0, 0.25]], [[0.17, 0.4], [0.5, 0]]] },
}
/** Between letters, and from one line's foot to the next, in capital heights. */
const BETWEEN = 0.36
const LINE = 1.6
/** How far a g hangs below its line. */
const TAIL = 0.28

/** Every character that can be written. */
export const canWrite = (text: string) => [...text].every((c) => c in GLYPHS)

/**
 * A design's name as it can go on a box: capitals without accents, and no characters there is no letter for. Empty for one
 * that hasn't been named.
 */
export function boxName(name: string): string {
  const plain = name.normalize('NFKD').replace(/[\u2018\u2019]/g, "'").replace(/[_\u2010-\u2015]/g, '-').toUpperCase()
  const known = [...plain].filter((c) => canWrite(c)).join('').replace(/ +/g, ' ').trim()
  return known === DEFAULT_NAME.toUpperCase() || !/[A-Z0-9]/.test(known) ? '' : known
}

const lineWidth = (text: string) => [...text].reduce((x, c) => x + GLYPHS[c].width + BETWEEN, -BETWEEN)
/** The strokes of a line of text, starting at 0 on its foot, in capital heights. */
function strokes(text: string): Point[][] {
  let x = 0
  return [...text].flatMap((c) => {
    const { width, lines } = GLYPHS[c]
    const from = x
    x += width + BETWEEN
    return lines.map((line) => line.map(([u, v]): Point => [from + u, v]))
  })
}

/** Somewhere to write: `width` across and from `low` to `high`, seen from outside. `at` is u to the right of its middle, v up and n out of it. */
export interface Face {
  width: number
  low: number
  high: number
  /** A bent face needs its long strokes cut up to follow it. */
  bent: boolean
  at: (u: number, v: number, n: number) => Vec3
}

export interface Lettering {
  lines: string[]
  /** Height of a capital, mm. */
  size: number
  /** The height of the first line's, which is less if it is a long name. */
  first: number
}

/**
 * The biggest letters that fit, leaving out the ratio, then which part it is, then the design's name, before going below
 * `least`. A long design name is written smaller than the rest, and cut short if that isn't enough. Null if nothing fits.
 */
export function fitLetters({ design, name, amounts, ratio }: ReturnType<typeof boxWords>, width: number, height: number, least = LETTERS.least): Lettering | null {
  const [title, part] = [design ? [design] : [], name ? [name] : []]
  const among = [[...title, ...part, ...amounts, ratio], [...title, ...part, ...amounts], [...title, ...amounts], amounts]
  for (const [i, lines] of among.entries()) {
    // The design's name doesn't hold back the size of the others.
    const titled = design !== '' && i < 3
    const pen = (size: number) => Math.max(LETTERS.stroke, size * LETTERS.weight)
    const size = Math.min(LETTERS.most, (height - LETTERS.stroke) / (1 + LINE * (lines.length - 1) + TAIL + LETTERS.weight), (width - pen(LETTERS.least)) / Math.max(...(titled ? lines.slice(1) : lines).map(lineWidth)))
    if (size < least) continue
    if (!titled) return { lines, size, first: size }
    const across = width - pen(LETTERS.least)
    const first = Math.max(least, Math.min(size, across / lineWidth(design)))
    let short = design
    while (first * lineWidth(short) > across) short = short.slice(0, -1).replace(/[^A-Z0-9!)]+$/, '')
    return { lines: [short, ...lines.slice(1)], size, first }
  }
  return null
}

/**
 * Raised letters on a face, as solids to join to what they are on. They reach a little way into it. The underside of
 * every stroke slopes out at 45° from the face, so a wall that stands as it prints needs no supports.
 */
export function letterSolids(api: ManifoldApi, { lines, size: usual, first }: Lettering, face: Face, keep: <T extends { delete(): void }>(x: T) => T): Manifold[] {
  const { proud, into } = LETTERS
  const drop = (proud + into) * 1.03
  // The corners of the pen, with a flat at its top and bottom.
  const nibFor = (size: number) => {
    const pen = Math.max(LETTERS.stroke, size * LETTERS.weight) / 2
    return Array.from({ length: 8 }, (_, i): Point => [pen * Math.cos(((i + 0.5) * Math.PI) / 4), pen * Math.sin(((i + 0.5) * Math.PI) / 4)])
  }
  const tip = (nib: Point[], [u, v]: Point): Vec3[] => nib.flatMap(([a, b]) => [face.at(u + a, v + b, proud), face.at(u + a, v + b, -into), face.at(u + a, v + b - drop, -into)])
  const across = Math.max(...lines.map((text, i) => lineWidth(text) * (i ? usual : first)))
  const tall = (1 + LINE * (lines.length - 1)) * usual
  const top = (face.low + face.high + tall + TAIL * usual) / 2
  return lines.flatMap((text, i) => {
    const foot = top - usual - i * LINE * usual
    const size = i ? usual : first
    const nib = nibFor(size)
    return strokes(text).flatMap((line) => {
      const points = line.map(([x, y]): Point => [x * size - across / 2, foot + y * size])
      if (points.length === 1) return [keep(api.Manifold.hull(tip(nib, points[0])))]
      return points.slice(1).flatMap((b, k) => {
        const a = points[k]
        const cuts = face.bent ? Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 3)) : 1
        const on = (s: number): Point => [a[0] + ((b[0] - a[0]) * s) / cuts, a[1] + ((b[1] - a[1]) * s) / cuts]
        return Array.from({ length: cuts }, (_, s) => keep(api.Manifold.hull([...tip(nib, on(s)), ...tip(nib, on(s + 1))])))
      })
    })
  })
}
