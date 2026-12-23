import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultMould, defaultProject, normalizeProject, sanitizeMould, sanitizeShape, sanitizeTaperedCup } from '../core/defaults'
import { DEFAULT_BED, PRINT_BEDS, type PrintBed } from '../core/printBed'
import type { MouldSettings, MouldType, Project, TaperedCupParams, TestCupParams } from '../core/types'

export type ThemeMode = 'system' | 'light' | 'dark'
/** Simple shows what a first mould needs; Advanced shows every setting. */
export type UiMode = 'simple' | 'advanced'
/** The sidebar's tabs, in the order you use them. */
export const SIDEBAR_TABS = ['start', 'pot', 'mould', 'parts', 'review'] as const
export type SidebarTab = (typeof SIDEBAR_TABS)[number]
/** A message at the top of the view: info fades by itself, errors stay until dismissed. */
export interface Notice {
  kind: 'info' | 'error'
  text: string
}

const STORAGE_KEY = 'mud-box-v1'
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

export const DAY_MS = 24 * 60 * 60 * 1000
/** The welcome snooze: a time no more than a day ahead, or 0. */
export function sanitizeSnooze(t: unknown, now = Date.now()): number {
  return typeof t === 'number' && Number.isFinite(t) && t > now ? Math.min(t, now + DAY_MS) : 0
}
/** `?nowelcome` in the address skips the welcome screen (for testing and screenshots). */
const NO_WELCOME = typeof location !== 'undefined' && new URLSearchParams(location.search).has('nowelcome')

/** Plaster parts, PLA pieces laid out as printed, or the whole mould pulled apart. */
export type ViewMode = 'plaster' | 'pieces' | 'assembled'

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
  setShape: (patch: Partial<TestCupParams>) => void
  setTaperedCup: (patch: Partial<TaperedCupParams>) => void
  setMould: (patch: Partial<MouldSettings>) => void
  /** A new design: everything back to its default. */
  newProject: () => void
  /** The mould and its pieces back to their defaults, keeping the pot, its name and the kind of mould. */
  resetMould: () => void
  setTheme: (t: ThemeMode) => void
  setView: (v: ViewMode) => void
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      project: defaultProject(),
      theme: 'system',
      view: 'assembled',
      sidebarTab: 'start',
      uiMode: 'simple',
      helpTips: true,
      printBed: DEFAULT_BED,
      setPrintBed: (printBed) => set({ printBed }),
      welcomeSnoozeUntil: 0,
      welcomeOpen: !NO_WELCOME,
      notice: null,
      setName: (name) => set((s) => ({ project: { ...s.project, name: name.slice(0, 80) } })),
      restoreProject: (project) => set({ project }),
      loadProject: (p) => set({ project: normalizeProject(p) }),
      setSidebarTab: (sidebarTab) => set({ sidebarTab }),
      setUiMode: (uiMode) => set({ uiMode }),
      setHelpTips: (helpTips) => set({ helpTips }),
      setWelcomeSnoozeUntil: (t) => set({ welcomeSnoozeUntil: sanitizeSnooze(t) }),
      setWelcomeOpen: (welcomeOpen) => set({ welcomeOpen }),
      notify: (notice) => set({ notice }),
      setMouldType: (mouldType) => set((s) => ({ project: { ...s.project, mouldType } })),
      setTaperedCup: (patch) =>
        set((s) => ({ project: { ...s.project, taperedCup: sanitizeTaperedCup({ ...s.project.taperedCup, ...patch }) } })),
      setShape: (patch) => set((s) => ({ project: { ...s.project, shape: sanitizeShape({ ...s.project.shape, ...patch }) } })),
      setMould: (patch) => set((s) => ({ project: { ...s.project, mould: sanitizeMould({ ...s.project.mould, ...patch }) } })),
      newProject: () => set({ project: defaultProject() }),
      resetMould: () => set((s) => ({ project: { ...s.project, mould: defaultMould() } })),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
    }),
    {
      name: STORAGE_KEY,
      version: 2,
      // Anyone still on an old default moves to the current one: the wall since version 1, the board and keys since 2.
      migrate: (saved, version) => {
        const p = saved as { project?: { mould?: Record<string, number> } } | undefined
        const mould = p?.project?.mould
        const old = version < 1 ? { boxWallThickness: 1.2, boxFloorThickness: 3, keyDepth: 3 } : { boxFloorThickness: 3, keyDepth: 3 }
        if (mould) for (const [key, was] of Object.entries(old)) if (mould[key] === was) delete mould[key]
        return p as unknown as State
      },
      partialize: (s) => ({ project: s.project, theme: s.theme, view: s.view, sidebarTab: s.sidebarTab, uiMode: s.uiMode, helpTips: s.helpTips, printBed: s.printBed, welcomeSnoozeUntil: s.welcomeSnoozeUntil }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const theme = p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system'
        // 'boxes' was the name of the pieces view before the boxes came apart into pieces.
        const view = p.view === 'plaster' ? 'plaster' : p.view === 'pieces' || (p.view as string) === 'boxes' ? 'pieces' : 'assembled'
        const sidebarTab = SIDEBAR_TABS.includes(p.sidebarTab as SidebarTab) ? (p.sidebarTab as SidebarTab) : current.sidebarTab
        const welcomeSnoozeUntil = sanitizeSnooze(p.welcomeSnoozeUntil)
        return {
          ...current,
          project: normalizeProject(p.project),
          theme,
          view,
          sidebarTab,
          uiMode: resolveUiMode(persisted),
          helpTips: p.helpTips !== false,
          printBed: PRINT_BEDS.includes(p.printBed as PrintBed) ? (p.printBed as PrintBed) : DEFAULT_BED,
          welcomeSnoozeUntil,
          welcomeOpen: !NO_WELCOME && welcomeSnoozeUntil === 0,
        }
      },
    },
  ),
)
