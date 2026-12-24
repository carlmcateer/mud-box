import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { insertAt, longestGap } from '../core/profile'
import { cupAsPot, insertRingAt, resizePoints } from '../core/pot'
import { defaultFades, RING_POINTS, defaultMould, defaultProject, normalizeProject, POINTS, MAX_ATTRACTORS, sanitizeMould, sanitizePot, sanitizeTexture, sanitizeTwist, sanitizeShape, sanitizeTaperedCup } from '../core/defaults'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { DEFAULT_BED, PRINT_BEDS, type PrintBed } from '../core/printBed'
import type { Attractor, ControlPoint, FootRing, FootRingPoint, MouldSettings, MouldType, PotDesign, Project, TaperedCupParams, TestCupParams, TextureSettings, TwistSettings } from '../core/types'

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
  /** Not saved: the attractor being edited. Never at the same time as a point. */
  selectedAttractor: string | null
  selectAttractor: (id: string | null) => void
  /** Not saved: the control point being edited, on the outline or on the foot ring's curve. Only one is ever selected. */
  selectedPoint: number | null
  selectPoint: (i: number | null) => void
  selectedRingPoint: number | null
  selectRingPoint: (i: number | null) => void
  /** Not saved: the welcome screen is open; the message on show. */
  welcomeOpen: boolean
  notice: Notice | null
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
  setShape: (patch: Partial<TestCupParams>) => void
  setPot: (patch: Partial<PotDesign>) => void
  setTexture: (patch: Partial<TextureSettings>) => void
  setTwist: (patch: Partial<TwistSettings>) => void
  /** Adds an attractor and selects it. */
  addAttractor: (a: Omit<Attractor, 'id'>) => void
  setAttractor: (id: string, patch: Partial<Attractor>) => void
  removeAttractor: (id: string) => void
  /** Scales the drawn pot to a fired height or widest diameter. */
  resizePot: (to: { height: number } | { diameter: number }) => void
  /** Moves a point (rounded to 0.1 mm) or changes its weight. */
  movePoint: (i: number, patch: Partial<ControlPoint>) => void
  /** Adds a point there, or half way along the longest gap, and selects it. */
  addPoint: (at?: { height: number; radius: number }) => void
  deletePoint: (i: number) => void
  setFootRing: (patch: Partial<FootRing>) => void
  moveRingPoint: (i: number, patch: Partial<FootRingPoint>) => void
  addRingPoint: (at?: FootRingPoint) => void
  deleteRingPoint: (i: number) => void
  /** Turns the built-in cup in use into a drawn pot. */
  editAsProfile: () => void
  setTaperedCup: (patch: Partial<TaperedCupParams>) => void
  setMould: (patch: Partial<MouldSettings>) => void
  /** A new design: everything back to its default. */
  newProject: () => void
  /** The mould and its pieces back to their defaults, keeping the pot, its name and the kind of mould. */
  resetMould: () => void
  setTheme: (t: ThemeMode) => void
  setView: (v: ViewMode) => void
}

const tenth = (v: number) => Math.round(v * 10) / 10
const withPoints = (project: Project, points: ControlPoint[]) => ({ project: { ...project, pot: sanitizePot({ ...project.pot, points }) } })

const NOTHING_SELECTED = { selectedPoint: null, selectedRingPoint: null, selectedAttractor: null }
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

/** Whether two projects, or parts of them, hold the same values. */
function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true
  if (typeof a !== 'object' || typeof b !== 'object' || !a || !b || Array.isArray(a) !== Array.isArray(b)) return false
  const [x, y] = [a as Record<string, unknown>, b as Record<string, unknown>]
  const keys = Object.keys(x)
  return keys.length === Object.keys(y).length && keys.every((k) => k in y && same(x[k], y[k]))
}

