import { capacityOf, FLUID_OUNCE, resizeToHold } from './capacity'
import { curveShape } from './curve'
import { BOX_SIZES, defaultCupHandle, PRESETS } from './defaults'
import { castScale, resizePoints } from './pot'
import { fitsBed, type BedSize } from './printBed'
import { buildProfile } from './profile'
import { catches, holdsOn, restingSeam, STRAIGHT, straightIn } from './seam'
import type { ControlPoint, CupHandle, MouldType, PotDesign, Project } from './types'

/**
 * Things to start from: a kind, then its usual sizes in one or more variations. A size named by what it holds is worked out
 * for the thickness of the clay when it is chosen. Mug, coffee cup, plate, bowl, candle jar and moon jar sizes follow
 * published ones; the rest are our own.
 */
export interface StartSize {
  id: string
  name: string
  /** What it is known by: ml that it holds with room at the top, or mm across or tall, after firing. */
  by: 'capacity' | 'diameter' | 'height'
  value: number
  /** The size in the words people use for it. */
  label: string
  /** Its shape. Only the proportions matter. */
  points: ControlPoint[]
  /** A handle's width and thickness, fired mm. */
  handle?: { width: number; thickness: number }
}
export interface StartVariation {
  name: string
  /** `one-piece` widens all the way up, so any mould will do. `two-part` is too round for a side board to print without supports. */
  suits: 'one-piece' | 'two-part' | 'three-part'
  sizes: StartSize[]
}
export interface StartKind {
  id: string
  name: string
  /** The size you get when you choose the kind. */
  usual: string
  variations: StartVariation[]
}

type Shape = (diameter: number, height: number) => ControlPoint[]
/** A smooth line through points given as (share of the height, share of the diameter). */
const smooth =
  (...at: [up: number, out: number][]): Shape =>
  (d, h) =>
    at.map(([up, out]) => ({ height: up * h, radius: out * d, ...curveShape() }))
/** Straight lines, with the corners between them rounded. */
const lines =
  (corner: number, ...at: [up: number, out: number][]): Shape =>
  (d, h) =>
    at.map(([up, out], i) => ({ height: up * h, radius: out * d, ...(i === 0 || i === at.length - 1 ? curveShape('smooth', { straight: true }) : curveShape('rounded', { straight: true, cornerRadius: corner * d })) }))
/** One of the shapes the app has always had. */
const preset = (name: string): Shape => {
  const { points } = PRESETS.find((p) => p.name === name)!
  const { height, maxRadius } = buildProfile(points)
  return (d, h) => points.map((p) => ({ ...p, height: (p.height * h) / height, radius: (p.radius * d) / (2 * maxRadius) }))
}

const half = (v: number) => {
  const n = Math.round(v * 2) / 2
  return `${Math.floor(n) || ''}${n % 1 ? '½' : ''}` || '0'
}
/** Ounces as people write them, to the nearest half. */
export const ounces = (ml: number) => `${half(ml / FLUID_OUNCE)} oz`
const nearest = (v: number, step: number) => Math.round(v / step) * step
const slug = (...words: string[]) => words.join(' ').toLowerCase().replace(/[^a-z0-9]+/g, '-')

