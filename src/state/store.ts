import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import type { CurveNode } from '../core/curve'
import { START_KINDS, startChoice, startHandle, startPoints } from '../core/catalogue'
import { resizeToHold } from '../core/capacity'
import { guideRefs, MAX_GUIDES, withoutGuide } from '../core/guides'
import { clampSeam } from '../core/seam'
import { cupAsPot, CURVE_LIMITS, firedOutline, handleFor, nodesOf, resizePoints, withNodes, type CurveId, mostSeam } from '../core/pot'
import { defaultFades, defaultMould, defaultProject, followKind, normalizeProject, MAX_ATTRACTORS, sanitizeGuides, sanitizeImported, sanitizeMould, sanitizePlaster, sanitizePot, sanitizeTexture, sanitizeTwist, sanitizeShape, sanitizeTaperedCup } from '../core/defaults'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { DEFAULT_BED, PRINT_BEDS, type PrintBed } from '../core/printBed'
import { isVideoSize, type VideoSizeId } from '../core/videoSizes'
import type { RawModel } from '../import/mesh'
import { withOption, type MouldOption } from '../core/suggest'
import type { ImportedPot, FootStyle, Attractor, CupHandle, FootRing, Guide, MouldSettings, MouldType, PlasterSettings, PotDesign, Project, TaperedCupParams, TestCupParams, TextureSettings, TwistSettings } from '../core/types'

export type ThemeMode = 'system' | 'light' | 'dark'
/** Simple shows what a first mould needs; Advanced shows every setting. */
export type UiMode = 'simple' | 'advanced'
/** The sidebar's tabs, in the order you use them. */
export const SIDEBAR_TABS = ['start', 'form', 'texture', 'mould', 'parts', 'review'] as const
export type SidebarTab = (typeof SIDEBAR_TABS)[number]
/** A message at the top of the view: info fades by itself, errors stay until dismissed. */
export interface Notice {
  kind: 'info' | 'error'
  text: string
}

/** The preview of the next version keeps its own design, so trying it can't change the one in the live app. */
const STORAGE_KEY = typeof __PREVIEW__ !== 'undefined' && __PREVIEW__ ? 'mud-box-preview-v1' : 'mud-box-v1'
/** Whether this browser had a design saved when the page opened. */
export const HAD_SAVED_WORK = (() => {
  try {
    return typeof localStorage !== 'undefined' && !!localStorage.getItem(STORAGE_KEY)
  } catch {
    return false
  }
})()

/** New visitors start in Simple; people with work saved from before the modes existed keep every control. */
export function resolveUiMode(persisted: unknown): UiMode {
  if (!persisted || typeof persisted !== 'object') return 'simple'
  const m = (persisted as { uiMode?: unknown }).uiMode
  return m === 'simple' || m === 'advanced' ? m : 'advanced'
}

const within = (limits: { default: number; min: number; max: number }, mm: unknown) => (typeof mm === 'number' && Number.isFinite(mm) ? Math.min(limits.max, Math.max(limits.min, mm)) : limits.default)

export const DAY_MS = 24 * 60 * 60 * 1000
/** The welcome snooze: a time no more than a day ahead, or 0. */
export function sanitizeSnooze(t: unknown, now = Date.now()): number {
  return typeof t === 'number' && Number.isFinite(t) && t > now ? Math.min(t, now + DAY_MS) : 0
}
/** `?nowelcome` in the address skips the welcome screen (for testing and screenshots). */
const NO_WELCOME = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nowelcome')

/** The pot's outline to edit, then the finished pot and its mould, the PLA pieces as printed, or the whole mould pulled apart. */
export type ViewMode = 'profile' | 'preview' | 'pieces' | 'assembled'

/** The Preview: the finished pot, the plaster parts, or the mould coming off the pot. */
export const PREVIEW_MODES = ['piece', 'plaster', 'release'] as const
export type PreviewMode = (typeof PREVIEW_MODES)[number]

/** The Assembled view: the filled boxes pulled apart, or the whole job as an animation. */
export type AssembledMode = 'boxes' | 'process'