export const useStore = create<State>()(
  persist(
    (put) => {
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
      selectedPoint: null,
      selectPoint: (selectedPoint) => set({ ...NOTHING_SELECTED, selectedPoint }),
      selectedRingPoint: null,
      selectRingPoint: (selectedRingPoint) => set({ ...NOTHING_SELECTED, selectedRingPoint }),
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
      selectedAttractor: null,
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
      setName: (name) => set((s) => ({ project: { ...s.project, name: name.slice(0, 80) } })),
      restoreProject: (project) => set((s) => ({ project, selectedRingPoint: null, selectedAttractor: project.pot.texture.attractors.some((a) => a.id === s.selectedAttractor) ? s.selectedAttractor : null, selectedPoint: s.selectedPoint !== null && s.selectedPoint < project.pot.points.length ? s.selectedPoint : null })),
      loadProject: (p) => set({ project: normalizeProject(p), ...NOTHING_SELECTED }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setUiMode: (uiMode) => set({ uiMode }),
      setHelpTips: (helpTips) => set({ helpTips }),
      setWelcomeSnoozeUntil: (t) => set({ welcomeSnoozeUntil: sanitizeSnooze(t) }),
      setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
      notify: (notice) => set({ notice }),
      setShrinkage: (shrinkagePercent) => set((s) => ({ project: { ...s.project, shrinkagePercent: normalizeProject({ ...s.project, shrinkagePercent }).shrinkagePercent } })),
      // Each kind of mould needs different fades, and only a one-piece starts with an air valve. What you have set yourself stays.
      setMouldType: (mouldType) =>
        set((s) => {
          const { texture } = s.project.pot
          const [was, now] = [defaultFades(s.project.mouldType, texture), defaultFades(mouldType, texture)]
          const fade = (key: keyof typeof was) => (texture[key] === was[key] ? now[key] : texture[key])
          // What starts differently for a one-piece mould follows the kind, unless you changed it.
          const [mould, before, after] = [s.project.mould, defaultMould(s.project.mouldType), defaultMould(mouldType)]
          const airRelease = mould.airRelease === before.airRelease ? after.airRelease : mould.airRelease
          const reliefCutCount = mould.reliefCutCount === before.reliefCutCount ? after.reliefCutCount : mould.reliefCutCount
          return withTexture({ ...s.project, mouldType, mould: changeMould(s.project, { airRelease, reliefCutCount }, mouldType) }, { seamFadeAngle: fade('seamFadeAngle'), footFadeHeight: fade('footFadeHeight') })
        }),
      setPot: (patch) => set((s) => ({ project: { ...s.project, pot: sanitizePot({ ...s.project.pot, ...patch }) }, selectedPoint: patch.points ? null : s.selectedPoint, ...(patch.points ? { selectedRingPoint: null } : {}) })),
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
      resizePot: (to) => set((s) => withPoints(s.project, resizePoints(s.project.pot.points, to, s.lockProportions))),
      movePoint: (i, patch) =>
        set((s) => {
          const moved = { ...patch, ...(patch.height === undefined ? {} : { height: tenth(patch.height) }), ...(patch.radius === undefined ? {} : { radius: tenth(patch.radius) }) }
          return withPoints(s.project, s.project.pot.points.map((p, at) => (at === i ? { ...p, ...moved } : p)))
        }),
      addPoint: (at) =>
        set((s) => {
          const { points } = s.project.pot
          if (points.length >= POINTS.max) return s
          const { height, radius } = at ?? longestGap(points)
          const i = insertAt(points, height)
          return { ...withPoints(s.project, [...points.slice(0, i), { height: tenth(height), radius: tenth(radius), weight: 1 }, ...points.slice(i)]), ...NOTHING_SELECTED, selectedPoint: i }
        }),
      deletePoint: (i) =>
        set((s) => (s.project.pot.points.length <= POINTS.min ? s : { ...withPoints(s.project, s.project.pot.points.filter((_, at) => at !== i)), selectedPoint: null })),
      setFootRing: (patch) => set((s) => ({ ...withRing(s.project, { ...s.project.pot.footRing, ...patch }), ...(patch.enabled === false ? { selectedRingPoint: null } : {}) })),
      moveRingPoint: (i, patch) =>
        set((s) => {
          const { footRing } = s.project.pot
          const moved = Object.fromEntries(Object.entries(patch).map(([key, mm]) => [key, tenth(mm)]))
          return withRing(s.project, { ...footRing, points: footRing.points.map((p, at) => (at === i ? { ...p, ...moved } : p)) })
        }),
      addRingPoint: (at) =>
        set((s) => {
          const { footRing } = s.project.pot
          const { points } = footRing
          if (points.length >= RING_POINTS.max) return s
          const gap = longestGap(points.map((p) => ({ height: p.height, radius: p.inset, weight: 1 })))
          const { height, inset } = at ?? { height: gap.height, inset: gap.radius }
          const i = insertRingAt(points, inset)
          return { ...withRing(s.project, { ...footRing, points: [...points.slice(0, i), { height: tenth(height), inset: tenth(inset) }, ...points.slice(i)] }), ...NOTHING_SELECTED, selectedRingPoint: i }
        }),
      deleteRingPoint: (i) =>
        set((s) => {
          const { footRing } = s.project.pot
          return footRing.points.length <= RING_POINTS.min ? s : { ...withRing(s.project, { ...footRing, points: footRing.points.filter((_, at) => at !== i) }), selectedRingPoint: null }
        }),
      editAsProfile: () => set((s) => ({ project: { ...s.project, potSource: 'profile', pot: sanitizePot(cupAsPot(s.project)) }, view: 'profile', selectedPoint: null })),
      setTaperedCup: (patch) =>
        set((s) => ({ project: { ...s.project, taperedCup: sanitizeTaperedCup({ ...s.project.taperedCup, ...patch }) } })),
      setShape: (patch) => set((s) => ({ project: { ...s.project, shape: sanitizeShape({ ...s.project.shape, ...patch }) } })),
      setMould: (patch) => set((s) => ({ project: { ...s.project, mould: changeMould(s.project, patch) } })),
      newProject: () => set({ project: defaultProject(), view: 'profile', ...NOTHING_SELECTED }),
      resetMould: () => set((s) => ({ project: { ...s.project, mould: defaultMould(s.project.mouldType) } })),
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
      partialize: (s) => ({ project: s.project, theme: s.theme, view: s.view, sidebarTab: s.sidebarTab, lockProportions: s.lockProportions, lockBubbles: s.lockBubbles, uiMode: s.uiMode, helpTips: s.helpTips, printBed: s.printBed, previewMode: s.previewMode, assembledMode: s.assembledMode, pieceWall: s.pieceWall, pieceRim: s.pieceRim, onBeds: s.onBeds, slicerPrinter: s.slicerPrinter, welcomeSnoozeUntil: s.welcomeSnoozeUntil }),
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
          welcomeSnoozeUntil,
          welcomeOpen: !NO_WELCOME && welcomeSnoozeUntil === 0,
        }
      },
    },
  ),
)