type Sizes = (kind: string, variation: string) => StartSize
/** A size known in ounces. */
const oz = (name: string, value: number, shape: Shape, diameter: number, height: number, handle?: StartSize['handle']): Sizes => (kind, variation) => {
  const ml = value * FLUID_OUNCE
  return { id: slug(kind, variation, name || ounces(ml)), name, by: 'capacity', value: ml, label: `${ounces(ml)} · ${nearest(ml, 5)} ml`, points: shape(diameter, height), handle }
}
/** A size known in millilitres. */
const ml = (name: string, value: number, shape: Shape, diameter: number, height: number): Sizes => (kind, variation) => ({ id: slug(kind, variation, name || `${value} ml`), name, by: 'capacity', value, label: `${value} ml · ${half(nearest(value / FLUID_OUNCE, value > 400 ? 1 : 0.5))} oz`, points: shape(diameter, height) })
const inches = (mm: number) => {
  const quarters = Math.round((mm / 25.4) * 4)
  return `${Math.floor(quarters / 4)}${['', '¼', '½', '¾'][quarters % 4]} in`
}
const across = (name: string, shape: Shape, diameter: number, height: number): Sizes => (kind, variation) => ({ id: slug(kind, variation, name || `${diameter} mm`), name, by: 'diameter', value: diameter, label: `${diameter} mm · ${inches(diameter)}`, points: shape(diameter, height) })
const tall = (name: string, shape: Shape, diameter: number, height: number): Sizes => (kind, variation) => ({ id: slug(kind, variation, name || `${height} mm`), name, by: 'height', value: height, label: `${height} mm · ${inches(height)}`, points: shape(diameter, height) })

const kind = (name: string, usual: string, ...variations: [name: string, suits: StartVariation['suits'], ...sizes: Sizes[]][]): StartKind => ({
  id: slug(name),
  name,
  usual,
  variations: variations.map(([variation, suits, ...sizes]) => ({ name: variation, suits, sizes: sizes.map((s) => s(name, variation)) })),
})

const CYLINDER = lines(0.12, [0, 0.42], [0.08, 0.5], [1, 0.5])
const ROUNDED = preset('Cup')
const WIDE = smooth([0, 0.27], [0.12, 0.365], [0.5, 0.45], [1, 0.5])
const TAPERED = smooth([0, 0.36], [0.5, 0.43], [1, 0.5])
const CURVED = smooth([0, 0.33], [0.18, 0.4], [0.55, 0.455], [1, 0.5])
const BOWL = preset('Bowl')
const SHALLOW = smooth([0, 0.28], [0.14, 0.36], [0.5, 0.44], [1, 0.5])
const COUPE = smooth([0, 0.3], [0.17, 0.375], [0.54, 0.46], [1, 0.5])
const RIMMED = smooth([0, 0.3], [0.52, 0.36], [0.74, 0.41], [1, 0.5])
const FLARED_NECK = preset('Vase')
const SHOULDERED = smooth([0, 0.29], [0.35, 0.42], [0.64, 0.5], [0.88, 0.3], [1, 0.27])
/** As near a ball as a side board can print: from the shoulder up it is a cone, just steep enough to need no supports. */
const MOON = smooth([0, 0.21], [0.105, 0.35], [0.264, 0.453], [0.494, 0.5], [0.724, 0.45], [0.875, 0.35], [1, 0.245])
/** A true ball, cut off level at the foot and the rim. Its height is `FULL_TALL` of its width. */
const [FULL_FOOT, FULL_RIM] = [0.23, 0.245]
const [FOOT_ANGLE, RIM_ANGLE] = [-Math.acos(2 * FULL_FOOT), Math.acos(2 * FULL_RIM)]
const FULL_TALL = (Math.sin(RIM_ANGLE) - Math.sin(FOOT_ANGLE)) / 2
const FULL = smooth(
  ...[FOOT_ANGLE, FOOT_ANGLE * 0.67, FOOT_ANGLE * 0.33, 0, RIM_ANGLE * 0.33, RIM_ANGLE * 0.67, RIM_ANGLE].map((a): [number, number] => [(Math.sin(a) - Math.sin(FOOT_ANGLE)) / 2 / FULL_TALL, Math.cos(a) / 2]),
)
const ball = (name: string, diameter: number) => across(name, FULL, diameter, FULL_TALL * diameter)
const BOTTLE = preset('Bottle')
const FLASK = smooth([0, 0.4], [0.35, 0.5], [0.72, 0.26], [0.88, 0.17], [1, 0.21])
const JAR = smooth([0, 0.4], [0.35, 0.5], [0.7, 0.49], [1, 0.42])
const POT = lines(0.06, [0, 0.33], [0.05, 0.36], [1, 0.5])

