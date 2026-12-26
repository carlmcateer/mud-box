import { START_KINDS, startChoice, startHandle, startPoints } from '../core/catalogue'
import { curveShape } from '../core/curve'
import { defaultPot, defaultProject, normalizeProject, PRESETS, sectionOf } from '../core/defaults'
import type { CupHandle, MouldSettings, PotDesign, Project, TaperedCupParams, TestCupParams } from '../core/types'
import type { Item, LayoutMode } from '../ui/layout'
import type { ProcessClip } from './clipRender'
import type { HelpId } from './topics'

/** Dev only: what each help clip shows. Rendered by clipRender.ts from the app's real geometry. */
export interface ClipSpec {
  id: HelpId | 'make.handleIn' | 'make.handleOut'
  view: LayoutMode
  /** One design, or several shown in turn. */
  designs: { project: Project; caption: string }[]
  seconds?: number
  /** Camera: azimuth at the start, degrees turned over the clip, elevation, and zoom (1 fits everything in). */
  az?: number
  spin?: number
  el?: number
  zoom?: number
  /** How far the parts are pulled apart, at u from 0 to 1 and back over each design. */
  open?: (u: number) => number
  /** Moves an item, mm (Z up), or hides it with null. */
  move?: (item: Item, u: number) => [number, number, number] | null
}

interface Patch {
  shape?: Partial<TestCupParams>
  taperedCup?: Partial<TaperedCupParams>
  mould?: Partial<MouldSettings>
}
const make = (mouldType: Project['mouldType'], p: Patch = {}): Project => {
  const d = defaultProject()
  return normalizeProject({ mouldType, shape: { ...d.shape, ...p.shape }, taperedCup: { ...d.taperedCup, ...p.taperedCup }, mould: { ...d.mould, ...p.mould } })
}
const drawn = (preset: string, pot: Partial<PotDesign> | { texture: Partial<PotDesign['texture']> } = {}): Project =>
  normalizeProject({ ...defaultProject(), shrinkagePercent: 0, pot: { ...defaultPot(), points: PRESETS.find((p) => p.name === preset)!.points, ...pot } })
const facedFour = (texture: Partial<PotDesign['texture']>) => normalizeProject({ ...drawn('Cup', { texture: { seamFadeAngle: 0, ...texture } as PotDesign['texture'] }), mouldType: 'four-part' })
const three = (p?: Patch) => make('three-part', p)
const one = (p?: Patch) => make('one-piece', p)
const two = (seamHeight: number | null = null) => normalizeProject({ ...defaultProject(), mouldType: 'two-part', seamHeight, mould: { ...defaultProject().mould, airRelease: true, reliefCutCount: 0 } })

const handled = (section: string, width: number, thickness: number, more: Partial<CupHandle> = {}): Partial<PotDesign> => {
  const size = { width, thickness }
  return { handle: { ...defaultPot().handle, enabled: true, section: sectionOf(section), top: size, middle: size, bottom: size, ...more } }
}
const point = (height: number, out: number, corner = 0) => ({ height, out, ...curveShape(corner ? 'rounded' : 'smooth', { cornerRadius: corner }) })

/** The default cup with the handle it gets when you turn one on. */
const mug = normalizeProject({ ...defaultProject(), pot: { ...defaultPot(), ...handled('Oval', 16, 9) } })

