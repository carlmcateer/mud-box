import { useEffect, useState } from 'react'
import { useStore } from '../state/store'

const media = () => window.matchMedia('(prefers-color-scheme: dark)')

/** The effective theme ('light' | 'dark'), following the OS when the mode is 'system'. */
export function useResolvedTheme(): 'light' | 'dark' {
  const mode = useStore((s) => s.theme)
  const [osDark, setOsDark] = useState(() => media().matches)
  useEffect(() => {
    const m = media()
    const on = () => setOsDark(m.matches)
    m.addEventListener('change', on)
    return () => m.removeEventListener('change', on)
  }, [])
  return mode === 'system' ? (osDark ? 'dark' : 'light') : mode
}

/** Keeps the `dark` class on <html> in sync. */
export function useApplyTheme() {
  const t = useResolvedTheme()
  useEffect(() => {
    document.documentElement.classList.toggle('dark', t === 'dark')
  }, [t])
}