const SMALL_HANDLE = { width: 12, thickness: 7 }
const HANDLE = { width: 16, thickness: 9 }
const LARGE_HANDLE = { width: 18, thickness: 10 }
const mugs = (shape: Shape): Sizes[] => [
  oz('Espresso', 3, shape, 60, 62, SMALL_HANDLE),
  oz('Small', 8, shape, 78, 82, HANDLE),
  oz('Standard', 11, shape, 82, 96, HANDLE),
  oz('Medium', 12, shape, 84, 98, HANDLE),
  oz('Large', 15, shape, 86, 115, HANDLE),
  oz('Extra large', 20, shape, 97, 115, LARGE_HANDLE),
]
const coffee = (shape: Shape, tallness: number): Sizes[] =>
  ([['Espresso', 2.5], ['Cortado', 4.5], ['Flat white', 5.5], ['Cappuccino', 6], ['Latte', 8.5]] as const).map(([name, value]) => oz(name, value, shape, 80, 80 * tallness))
const tumblers = (shape: Shape): Sizes[] => [8, 10, 12, 16].map((value) => oz('', value, shape, 80, 104))
const plates = (shape: Shape): Sizes[] => [across('Saucer', shape, 150, 20), across('Side plate', shape, 170, 21), across('Salad plate', shape, 205, 24), across('Dinner plate', shape, 250, 27)]
const vases = (shape: Shape, wide: number): Sizes[] => [tall('Bud', shape, 120 * wide, 120), tall('Medium', shape, 180 * wide, 180), tall('Tall', shape, 240 * wide, 240)]
const candles = (shape: Shape): Sizes[] => [8, 10, 14].map((value) => oz('', value, shape, 80, 90))
const planters = (shape: Shape): Sizes[] => [across('Small', shape, 100, 90), across('Medium', shape, 150, 135), across('Large', shape, 200, 180)]

/** The starting cup's own size, so that a new design shows as something in the lists. */
const starting = tall('Starting cup', ROUNDED, 2 * buildProfile(PRESETS[0].points).maxRadius, 80)

export const START_KINDS: StartKind[] = [
  kind('Mug', 'mug-straight-standard', ['Straight', 'three-part', ...mugs(CYLINDER)], ['Rounded', 'three-part', ...mugs(ROUNDED)]),
  kind('Cup', 'cup-rounded-flat-white', ['Rounded', 'three-part', starting, ...coffee(ROUNDED, 80 / 65)], ['Wide', 'one-piece', ...coffee(WIDE, 0.72)]),
  kind('Tumbler', 'tumbler-tapered-12-oz', ['Tapered', 'one-piece', ...tumblers(TAPERED)], ['Curved', 'one-piece', ...tumblers(CURVED)]),
  kind('Bowl', 'bowl-round-cereal', ['Round', 'one-piece', ml('Rice', 300, BOWL, 124, 60), ml('Cereal', 600, BOWL, 124, 60), ml('Ramen', 1000, BOWL, 124, 60)], ['Shallow', 'one-piece', across('Pasta', SHALLOW, 210, 46), across('Serving', SHALLOW, 240, 60)]),
  kind('Plate', 'plate-coupe-side-plate', ['Coupe', 'one-piece', ...plates(COUPE)], ['Rimmed', 'one-piece', ...plates(RIMMED)]),
  kind('Vase', 'vase-flared-neck-bud', ['Flared neck', 'three-part', ...vases(FLARED_NECK, 77 / 120)], ['Shouldered', 'three-part', ...vases(SHOULDERED, 0.62)], ['Cylinder', 'three-part', ...vases(CYLINDER, 0.42)]),
  kind('Moon jar', 'moon-jar-round-small', ['Round', 'three-part', across('Small', MOON, 120, 121), across('Medium', MOON, 180, 182), across('Large', MOON, 230, 232)], ['Full round', 'two-part', ball('Small', 120), ball('Medium', 160), ball('Large', 200)]),
  kind('Bottle', 'bottle-straight-bud-bottle', ['Straight', 'three-part', tall('Bud bottle', BOTTLE, 60, 140), ml('Carafe', 750, BOTTLE, 60, 140)], ['Flask', 'three-part', ml('Sake flask', 300, FLASK, 80, 145), ml('Large flask', 500, FLASK, 80, 145)]),
  kind('Candle jar', 'candle-jar-straight-10-oz', ['Straight', 'three-part', ...candles(CYLINDER)], ['Rounded', 'three-part', ...candles(JAR)]),
  kind('Planter', 'planter-tapered-small', ['Tapered', 'one-piece', ...planters(POT)], ['Rounded', 'three-part', ...planters(JAR)]),
]

