import { create } from 'zustand'
import { persist } from 'zustand/middleware'
import { defaultProject, normalizeProject, sanitizeMould, sanitizeShape } from '../core/defaults'
import type { MouldSettings, Project, TestCupParams } from '../core/types'

export type ThemeMode = 'system' | 'light' | 'dark'
/** Plaster parts, boxes laid out as printed, or the whole mould pulled apart. */
export type ViewMode = 'plaster' | 'boxes' | 'assembled'

interface State {
  project: Project
  theme: ThemeMode
  view: ViewMode
  setShape: (patch: Partial<TestCupParams>) => void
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
      setShape: (patch) => set((s) => ({ project: { ...s.project, shape: sanitizeShape({ ...s.project.shape, ...patch }) } })),
      setMould: (patch) => set((s) => ({ project: { ...s.project, mould: sanitizeMould({ ...s.project.mould, ...patch }) } })),
      reset: () => set({ project: defaultProject() }),
      setTheme: (theme) => set({ theme }),
      setView: (view) => set({ view }),
    }),
    {
      name: 'mud-box-v1',
      partialize: (s) => ({ project: s.project, theme: s.theme, view: s.view }),
      merge: (persisted, current) => {
        const p = (persisted ?? {}) as Partial<State>
        const theme = p.theme === 'light' || p.theme === 'dark' ? p.theme : 'system'
        const view = p.view === 'plaster' || p.view === 'boxes' ? p.view : 'assembled'
        return { ...current, project: normalizeProject(p.project), theme, view }
      },
    },
  ),
)
