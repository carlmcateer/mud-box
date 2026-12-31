import { followKind, sideCount } from './defaults'
import { castPot, castScale, firedOutline, restOf, seamOf } from './pot'
import { costOf, facesOf, judge, type Faces, type Split } from './release'
import { clampSeam } from './seam'
import type { FootStyle, MouldType, Project } from './types'

/** Whether a kind of mould suits a pot. `no-handle` is one that has to leave a drawn cup's handle out. */
export type Verdict = 'works' | 'may-stick' | 'locks' | 'no-handle'

export interface MouldOption {
  mouldType: MouldType
  /** With sides on a base, in place of a small foot. */
  base: boolean
  verdict: Verdict
  /** Why, in a sentence. */
  reason: string
  /** What to set for it: how far an imported pot is turned, and where the seam goes (fired mm, or null to follow the shape). */
  turnDegrees: number
  seamHeight: number | null
  /** mm² that hold on. */
  trapped: number
}
export interface Suggestion {
  /** Every kind, the simplest first. */
  options: MouldOption[]
  /** Which of them to use. */
  best: number
}

/** Simplest first: fewer parts, then fewer different ones. */
const KINDS: { mouldType: MouldType; base: boolean }[] = [
  { mouldType: 'one-piece', base: false },
  { mouldType: 'two-part', base: false },
  { mouldType: 'three-part', base: false },
  { mouldType: 'three-part', base: true },
  { mouldType: 'four-part', base: false },
  { mouldType: 'five-part', base: false },
]
const COUNT: Record<number, string> = { 2: 'Both', 3: 'All three', 4: 'All four' }
/** Directions this far apart are tried first, degrees, and then closer round the best of them. */
const STEPS = [2, 0.4, 0.1]
/** A drawn one-piece pot warns about any straight place at all. */
const DRAWN_STRAIGHT = 1

const footFor = ({ mould }: Project, base: boolean): FootStyle => (base ? 'seam' : mould.footStyle === 'seam' ? 'inset' : mould.footStyle)

/** The design as another kind of mould, with what follows from that. */
export function asKind(project: Project, { mouldType, base }: Pick<MouldOption, 'mouldType' | 'base'>): Project {
  const footStyle = footFor(project, base)
  const { mould, fades } = followKind(project, mouldType, footStyle)
  return { ...project, mouldType, mould: { ...project.mould, ...mould, footStyle }, pot: { ...project.pot, texture: { ...project.pot.texture, ...fades } } }
}

/** Which way to turn the pot so that a mould with sides holds on least: 0 to just under one side's share, or more to put a handle on the right. */
function bestTurn(faces: Faces, split: Split, handle: number | null): number {
  // Turning the pot one way is turning the sides the other.
  const cost = (turn: number) => costOf(faces, { ...split, turn: -turn })
  const share = 360 / split.sides
  let [best, least] = [0, cost(0)]
  // What is already as good is left alone.
  const consider = (turn: number) => {
    const c = cost(turn)
    if (c < least - 1) [best, least] = [turn, c]
  }
  if (handle !== null) consider((((-handle * 180) / Math.PI) % 360 + 360) % 360)
  const start = best
  STEPS.forEach((step, i) => {
    const around = best
    const reach = i === 0 ? share : STEPS[i - 1]
    for (let d = i === 0 ? step : -reach; d < reach; d += step) consider(i === 0 ? (start + d) % 360 : around + d)
  })
  // Of the ways round that are the same to the mould, the one with the handle nearest the right.
  if (handle !== null) {
    const off = (turn: number) => Math.abs(Math.atan2(Math.sin(handle + (turn * Math.PI) / 180), Math.cos(handle + (turn * Math.PI) / 180)))
    best = Array.from({ length: split.sides }, (_, i) => best + i * share).reduce((a, b) => (off(b) < off(a) - 1e-6 ? b : a))
  }
  return Math.round((((best % 360) + 360) % 360) * 10) / 10
}

/** The level seam that holds on least, cast mm. The resting place wins unless another is better. */
function bestSeam(faces: Faces, split: Split, rest: number, most: number): number {
  let [best, least] = [rest, costOf(faces, { ...split, seam: rest })]
  const steps = 40
  for (let i = 0; i <= steps; i++) {
    const seam = clampSeam((faces.height * i) / steps, faces.height, most)
    const c = costOf(faces, { ...split, seam })
    if (c < least - 1) [best, least] = [seam, c]
  }
  return best
}

