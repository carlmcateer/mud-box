import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultProject, normalizeProject, sanitizeMould, sanitizeShape, sanitizeTaperedCup } from '../core/defaults'
import type { MouldSettings, MouldType, Project, TaperedCupParams, TestCupParams } from '../core/types'

export type ThemeMode = 'system' | 'light' | 'dark'
/** Plaster parts, PLA pieces laid out as printed, or the whole mould pulled apart. */
export type ViewMode = 'plaster' | 'pieces' | 'assembled'

interface State {
  project: Project
  theme: ThemeMode
  view: ViewMode
  setMouldType: (t: MouldType) => void
  setShape: (patch: Partial<TestCupParams>) => void
  setTaperedCup: (patch: Partial<TaperedCupParams>) => void
  setMould: (patch: Partial<MouldSettings>) => void
  reset: () => void
  setTheme: (t: ThemeMode) => void
  setView: (v: ViewMode) => void
}

export const useStore = create<State>()(
  persist(
    (set) => ({
      project: defaultProject(),
      theme: 'system',
      view: 'assembled',
      setMouldType: (mouldType) => set((s) => ({ project: { ...s.project, mouldType } })),
      setTaperedCup: (patch) =>
        set((s) => ({ project: { ...s.project, taperedCup: sanitizeTaperedCup({ ...s.project.taperedCup, ...patch }) } })),
      setShape: (patch) => set((s) => ({ project: { ...s.project, shape: sanitizeShape({ ...s.project.shape, ...patch }) } })),
      setMould: (patch) => set((s) => ({ project: { ...s.project, mould: sanitizeMould({ ...s.project.mould, ...patch }) } })),
      reset: () => set((s) => ({ project: { ...defaultProject(), mouldType: s.project.mouldType } })),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
    }),
    {
      name: 'mud-box-v1',
      version: 1,
      // Version 0 saved the old 1.2 mm wall default; move anyone still on it to the current default.
      migrate: (saved) => {
        const p = saved as { project?: { mould?: { boxWallThickness?: number } } } | undefined
        if (p?.project?.mould?.boxWallThickness === 1.2) delete p.project.mould.boxWallThickness
        return p as unknown as State
      },
      partialize: (s) => ({ project: s.project, theme: s.theme, view: s.view }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const theme = p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system'
        // 'boxes' was the name of the pieces view before the boxes came apart into pieces.
        const view = p.view === 'plaster' ? 'plaster' : p.view === 'pieces' || (p.view as string) === 'boxes' ? 'pieces' : 'assembled'
        return { ...current, project: normalizeProject(p.project), theme, view }
      },
    },
  ),
)