const still = 1
const potAlone = (x: Item): [number, number, number] | null => (x.what === 'shape' || x.what === 'locking' ? [0, 0, 0] : null)
export const CLIPS: ClipSpec[] = [
  { id: 'view.preview', view: 'plaster', designs: [{ project: three(), caption: 'The finished plaster mould' }], spin: 60, open: (u) => 0.15 + 0.85 * u },
  { id: 'view.pieces', view: 'pieces', designs: [{ project: one(), caption: 'What you print' }], spin: 40, el: 32 },
  { id: 'view.assembled', view: 'assembled', designs: [{ project: one(), caption: 'Clipped together, plaster in' }], spin: 60 },
  { id: 'start.mouldType', view: 'plaster', designs: [{ project: one(), caption: 'One-piece' }, { project: two(), caption: 'Two-part' }, { project: three(), caption: 'Three-part' }, { project: make('four-part'), caption: 'Four-part' }, { project: make('five-part'), caption: 'Five-part' }], seconds: 12, el: 30, spin: 25, open: (u) => 0.1 + 0.9 * u },
  {
    id: 'form.presets', view: 'plaster', seconds: 15, el: 12, spin: 20, move: potAlone,
    designs: START_KINDS.map((k) => {
      const { size } = startChoice(k.usual)!
      const points = startPoints(size, defaultPot(), 5)
      return { project: normalizeProject({ ...defaultProject(), shrinkagePercent: 0, pot: { ...defaultPot(), points, handle: startHandle(size, points[points.length - 1].height) } }), caption: k.name }
    }),
  },
  {
    id: 'form.handle', view: 'plaster', seconds: 10, el: 16, az: 32, spin: 20, move: potAlone,
    designs: [
      { project: drawn('Cup', handled('Oval', 16, 9)), caption: 'Oval' },
      { project: drawn('Cup', handled('Strap', 22, 8)), caption: 'Strap' },
      { project: drawn('Cup', handled('D', 18, 11)), caption: 'D' },
      { project: drawn('Cup', handled('Round', 12, 12, { points: [point(20, 0), point(22, 30, 12), point(64, 32, 12), point(66, 0)] })), caption: 'Round, with corners' },
    ],
  },
  { id: 'texture.type', view: 'plaster', designs: [{ project: drawn('Cup', { texture: { type: 'waves', amplitude: 1.5 } }), caption: 'Waves' }, { project: facedFour({ type: 'flutes', plainRim: 14 }), caption: 'Flutes, scooped' }, { project: facedFour({ type: 'flutes', fluteCut: 'flat', fluteCount: 12, plainRim: 14 }), caption: 'Flutes, flat' }, { project: facedFour({ type: 'facets', bubbleHeight: 14 }), caption: 'Facets' }, { project: facedFour({ type: 'facets', facetRandomness: 80, plainRim: 14 }), caption: 'Facets, random' }, { project: drawn('Cup', { texture: { type: 'bubbles', amplitude: 2 } }), caption: 'Bubbles' }], seconds: 14, el: 10, az: 90, spin: 40, move: potAlone },
  { id: 'texture.release', view: 'plaster', designs: [0, 45].map((seamFadeAngle) => ({ project: drawn('Cup', { texture: { type: 'waves', amplitude: 1.5, seamFadeAngle } }), caption: seamFadeAngle ? 'Seam fade 45°: lets go' : 'No seam fade: red parts lock' })), seconds: 7, el: 10, az: 20, spin: 40, move: potAlone },
  { id: 'pot.height', view: 'plaster', designs: [60, 80, 110].map((height) => ({ project: three({ shape: { height, bellyHeight: height * 0.4 } }), caption: `Height ${height} mm` })), open: () => still },
  { id: 'pot.belly', view: 'plaster', designs: [60, 72, 84].map((bellyDiameter) => ({ project: three({ shape: { bellyDiameter } }), caption: `Belly ${bellyDiameter} mm` })), open: () => still },
  { id: 'mould.footStyle', view: 'plaster', designs: [{ project: three({ mould: { footStyle: 'outside' } }), caption: 'Outside: a slab underneath' }, { project: three(), caption: 'Inset: a plug inside the sides' }, { project: three({ mould: { footStyle: 'seam' } }), caption: 'Base: the whole lower part' }], seconds: 9, el: 12, open: (u) => 0.7 * u },
  { id: 'pot.footRing', view: 'plaster', designs: [0, 3, 7].map((depth) => ({ project: drawn('Cup', { footRing: { enabled: depth > 0, points: [{ height: 0, inset: 6, ...curveShape() }, { height: depth, inset: 7, ...curveShape('rounded') }, { height: depth, inset: 12, ...curveShape() }] } }), caption: depth ? `Foot ring ${depth} mm deep` : 'Flat underside' })), el: -28, move: (x) => (x.what === 'shape' ? [0, 0, 0] : null) },
  { id: 'mould.seam', view: 'plaster', designs: [{ project: two(), caption: 'At the widest place: both halves let go' }, { project: two(18), caption: 'Too low: the red part catches' }], seconds: 7, el: 10, spin: 25, open: (u) => u },
  { id: 'mould.slipWell', view: 'plaster', designs: [5, 15, 30].map((galleryHeight) => ({ project: three({ mould: { galleryHeight } }), caption: `Well ${galleryHeight} mm high` })), el: 34, open: () => still },
  { id: 'mould.blockShape', view: 'plaster', designs: (['box', 'octagon', 'round'] as const).map((blockShape) => ({ project: one({ mould: { blockShape } }), caption: { box: 'Box', octagon: 'Octagon', round: 'Round' }[blockShape] })), spin: 25, el: 32, open: (u) => u },
  { id: 'mould.boxSize', view: 'assembled', designs: (['small', 'medium', 'large'] as const).map((boxSize, i) => ({ project: one({ taperedCup: { height: 60, rimDiameter: 65, footDiameter: 48 }, mould: { boxSize } }), caption: ['Small', 'Medium', 'Large'][i] })) },
  { id: 'mould.plasterThickness', view: 'plaster', designs: [20, 30, 45].map((plasterThickness) => ({ project: one({ mould: { plasterThickness } }), caption: `Plaster ${plasterThickness} mm` })), el: 34 },
  {
    id: 'parts.clips', view: 'assembled', designs: [{ project: one(), caption: 'Slide on, pull up' }], spin: 20,
    move: (x, u) => (x.what === 'clip' || x.what === 'handle' ? [0, 0, 150 * u] : [0, 0, 0]),
  },
  {
    id: 'parts.airRelease', view: 'assembled', designs: [{ project: one(), caption: 'Air lifts the plaster off' }], el: 8, spin: 20,
    move: (x, u) => (x.what === 'wall' || x.what === 'clip' || x.what === 'handle' ? null : x.what === 'plaster' ? [0, 0, 110 * u] : x.what === 'plug' ? [0, 0, 3 * Math.min(1, u * 8)] : [0, 0, 0]),
  },
]