/** The Profile view's drawing aids. */
export interface Drafting {
  /** Snap to a grid of this many mm. */
  grid: boolean
  gridSize: number
  /** Catch where a point lines up with another, level or upright. */
  align: boolean
  guidesShown: boolean
  guidesLocked: boolean
}
/** Steps to choose from. Any other within the limits can be typed. */
export const GRID_SIZES = [0.5, 1, 2, 5]
export const GRID_LIMITS = { default: 1, min: 0.1, max: 50 }
const DEFAULT_DRAFTING: Drafting = { grid: true, gridSize: 1, align: true, guidesShown: true, guidesLocked: false }
function sanitizeDrafting(raw: Partial<Drafting> | undefined): Drafting {
  const d = { ...DEFAULT_DRAFTING, ...raw }
  return { grid: d.grid !== false, gridSize: within(GRID_LIMITS, d.gridSize), align: d.align !== false, guidesShown: d.guidesShown !== false, guidesLocked: d.guidesLocked === true }
}

interface State {
  project: Project
  theme: ThemeMode
  view: ViewMode
  sidebarTab: SidebarTab
  uiMode: UiMode
  /** Printer size that pieces are checked against, mm. Never changes the mould. */
  printBed: PrintBed
  setPrintBed: (bed: PrintBed) => void
  /** Hover cards (and ⓘ buttons on touch screens) that explain each control. */
  helpTips: boolean
  /** The welcome screen stays hidden until this time (epoch ms; 0 = show it on every visit). */
  welcomeSnoozeUntil: number
  /** Height and diameter change together. */
  lockProportions: boolean
  setLockProportions: (on: boolean) => void
  /** The same for a bubble's width and height. */
  lockBubbles: boolean
  setLockBubbles: (on: boolean) => void
  previewMode: PreviewMode
  setPreviewMode: (m: PreviewMode) => void
  assembledMode: AssembledMode
  setAssembledMode: (m: AssembledMode) => void
  /** Wall thickness of the pot in the Preview, fired mm. Never changes the mould. */
  pieceWall: number
  setPieceWall: (mm: number) => void
  /** The same for the radius of its rim's edges. */
  pieceRim: number
  setPieceRim: (mm: number) => void
  /** The Pieces view shows every copy laid out on print beds, instead of one of each. */
  onBeds: boolean
  setOnBeds: (on: boolean) => void
  /** The printer a 3MF is set up for: an id from SLICER_PRINTERS. */
  slicerPrinter: string
  setSlicerPrinter: (id: string) => void
  /** The size the Review tab makes a video in. */
  videoSize: VideoSizeId
  setVideoSize: (size: VideoSizeId) => void
  /** Not saved: what is picked in the Profile view. Only one of these at a time: points of one curve, the stretch after a point, a guide or an attractor. */
  pickedCurve: CurveId
  picked: number[]
  pickedStretch: number | null
  pickedGuide: string | null
  selectedAttractor: string | null
  pick: (curve: CurveId, points: number[]) => void
  pickStretch: (curve: CurveId, after: number) => void
  pickGuide: (id: string | null) => void
  selectAttractor: (id: string | null) => void
  clearPicks: () => void
  /** How the Profile view helps you draw. Never changes the pot. */
  drafting: Drafting
  setDrafting: (patch: Partial<Drafting>) => void
  /** Not saved: the welcome screen is open; the message on show. */
  welcomeOpen: boolean
  notice: Notice | null
  /** Not saved: a shape read from a file, waiting for the user to say which way up it is and how big. */
  pendingModel: RawModel | null
  setPendingModel: (raw: RawModel | null) => void
  /** Takes in a design whose pot was just imported. */
  importPot: (p: Project) => void
  /** How big an imported pot is, and which way the seams go. */
  setImported: (patch: Partial<Pick<ImportedPot, 'scalePercent' | 'turnDegrees'>>) => void
  /** Back to the drawn pot, which is still there. */
  drawInstead: () => void
  /** Makes the mould one of the kinds that were judged. */
  useOption: (option: MouldOption) => void
  setName: (name: string) => void
  /** Puts back a project as it was (undo and redo). */
  restoreProject: (p: Project) => void
  /** Takes in a project from a file. */
  loadProject: (p: unknown) => void
  setSidebarTab: (t: SidebarTab) => void
  setUiMode: (m: UiMode) => void
  setHelpTips: (on: boolean) => void
  setWelcomeSnoozeUntil: (t: number) => void
  setWelcomeOpen: (open: boolean) => void
  notify: (n: Notice | null) => void
  setMouldType: (t: MouldType) => void
  setShrinkage: (percent: number) => void
  /** Puts a two-part mould's seam, or the top of a base, at a fired height, or back to following the shape with null. */
  setSeamHeight: (height: number | null) => void
  setShape: (patch: Partial<TestCupParams>) => void
  setPot: (patch: Partial<PotDesign>) => void
  setTexture: (patch: Partial<TextureSettings>) => void
  setTwist: (patch: Partial<TwistSettings>) => void
  /** Adds an attractor and selects it. */
  addAttractor: (a: Omit<Attractor, 'id'>) => void
  setAttractor: (id: string, patch: Partial<Attractor>) => void
  removeAttractor: (id: string) => void
  /** Scales the drawn pot to a fired height or widest diameter, or, proportions and all, to hold so many ml with the Preview's wall. */
  resizePot: (to: { height: number } | { diameter: number } | { holds: number }) => void
  /** Starts from a size in the catalogue: its outline, and its handle if it has one. */
  startFrom: (id: string) => void
  /** Not saved: the kind chosen last, still shown once the shape has been changed. */
  startKind: string | null
  /** Changes one of the curves, as nodes measured from the axis, and picks other points if given. */
  editCurve: (curve: CurveId, change: (nodes: CurveNode[]) => CurveNode[], picks?: number[]) => void
  /** Deletes what is picked: points (down to two), a guide or an attractor. */
  deletePicked: () => void
  setFootRing: (patch: Partial<FootRing>) => void
  setCupHandle: (patch: Partial<CupHandle>) => void
  /** Adds a guide and picks it. Gives back its id, or null when there are too many. */
  addGuide: (g: Omit<Guide, 'id'>) => string | null
  setGuide: (id: string, patch: Partial<Guide>) => void
  removeGuide: (id: string) => void
  clearGuides: () => void
  /** Turns the built-in cup in use into a drawn pot. */
  editAsProfile: () => void
  setTaperedCup: (patch: Partial<TaperedCupParams>) => void
  setMould: (patch: Partial<MouldSettings>) => void
  setPlaster: (patch: Partial<PlasterSettings>) => void
  /** A new design: everything back to its default. */
  newProject: () => void
  /** The mould and its pieces back to their defaults, keeping the pot, its name and the kind of mould. */
  resetMould: () => void
  setTheme: (t: ThemeMode) => void
  setView: (v: ViewMode) => void
}