/** Works out how every kind of mould suits the pot, and which is the simplest that lets it go. A drawn pot is judged as it stands. */
export function suggestMould(project: Project): Suggestion {
  const { imported } = project
  const isImport = project.potSource === 'import' && imported !== null
  const k = castScale(project.shrinkagePercent)
  /** An imported pot is measured once, as it was in its file, and the mould is turned round it. */
  const still = isImport ? castPot({ ...project, mouldType: 'one-piece', imported: { ...imported, turnDegrees: 0 } }) : null
  const [shared, handle] = still ? [facesOf(still.wall), still.wall.body?.handle ?? null] : [null, null]
  const handled = isImport ? handle !== null : project.potSource === 'profile' && project.pot.handle.enabled
  const height = firedOutline(project).height

  const options = KINDS.map((kind): MouldOption => {
    const design = { ...asKind(project, kind), seamHeight: null }
    const sides = sideCount(kind.mouldType)
    const faces = shared ?? facesOf(castPot(design, 0.5).wall)
    const level = kind.mouldType === 'two-part' || kind.base
    const split: Split = { sides }
    let seamHeight: number | null = null
    if (level) {
      const rest = restOf(design)
      // A pot from a file isn't always caught where its outline is.
      const seam = isImport && !kind.base ? bestSeam(faces, split, rest * k, Infinity) : rest * k
      seamHeight = Math.abs(seam / k - rest) < 0.05 ? null : Math.round((seam / k) * 10) / 10
      split.seam = (seamHeight === null ? seamOf(design) : seamHeight) * k
    }
    const turnDegrees = isImport ? (sides > 0 ? bestTurn(faces, split, handle) : imported.turnDegrees) : 0
    if (isImport && sides > 0) split.turn = -turnDegrees
    const { traps, mayStick, straight } = judge(faces, split, isImport ? undefined : DRAWN_STRAIGHT)
    const trapped = traps.reduce((sum, t) => sum + t.area, 0)
    const at = { ...kind, turnDegrees, seamHeight, trapped }
    if (!isImport && handled && kind.mouldType !== 'three-part') return { ...at, verdict: 'no-handle', reason: 'It can’t include the handle.' }
    if (traps.length > 0) {
      const [low, high] = [traps[0].from / k, traps[0].to / k].map((z) => Math.round(z))
      const where = high - low < 2 ? `at ${high} mm up` : low <= 1 && high >= height - 1 ? 'all the way up' : `from ${low} to ${high} mm up`
      return { ...at, verdict: 'locks', reason: `It holds on to the pot ${where}${traps.length > 1 ? `, and in ${traps.length - 1} other place${traps.length > 2 ? 's' : ''}` : ''}.` }
    }
    if (mayStick) return { ...at, verdict: 'may-stick', reason: sides > 0 && !level ? 'A flat side runs straight along the way it pulls off.' : `The pot is nearly straight for ${Math.max(1, Math.round(straight / k))} mm.` }
    const reason =
      kind.mouldType === 'one-piece' ? 'The pot widens all the way up, so it lifts straight out.'
      : kind.mouldType === 'two-part' ? `The pot gets narrower both ways from ${Math.round(split.seam! / k)} mm up.`
      : `${COUNT[sides]} sides pull straight off${handled ? ', and the handle lies on the seam' : ''}${kind.base ? ', and the base lifts off' : ''}.`
    return { ...at, verdict: 'works', reason }
  })
  const first = options.findIndex((o) => o.verdict === 'works')
  if (first >= 0) return { options, best: first }
  // Sticking can be coaxed. Locking can't, so take whatever holds on to least.
  const sticks = options.findIndex((o) => o.verdict === 'may-stick')
  const least = options.reduce((best, o, i) => (o.verdict === 'locks' && (options[best].verdict !== 'locks' || o.trapped < options[best].trapped - 1) ? i : best), 0)
  return { options, best: sticks >= 0 ? sticks : least }
}

/** The design with one of the options in place. */
export function withOption(project: Project, option: MouldOption): Project {
  const next = asKind(project, option)
  return { ...next, seamHeight: option.seamHeight, imported: next.imported && project.potSource === 'import' ? { ...next.imported, turnDegrees: option.turnDegrees } : next.imported }
}

/** Whether a level seam has been moved from where an option has it. */
const seamMoved = (project: Project, option: MouldOption) =>
  (project.mouldType === 'two-part' || option.base) && project.seamHeight !== null && Math.abs(project.seamHeight - (option.seamHeight ?? -1)) > 0.05

/** Whether an imported pot's seams run somewhere else than an option has them. */
function turnedAway(project: Project, option: MouldOption): boolean {
  const sides = sideCount(project.mouldType)
  if (project.potSource !== 'import' || sides === 0) return false
  const off = Math.abs((project.imported?.turnDegrees ?? 0) - option.turnDegrees) % (360 / sides)
  return Math.min(off, 360 / sides - off) >= 0.2
}

/** What has to change before an option's verdict is true of the design, if it is the kind in use. */
export function beforeOption(project: Project, option: MouldOption): string | null {
  if (project.mouldType !== option.mouldType) return null
  if (seamMoved(project, option)) return `With the seam ${option.seamHeight === null ? 'where it follows the shape' : `at ${option.seamHeight} mm`}`
  return turnedAway(project, option) ? `With the pot turned to ${Math.round(option.turnDegrees)}°` : null
}

/** Whether the design is already what an option says. */
export function isOption(project: Project, option: MouldOption): boolean {
  if (project.mouldType !== option.mouldType || (sideCount(project.mouldType) > 0 && (project.mould.footStyle === 'seam') !== option.base)) return false
  return !seamMoved(project, option) && !turnedAway(project, option)
}