const middle = (x: Item, axis = 0) => x.mesh.positions.reduce((sum, v, i) => (i % 3 === axis ? sum + v : sum), 0) / (x.mesh.positions.length / 3)
const only = (what: Item['what'][]) => (x: Item): [number, number, number] | null => (what.includes(x.what) ? [0, 0, 0] : null)
CLIPS.push(
  { id: 'mould.keys', view: 'plaster', designs: [{ project: three(), caption: 'Raised keys fit the hollows' }], el: 14, spin: 30, open: (u) => u, move: only(['plaster']) },
  { id: 'mould.chamfer', view: 'plaster', designs: [2, 6, 12].map((edgeChamfer) => ({ project: one({ mould: { edgeChamfer } }), caption: `Chamfer ${edgeChamfer} mm` })), el: 30, move: only(['plaster']) },
  { id: 'parts.walls', view: 'assembled', designs: [{ project: one(), caption: 'Walls click on from each side' }], el: 28, spin: 20, move: (x, u) => (x.what === 'wall' ? [Math.sign(middle(x)) * 70 * (1 - u), 0, 0] : x.what === 'board' || x.what === 'plug' ? [0, 0, 0] : null) },
  { id: 'parts.amounts', view: 'assembled', designs: [{ project: { ...one(), name: 'Tall mug' }, caption: 'On the wall' }, { project: { ...one({ mould: { boxSize: 'medium' } }), name: 'Tall mug' }, caption: 'Fixed box: on a label' }], seconds: 7, az: 215, el: 14, spin: -25, move: (x, u) => (x.what === 'label' ? [0, 0, 45 * (1 - u)] : [0, 0, 0]) },
  { id: 'parts.brimEars', view: 'pieces', designs: [true, false].map((brimEars) => ({ project: three({ mould: { brimEars } }), caption: brimEars ? 'Brim ears on' : 'Brim ears off' })), seconds: 6, el: 30, move: only(['clip', 'wall', 'board']) },
  { id: 'parts.hollow', view: 'assembled', designs: [{ project: three(), caption: 'Finger grips on the back' }], seconds: 6, el: 35, az: 215, spin: 70, move: (x) => (x.key.startsWith('side-b') && x.what === 'board' ? [0, 0, 0] : null) },
  { id: 'parts.endPlugs', view: 'assembled', designs: [{ project: three({ mould: { endPlugs: true } }), caption: 'A plug in each end' }], seconds: 6, el: 30, az: 215, spin: 40, move: (x, u) => (!x.key.startsWith('side-b') ? null : x.what === 'board' ? [0, 0, 0] : x.what === 'end-plug' ? [0, 0, Math.sign(middle(x, 2)) * 45 * (1 - u)] : null) },
  // One side, looking at the face that is cast, then at the plaster from the seam.
  { id: 'make.handleIn', view: 'assembled', designs: [{ project: mug, caption: 'Press the half handle onto its pegs' }], seconds: 6, el: 18, az: 32, spin: 20, move: (x, u) => (!x.key.startsWith('side-b') ? null : x.what === 'board' ? [0, 0, 0] : x.what === 'cup-handle' ? [0, -55 * (1 - u), 0] : null) },
  { id: 'make.handleOut', view: 'assembled', designs: [{ project: mug, caption: 'Lift it straight out of the plaster' }], seconds: 6, el: 18, az: 148, spin: 20, move: (x, u) => (!x.key.startsWith('side-b') ? null : x.what === 'plaster' ? [0, 0, 0] : x.what === 'cup-handle' ? [0, 55 * u, 0] : null) },
  { id: 'parts.reliefCount', view: 'assembled', designs: [1, 3, 6].map((reliefCutCount) => ({ project: three({ mould: { hollowBoards: false, reliefCutCount, reliefCutWidth: 2 } }), caption: `${reliefCutCount} relief cut${reliefCutCount > 1 ? 's' : ''}` })), el: 50, az: 215, spin: 40, move: (x) => (x.key.startsWith('side-b') && x.what === 'board' ? [0, 0, 0] : null) },
)

