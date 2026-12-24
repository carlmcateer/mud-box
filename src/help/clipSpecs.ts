import { curveShape } from '../core/curve'
import { defaultPot, defaultProject, normalizeProject, PRESETS } from '../core/defaults'
import type { MouldSettings, PotDesign, Project, TaperedCupParams, TestCupParams } from '../core/types'
import type { Item, LayoutMode } from '../ui/layout'
import type { HelpId } from './topics'

/** Dev only: what each help clip shows. Rendered by clipRender.ts from the app's real geometry. */
export interface ClipSpec {
  id: HelpId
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

const still = 1
const potAlone = (x: Item): [number, number, number] | null => (x.what === 'shape' || x.what === 'locking' ? [0, 0, 0] : null)
export const CLIPS: ClipSpec[] = [
  { id: 'view.preview', view: 'plaster', designs: [{ project: three(), caption: 'The finished plaster mould' }], spin: 60, open: (u) => 0.15 + 0.85 * u },
  { id: 'view.pieces', view: 'pieces', designs: [{ project: one(), caption: 'What you print' }], spin: 40, el: 32 },
  { id: 'view.assembled', view: 'assembled', designs: [{ project: one(), caption: 'Clipped together, plaster in' }], spin: 60 },
  { id: 'start.mouldType', view: 'plaster', designs: [{ project: one(), caption: 'One-piece' }, { project: three(), caption: 'Three-part' }, { project: make('four-part'), caption: 'Four-part' }, { project: make('five-part'), caption: 'Five-part' }], seconds: 10, el: 30, spin: 25, open: (u) => 0.1 + 0.9 * u },
  { id: 'form.presets', view: 'plaster', designs: PRESETS.map((p) => ({ project: drawn(p.name), caption: p.name })), el: 12, spin: 20, move: potAlone },
  { id: 'texture.type', view: 'plaster', designs: [{ project: drawn('Cup', { texture: { type: 'waves', amplitude: 1.5 } }), caption: 'Waves' }, { project: facedFour({ type: 'flutes', plainRim: 14 }), caption: 'Flutes, scooped' }, { project: facedFour({ type: 'flutes', fluteCut: 'flat', fluteCount: 12, plainRim: 14 }), caption: 'Flutes, flat' }, { project: facedFour({ type: 'facets', bubbleHeight: 14 }), caption: 'Facets' }, { project: facedFour({ type: 'facets', facetRandomness: 80, plainRim: 14 }), caption: 'Facets, random' }, { project: drawn('Cup', { texture: { type: 'bubbles', amplitude: 2 } }), caption: 'Bubbles' }], seconds: 14, el: 10, az: 90, spin: 40, move: potAlone },
  { id: 'texture.release', view: 'plaster', designs: [0, 45].map((seamFadeAngle) => ({ project: drawn('Cup', { texture: { type: 'waves', amplitude: 1.5, seamFadeAngle } }), caption: seamFadeAngle ? 'Seam fade 45°: lets go' : 'No seam fade: red parts lock' })), seconds: 7, el: 10, az: 20, spin: 40, move: potAlone },
  { id: 'pot.height', view: 'plaster', designs: [60, 80, 110].map((height) => ({ project: three({ shape: { height, bellyHeight: height * 0.4 } }), caption: `Height ${height} mm` })), open: () => still },
  { id: 'pot.belly', view: 'plaster', designs: [60, 72, 84].map((bellyDiameter) => ({ project: three({ shape: { bellyDiameter } }), caption: `Belly ${bellyDiameter} mm` })), open: () => still },
  { id: 'mould.footStyle', view: 'plaster', designs: [{ project: three({ mould: { footStyle: 'outside' } }), caption: 'Outside: a slab underneath' }, { project: three(), caption: 'Inset: a plug inside the sides' }], seconds: 7, el: 12, open: (u) => u },
  { id: 'pot.footRing', view: 'plaster', designs: [0, 3, 7].map((depth) => ({ project: drawn('Cup', { footRing: { enabled: depth > 0, points: [{ height: 0, inset: 6, ...curveShape() }, { height: depth, inset: 7, ...curveShape('rounded') }, { height: depth, inset: 12, ...curveShape() }] } }), caption: depth ? `Foot ring ${depth} mm deep` : 'Flat underside' })), el: -28, move: (x) => (x.what === 'shape' ? [0, 0, 0] : null) },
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