/** The pot changed, with its handle moved to suit a new height. `stretch` is for a pot that is scaled, not redrawn. */
const withPot = (project: Project, pot: PotDesign, stretch: boolean) => {
  const now = sanitizePot(pot)
  return { project: { ...project, pot: sanitizePot({ ...now, handle: handleFor(project.pot, now, stretch) }) } }
}

const withSeam = (was: Project, { project }: { project: Project }) => {
  if (was.seamHeight === null) return { project }
  const [before, after] = [was, project].map((p) => p.pot.points[p.pot.points.length - 1].height)
  return { project: { ...project, seamHeight: clampSeam(Math.round(((was.seamHeight * after) / before) * 10) / 10, after) } }
}

const NOTHING_SELECTED: Pick<State, 'picked' | 'pickedStretch' | 'pickedGuide' | 'selectedAttractor'> = { picked: [], pickedStretch: null, pickedGuide: null, selectedAttractor: null }
const withGuides = (project: Project, guides: Guide[]) => ({ project: { ...project, guides: sanitizeGuides(guides) } })
const withRing = (project: Project, footRing: FootRing) => ({ project: { ...project, pot: sanitizePot({ ...project.pot, footRing }) } })
const withTexture = (project: Project, patch: Partial<TextureSettings>) => ({ project: { ...project, pot: { ...project.pot, texture: sanitizeTexture({ ...project.pot.texture, ...patch }) } } })

/**
 * What the mould's settings would be with room for them all. Thin plaster squeezes the keys and the chamfer; without this
 * they would stay small when it gets thick again. It holds only until the settings change some other way (undo, a new design).
 */
let asked: { mould: MouldSettings; wanted: MouldSettings } | null = null
function changeMould(project: Project, patch: Partial<MouldSettings>, mouldType = project.mouldType): MouldSettings {
  const wanted = { ...(asked?.mould === project.mould ? asked.wanted : project.mould), ...patch }
  const made = sanitizeMould(wanted, mouldType)
  const mould = same(made, project.mould) ? project.mould : made
  // A setting you change yourself goes only as far as it can now.
  asked = { mould, wanted: { ...wanted, ...Object.fromEntries(Object.keys(patch).map((k) => [k, mould[k as keyof MouldSettings]])) } }
  return mould
}