export interface StartChoice {
  kind: StartKind
  variation: StartVariation
  size: StartSize
}
const CHOICES: StartChoice[] = START_KINDS.flatMap((k) => k.variations.flatMap((variation) => variation.sizes.map((size) => ({ kind: k, variation, size }))))
export const startChoice = (id: string): StartChoice | undefined => CHOICES.find((c) => c.size.id === id)

const tidy = (v: number) => Math.round(v * 100) / 100
type Inside = Pick<PotDesign, 'footRing' | 'texture'>
/** The points of a size, for a pot with this foot ring whose clay is `wall` thick, fired mm. */
export function startPoints(size: StartSize, inside: Inside, wall: number): ControlPoint[] {
  const points = size.by === 'capacity' ? resizeToHold({ ...inside, points: size.points }, size.value, wall) : resizePoints(size.points, size.by === 'height' ? { height: size.value } : { diameter: size.value }, true)
  return points.map((p) => ({ ...p, height: tidy(p.height), radius: tidy(p.radius), cornerRadius: p.kind === 'rounded' ? tidy(p.cornerRadius) : curveShape().cornerRadius }))
}

/** The handle a mug of this size starts with. */
export function startHandle({ handle }: StartSize, potHeight: number): CupHandle {
  const d = defaultCupHandle(potHeight)
  const size = () => ({ ...(handle ?? d.middle) })
  // A small mug's stands out a little more than its height would give it, so a finger still goes in.
  const points = handle && handle.width < d.middle.width ? d.points.map((p) => ({ ...p, out: Math.round(p.out * 2.2) / 2 })) : d.points
  return { ...d, enabled: handle !== undefined, points, top: size(), middle: size(), bottom: size() }
}

/** How much bigger the points are than a shape's own, if that is all that differs. */
function scaleOf(points: ControlPoint[], shape: ControlPoint[]): number | null {
  if (points.length !== shape.length) return null
  const k = points[points.length - 1].height / shape[shape.length - 1].height
  const near = (a: number, b: number) => Math.abs(a - b * k) < 0.03
  const same = points.every((p, i) => {
    const q = shape[i]
    return p.kind === q.kind && p.straight === q.straight && !p.handleIn && !p.handleOut && near(p.height, q.height) && near(p.radius, q.radius) && (p.kind !== 'rounded' || near(p.cornerRadius, q.cornerRadius))
  })
  return same ? k : null
}

/** What the lists call this pot, or null for a shape of your own. A size known by what it holds must hold it, within 2%. */
export function startingFrom(pot: PotDesign, wall: number): StartChoice | null {
  const alike = CHOICES.filter((c) => scaleOf(pot.points, c.size.points) !== null)
  if (alike.length === 0) return null
  const { height, maxRadius } = buildProfile(pot.points)
  const { usual } = capacityOf(pot, wall)
  const best = alike
    .map((choice) => {
      const { by, value } = choice.size
      const off = by === 'capacity' ? Math.abs(usual / value - 1) : Math.abs((by === 'height' ? height : 2 * maxRadius) - value)
      return { choice, off, fits: by === 'capacity' ? off < 0.02 : off < 0.05, exact: by !== 'capacity', handle: (choice.size.handle !== undefined) === pot.handle.enabled }
    })
    .filter((x) => x.fits)
    .sort((a, b) => Number(b.handle) - Number(a.handle) || Number(b.exact) - Number(a.exact) || a.off - b.off)[0]
  return best?.choice ?? null
}