/** The docs' walk-throughs: steps of the step-by-step animation, for a mould with sides unless it says one-piece. */
const sided = normalizeProject({ ...defaultProject(), mouldType: 'three-part' })
const onePiece = normalizeProject({ ...drawn('Tumbler'), mouldType: 'one-piece', mould: { ...defaultProject().mould, airRelease: true, reliefCutCount: 0 } })
export const PROCESS_CLIPS: ProcessClip[] = [
  { id: 'make.box', project: sided, steps: ['box'], caption: 'Clip the box together', poster: 0.75 },
  { id: 'make.pour', project: sided, steps: ['pour'], caption: 'Pour the plaster' },
  { id: 'make.release', project: sided, steps: ['unclip', 'pry', 'strip', 'flex', 'lift'], caption: 'Take the box apart' },
  { id: 'make.sand', project: sided, steps: ['sand'], caption: 'Take the back down flat' },
  { id: 'make.close', project: sided, steps: ['close', 'band'], caption: 'Close the mould and strap it' },
  { id: 'make.slip', project: sided, steps: ['slip', 'wait'], caption: 'Fill it with slip and wait' },
  { id: 'make.drain', project: sided, steps: ['drain'], caption: 'Pour out the rest' },
  { id: 'make.trim', project: sided, steps: ['trim'], caption: 'Trim the spare clay' },
  { id: 'make.open', project: sided, steps: ['open', 'done'], caption: 'Take the pot out' },
  { id: 'make.handleSlip', project: mug, steps: ['slip', 'wait', 'drain'], caption: 'The handle fills from the cup', poster: 0.3 },
  { id: 'make.wellPlug', project: two(), steps: ['box', 'pour', 'set', 'well'], caption: 'The plug keeps the reservoir clear', poster: 0.45 },
  { id: 'make.closeHalves', project: two(), steps: ['close', 'band'], caption: 'Put the top half on and strap it' },
  { id: 'make.openHalves', project: two(), steps: ['trim', 'open', 'done'], caption: 'Trim it, then lift the top half off', poster: 0.6 },
  { id: 'make.air', project: onePiece, steps: ['unclip', 'pry', 'strip', 'lift'], caption: 'Lift it off with air', poster: 0.8 },
]

const liftOff = (x: Item, u: number): [number, number, number] => {
  if (x.what === 'clip' || x.what === 'handle') return [0, 0, 150 * Math.min(1, u * 2)]
  return [0, 0, x.what === 'plaster' ? 120 * Math.max(0, u * 2 - 1) : 0]
}
/** The welcome screen's overview: one scene per step, with the steps named along the bottom. */
export const OVERVIEW_CHIPS = ['Choose', 'Print', 'Clip', 'Pour', 'Release']
export const OVERVIEW: ClipSpec[] = [
  { id: 'welcome.overview', view: 'plaster', designs: [{ project: one(), caption: 'Choose your cup' }], seconds: 2.6, spin: 40, move: (x) => (x.what === 'shape' ? [0, 0, -70] : null) },
  { id: 'welcome.overview', view: 'pieces', designs: [{ project: one(), caption: 'Print the pieces' }], seconds: 2.6, spin: 25, el: 30 },
  { id: 'welcome.overview', view: 'assembled', zoom: 0.88, designs: [{ project: one(), caption: 'Clip the box together' }], seconds: 2.8, spin: 30, move: (x, u) => (x.what === 'plaster' ? null : x.what === 'clip' || x.what === 'handle' ? [0, 0, 150 * (1 - u)] : [0, 0, 0]) },
  { id: 'welcome.overview', view: 'assembled', zoom: 0.88, designs: [{ project: one(), caption: 'Pour the plaster' }], seconds: 2.4, spin: 30 },
  { id: 'welcome.overview', view: 'assembled', zoom: 0.88, designs: [{ project: one(), caption: 'Take it apart' }], seconds: 3.4, spin: 30, move: (x, u) => ((x.what === 'wall' || x.what === 'clip' || x.what === 'handle') && u > 0.5 ? null : liftOff(x, u)) },
]