/** A design is called after the file its pot came from, without the ending. */
const nameOf = (imported: ImportedPot | null) => (imported ? imported.name.replace(/\.[^.]+$/, '').slice(0, 80) : '')

/** Every handle the catalogue makes, for a pot of a given height. */
const START_HANDLES = START_KINDS.flatMap((k) => k.variations.flatMap((v) => v.sizes.filter((z) => z.handle).map((z) => (height: number) => startHandle(z, height))))

/** Whether two projects, or parts of them, hold the same values. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]))
}

/** Another kind of mould or of foot. What starts differently for it follows, unless you changed it. */
function withKind(project: Project, mouldType: MouldType, footStyle: FootStyle, patch: Partial<MouldSettings> = {}) {
  const { mould, fades } = followKind(project, mouldType, footStyle)
  return withTexture({ ...project, mouldType, mould: changeMould(project, { ...mould, footStyle, ...patch }, mouldType) }, fades)
}

export const useStore = create<State>()(
  persist(
    (put): State => {
      // A change that changes nothing keeps the project it had, so it is not an undo step and nothing is rebuilt.
      const set = (change: Partial<State> | ((s: State) => Partial<State>)) =>
        put((s) => {
          const next = typeof change === 'function' ? change(s) : change
          return next.project && same(next.project, s.project) ? { ...next, project: s.project } : next
        })
      return {
      project: defaultProject(),
      theme: 'system',
      view: 'profile',
      lockProportions: false,
      setLockProportions: (lockProportions) => set({ lockProportions }),
      ...NOTHING_SELECTED,
      pickedCurve: 'outline',
      pick: (pickedCurve, points) => set({ ...NOTHING_SELECTED, pickedCurve, picked: [...new Set(points)].sort((a, b) => a - b) }),
      pickStretch: (pickedCurve, pickedStretch) => set({ ...NOTHING_SELECTED, pickedCurve, pickedStretch }),
      pickGuide: (pickedGuide) => set({ ...NOTHING_SELECTED, pickedGuide }),
      clearPicks: () => set(NOTHING_SELECTED),
      drafting: DEFAULT_DRAFTING,
      setDrafting: (patch) => set((s) => ({ drafting: sanitizeDrafting({ ...s.drafting, ...patch }) })),
      previewMode: 'piece',
      setPreviewMode: (previewMode) => set({ previewMode }),
      assembledMode: 'boxes',
      setAssembledMode: (assembledMode) => set({ assembledMode }),
      pieceWall: PIECE_WALL.default,
      setPieceWall: (mm) => set({ pieceWall: within(PIECE_WALL, mm) }),
      pieceRim: PIECE_RIM.default,
      setPieceRim: (mm) => set({ pieceRim: within(PIECE_RIM, mm) }),
      onBeds: false,
      setOnBeds: (onBeds) => set({ onBeds }),
      slicerPrinter: '',
      setSlicerPrinter: (slicerPrinter) => set({ slicerPrinter }),
      videoSize: 'full',
      setVideoSize: (videoSize) => set({ videoSize }),
      selectAttractor: (selectedAttractor) => set({ ...NOTHING_SELECTED, selectedAttractor }),
      lockBubbles: true,
      setLockBubbles: (lockBubbles) => set({ lockBubbles }),
      sidebarTab: 'start',
      uiMode: 'simple',
      helpTips: true,
      printBed: DEFAULT_BED,
      setPrintBed: (printBed) => set({ printBed }),
      welcomeSnoozeUntil: 0,
      welcomeOpen: !NO_WELCOME,
      notice: null,
      pendingModel: null,
      setPendingModel: (pendingModel) => set({ pendingModel }),
      // Its file's name, unless the design already has one.
      importPot: (p) =>
        set((s) => {
          const project = normalizeProject({ ...p, guides: s.project.guides })
          const own = s.project.name !== defaultProject().name && s.project.name !== nameOf(s.project.imported)
          return { project: { ...project, name: own ? s.project.name : nameOf(project.imported) }, view: 'preview', previewMode: 'plaster', sidebarTab: 'start', startKind: null, ...NOTHING_SELECTED }
        }),
      setImported: (patch) =>
        set((s) => {
          const imported = s.project.imported && sanitizeImported({ ...s.project.imported, ...patch })
          if (!imported) return s
          const k = imported.scalePercent / s.project.imported!.scalePercent
          return { project: { ...s.project, imported, seamHeight: s.project.seamHeight === null ? null : Math.round(s.project.seamHeight * k * 10) / 10 } }
        }),
      drawInstead: () => set((s) => ({ project: { ...s.project, potSource: 'profile', imported: null, seamHeight: null }, view: 'profile', notice: null, ...NOTHING_SELECTED })),
      useOption: (option) =>
        set((s) => {
          const { mould, seamHeight, imported } = withOption(s.project, option)
          return { project: { ...withKind(s.project, option.mouldType, mould.footStyle).project, seamHeight, imported } }
        }),
      setName: (name) => set((s) => ({ project: { ...s.project, name: name.slice(0, 80) } })),
      // What was picked stays picked if it is still there.
      restoreProject: (project) =>
        set((s) => {
          const { points, footRing, handle } = project.pot
          const count = s.pickedCurve === 'outline' ? points.length : s.pickedCurve === 'ring' ? (footRing.enabled ? footRing.points.length : 0) : handle.enabled ? handle.points.length : 0
          return {
            project,
            picked: s.picked.filter((i) => i < count),
            pickedStretch: s.pickedStretch !== null && s.pickedStretch < count - 1 ? s.pickedStretch : null,
            pickedGuide: project.guides.some((g) => g.id === s.pickedGuide) ? s.pickedGuide : null,
            selectedAttractor: project.pot.texture.attractors.some((a) => a.id === s.selectedAttractor) ? s.selectedAttractor : null,
          }
        }),
      loadProject: (p) => set({ project: normalizeProject(p), startKind: null, ...NOTHING_SELECTED }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setUiMode: (uiMode) => set({ uiMode }),
      setHelpTips: (helpTips) => set({ helpTips }),
      setWelcomeSnoozeUntil: (t) => set({ welcomeSnoozeUntil: sanitizeSnooze(t) }),
      setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
      notify: (notice) => set({ notice }),
      setShrinkage: (shrinkagePercent) => set((s) => ({ project: { ...s.project, shrinkagePercent: normalizeProject({ ...s.project, shrinkagePercent }).shrinkagePercent } })),
      // Each kind of mould needs different fades, and only a one-piece starts with an air valve. What you have set yourself stays.
      setMouldType: (mouldType) =>
        set((s) => withKind(s.project, mouldType, s.project.mould.footStyle)),
      setPot: (patch) => set((s) => ({ ...withPot(s.project, { ...s.project.pot, ...patch }, !patch.handle), ...(patch.points ? NOTHING_SELECTED : {}) })),
      // Flat cuts let go without a seam fade, so it follows the pattern too, unless you have set it yourself.
      setTexture: (patch) =>
        set((s) => {
          const { texture } = s.project.pot
          const [was, now] = [texture, { ...texture, ...patch }].map((t) => defaultFades(s.project.mouldType, t).seamFadeAngle)
          return withTexture(s.project, { ...(was !== now && texture.seamFadeAngle === was ? { seamFadeAngle: now } : {}), ...patch })
        }),
      setTwist: (patch) => set((s) => ({ project: { ...s.project, pot: { ...s.project.pot, twist: sanitizeTwist({ ...s.project.pot.twist, ...patch }) } } })),
      addAttractor: (a) =>
        set((s) => {
          const { attractors } = s.project.pot.texture
          if (attractors.length >= MAX_ATTRACTORS) return s
          const id = `attractor-${Date.now().toString(36)}-${attractors.length}`
          return { ...withTexture(s.project, { attractors: [...attractors, { ...a, id }] }), ...NOTHING_SELECTED, selectedAttractor: id }
        }),
      setAttractor: (id, patch) => set((s) => withTexture(s.project, { attractors: s.project.pot.texture.attractors.map((a) => (a.id === id ? { ...a, ...patch } : a)) })),
      removeAttractor: (id) => set((s) => ({ ...withTexture(s.project, { attractors: s.project.pot.texture.attractors.filter((a) => a.id !== id) }), selectedAttractor: null })),
      setSeamHeight: (height) => set((s) => ({ project: { ...s.project, seamHeight: height === null ? null : clampSeam(height, firedOutline(s.project).height, mostSeam(s.project)) } })),
      // A seam put somewhere by hand stays as far up the pot as it was.
      resizePot: (to) => set((s) => withSeam(s.project, withPot(s.project, { ...s.project.pot, points: 'holds' in to ? resizeToHold(s.project.pot, to.holds, s.pieceWall) : resizePoints(s.project.pot.points, to, s.lockProportions) }, true))),
      startKind: null,
      startFrom: (id) =>
        set((s) => {
          const choice = startChoice(id)
          if (!choice) return s
          const { pot } = s.project
          const points = startPoints(choice.size, pot, s.pieceWall)
          const { height } = points[points.length - 1]
          const made = startHandle(choice.size, height)
          // A handle you have changed is kept, and moved to suit. Turning it off keeps it for later.
          const own = pot.handle.enabled && !START_HANDLES.some((h) => same(h(pot.points[pot.points.length - 1].height), pot.handle))
          const next = withPot(s.project, { ...pot, points }, true).project
          const handle = !made.enabled ? { ...next.pot.handle, enabled: false } : own ? next.pot.handle : made
          return { project: { ...next, seamHeight: null, pot: sanitizePot({ ...next.pot, handle }) }, ...NOTHING_SELECTED, startKind: choice.kind.id }
        }),
      editCurve: (curve, change, picks) =>
        set((s) => {
          const nodes = change(nodesOf(s.project.pot, curve))
          const limits = CURVE_LIMITS[curve]
          if (nodes.length < limits.min || nodes.length > limits.max) return s
          return { ...withPot(s.project, withNodes(s.project.pot, curve, nodes), false), ...(picks ? { ...NOTHING_SELECTED, pickedCurve: curve, picked: picks } : {}) }
        }),
      deletePicked: () => {
        const s = useStore.getState()
        if (s.pickedGuide !== null) s.removeGuide(s.pickedGuide)
        else if (s.selectedAttractor !== null) s.removeAttractor(s.selectedAttractor)
        else if (s.picked.length > 0) s.editCurve(s.pickedCurve, (nodes) => nodes.filter((_, i) => !s.picked.includes(i)), [])
      },
      setFootRing: (patch) => set((s) => ({ ...withRing(s.project, { ...s.project.pot.footRing, ...patch }), ...(patch.enabled === false && s.pickedCurve === 'ring' ? NOTHING_SELECTED : {}) })),
      setCupHandle: (patch) =>
        set((s) => ({ project: { ...s.project, pot: sanitizePot({ ...s.project.pot, handle: { ...s.project.pot.handle, ...patch } }) }, ...(patch.enabled === false && s.pickedCurve === 'handle' ? NOTHING_SELECTED : {}) })),
      addGuide: (g) => {
        const { guides } = useStore.getState().project
        if (guides.length >= MAX_GUIDES) return null
        const id = `guide-${Date.now().toString(36)}-${guides.length}`
        set((s) => ({ ...withGuides(s.project, [...s.project.guides, { ...g, id }]), ...NOTHING_SELECTED, pickedGuide: id }))
        return id
      },
      setGuide: (id, patch) => set((s) => withGuides(s.project, s.project.guides.map((g) => (g.id === id ? { ...g, ...patch } : g)))),
      removeGuide: (id) => set((s) => ({ ...withGuides(s.project, withoutGuide(id, s.project.guides, guideRefs(s.project.pot.points))), pickedGuide: null })),
      clearGuides: () => set((s) => ({ ...withGuides(s.project, []), pickedGuide: null })),
      editAsProfile: () => set((s) => ({ project: { ...s.project, potSource: 'profile', pot: sanitizePot(cupAsPot(s.project)) }, view: 'profile', ...NOTHING_SELECTED })),
      setTaperedCup: (patch) =>
        set((s) => ({ project: { ...s.project, taperedCup: sanitizeTaperedCup({ ...s.project.taperedCup, ...patch }) } })),
      setShape: (patch) => set((s) => ({ project: { ...s.project, shape: sanitizeShape({ ...s.project.shape, ...patch }) } })),
      setMould: (patch) => set((s) => (patch.footStyle && patch.footStyle !== s.project.mould.footStyle ? withKind(s.project, s.project.mouldType, patch.footStyle, patch) : { project: { ...s.project, mould: changeMould(s.project, patch) } })),
      setPlaster: (patch) => set((s) => ({ project: { ...s.project, plaster: sanitizePlaster({ ...s.project.plaster, ...patch }) } })),
      newProject: () => set({ project: defaultProject(), view: 'profile', startKind: null, ...NOTHING_SELECTED }),
      resetMould: () => set((s) => ({ project: { ...withKind(s.project, s.project.mouldType, 'inset').project, mould: defaultMould(s.project.mouldType), seamHeight: null } })),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
      }
    },
    {
      name: STORAGE_KEY,
      version: 4,
      // Anyone still on an old default moves to the current one: the wall since version 1, the board and keys since 2,
      // the air valve, which was on for every kind of mould, since 3, and the board and clips (loose in a real print) and
      // the relief cuts of a one-piece mould since 4.
      migrate: (saved, version) => {
        const p = saved as { project?: { mouldType?: string; mould?: Record<string, number | boolean> } } | undefined
        const mould = p?.project?.mould
        const old: [string, number | boolean][] = [['boxFloorThickness', 4], ['clipClearance', 0.15]]
        if (p?.project?.mouldType === 'one-piece') old.push(['reliefCutCount', 3])
        if (version < 1) old.push(['boxWallThickness', 1.2])
        if (version < 2) old.push(['boxFloorThickness', 3], ['keyDepth', 3])
        if (version < 3 && p?.project?.mouldType !== 'one-piece') old.push(['airRelease', true])
        if (mould) for (const [key, was] of old) if (mould[key] === was) delete mould[key]
        return p as unknown as State
      },
      partialize: (s) => ({ project: s.project, theme: s.theme, view: s.view, sidebarTab: s.sidebarTab, lockProportions: s.lockProportions, lockBubbles: s.lockBubbles, uiMode: s.uiMode, helpTips: s.helpTips, printBed: s.printBed, previewMode: s.previewMode, assembledMode: s.assembledMode, pieceWall: s.pieceWall, pieceRim: s.pieceRim, onBeds: s.onBeds, slicerPrinter: s.slicerPrinter, videoSize: s.videoSize, drafting: s.drafting, welcomeSnoozeUntil: s.welcomeSnoozeUntil }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const theme = p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system'
        // The Preview was called Plaster. 'boxes' was the name of the pieces view before the boxes came apart into pieces.
        const view = !persisted ? current.view : (p.view as string) === 'plaster' || p.view === 'preview' ? 'preview' : p.view === 'profile' ? p.view : p.view === 'pieces' || (p.view as string) === 'boxes' ? 'pieces' : 'assembled'
        // The Form tab was called Pot.
        const sidebarTab = (p.sidebarTab as string) === 'pot' ? 'form' : SIDEBAR_TABS.includes(p.sidebarTab as SidebarTab) ? (p.sidebarTab as SidebarTab) : current.sidebarTab
        const welcomeSnoozeUntil = sanitizeSnooze(p.welcomeSnoozeUntil)
        return {
          ...current,
          project: normalizeProject(p.project),
          theme,
          view,
          sidebarTab,
          lockProportions: p.lockProportions === true,
          lockBubbles: p.lockBubbles !== false,
          uiMode: resolveUiMode(persisted),
          helpTips: p.helpTips !== false,
          printBed: PRINT_BEDS.includes(p.printBed as PrintBed) ? (p.printBed as PrintBed) : DEFAULT_BED,
          previewMode: PREVIEW_MODES.includes(p.previewMode as PreviewMode) ? (p.previewMode as PreviewMode) : (p.view as string) === 'plaster' ? 'plaster' : 'piece',
          assembledMode: p.assembledMode === 'process' ? 'process' : 'boxes',
          pieceWall: within(PIECE_WALL, p.pieceWall),
          pieceRim: within(PIECE_RIM, p.pieceRim),
          onBeds: p.onBeds === true,
          slicerPrinter: typeof p.slicerPrinter === 'string' ? p.slicerPrinter : '',
          videoSize: isVideoSize(p.videoSize) ? p.videoSize : 'full',
          drafting: sanitizeDrafting(p.drafting),
          welcomeSnoozeUntil,
          welcomeOpen: !NO_WELCOME && welcomeSnoozeUntil === 0,
        }
      },
    },
  ),
)