/** Whether a two-part mould, split where the pot is widest, lets go of this shape. It is judged at its size in the mould, as the warnings are. */
function splitsAcross(points: ControlPoint[], shrinkagePercent: number): boolean {
  const k = castScale(shrinkagePercent)
  const curve = buildProfile(points).curve.map(([r, z]): [number, number] => [r * k, z * k])
  const seam = restingSeam(curve)
  const straight = straightIn(curve, seam)
  return !holdsOn(catches(curve, seam)) && Math.max(straight.bottom, straight.top) <= STRAIGHT.most
}

/** The kind of mould a variation needs or could use instead of the one in use, or null when it is right already. A handle needs three parts. */
export function betterMould({ variation, size }: StartChoice, { mouldType, shrinkagePercent }: Pick<Project, 'mouldType' | 'shrinkagePercent'>, points: ControlPoint[]): MouldType | null {
  if (size.handle) return mouldType === 'three-part' ? null : 'three-part'
  if (variation.suits !== 'three-part') return mouldType === variation.suits ? null : variation.suits
  return mouldType === 'one-piece' || (mouldType === 'two-part' && !splitsAcross(points, shrinkagePercent)) ? 'three-part' : null
}

/**
 * Whether the pieces for a size will be too big for a printer, without building them: how far the biggest walls, boards
 * and clips reach past the plaster. The finished pieces are still checked (`bedWarning`).
 */
export function tooBigFor(size: StartSize, points: ControlPoint[], { mould: m, mouldType, shrinkagePercent }: Pick<Project, 'mould' | 'mouldType' | 'shrinkagePercent'>, bed: BedSize): boolean {
  const k = castScale(shrinkagePercent)
  const { height, maxRadius, curve } = buildProfile(points)
  const box = BOX_SIZES.find((b) => b.name === m.boxSize)
  const across = Math.max(2 * maxRadius * k + 2 * m.plasterThickness, box?.width ?? 0)
  const deep = height * k + m.galleryHeight + m.plasterThickness
  // A clip's handle reaches the length of the wall's flange and past it, and prints flat.
  const clip = (flange: number) => fitsBed([76, flange + 39, 8], bed)
  if (mouldType === 'one-piece' || mouldType === 'two-part') {
    // Two halves split at the widest place, each with walls like a one-piece mould's.
    const seam = restingSeam(curve) * k
    const half = Math.max(seam + m.plasterThickness, height * k - seam + m.galleryHeight)
    const depth = Math.max(mouldType === 'two-part' ? half : deep, box?.depth ?? 0)
    return !fitsBed([across + 22, across / 2 + 10, depth + 11], bed) || !clip(depth)
  }
  const tall = Math.max(deep, box?.height ?? 0)
  const handle = size.handle && mouldType === 'three-part' && !box ? startHandle(size, height) : null
  const reach = handle ? (Math.max(...handle.points.map((p) => p.out)) + handle.middle.thickness / 2) * k : 0
  // A base is as wide as the sides together, and its walls and clips are like a one-piece mould's.
  const base = m.footStyle === 'seam' ? Math.max((handle ? 0.1 : 1 / 3) * height * k + m.plasterThickness, box?.depth ?? 0) : 0
  if (base > 0 && (!fitsBed([across + reach + 22, across / 2 + 10, base + 11], bed) || !clip(base))) return true
  return !fitsBed([across + reach, across / 2, tall], bed) || !fitsBed([across / 2 + 13, tall + 22, across / 2 + 13], bed) || !clip(across / 2)
}
