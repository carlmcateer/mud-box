import { useMemo } from 'react'
import { bedWarning } from './core/printBed'
import { useStore } from './state/store'
import { DropZone } from './ui/DropZone'
import { saveEverything } from './ui/files'
import { HelpLayer } from './ui/HelpCard'
import { pieceLabel } from './ui/labels'
import { MouldView } from './ui/MouldView'
import { ProfileEditor } from './ui/ProfileEditor'
import { Sidebar } from './ui/Sidebar'
import { StatsPanel } from './ui/StatsPanel'
import { Toast } from './ui/Toast'
import { TopBar } from './ui/TopBar'
import { useApplyTheme } from './ui/theme'
import { useMould } from './ui/useMould'
import { Welcome } from './ui/Welcome'

export default function App() {
  useApplyTheme()
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const bed = useStore((s) => s.printBed)
  // The amounts of plaster are written on the walls. The name and the guides don't shape anything, so changing them mustn't rebuild the mould.
  const { mouldType, shrinkagePercent, potSource, pot, shape, taperedCup, mould, plaster } = project
  const geometry = useMemo(() => ({ name: '', mouldType, shrinkagePercent, potSource, pot, shape, taperedCup, mould, plaster, guides: [] }), [mouldType, shrinkagePercent, potSource, pot, shape, taperedCup, mould, plaster])
  const { result, busy, error } = useMould(geometry)
  const warnings = useMemo(() => {
    if (!result) return []
    const tooBig = bedWarning(result.pieces, bed, pieceLabel)
    return tooBig ? [...result.warnings, tooBig] : result.warnings
  }, [result, bed])
  const state = { result, busy, error, warnings }
  return (
    <div className="flex h-full flex-col">
      <TopBar onDownload={() => result && void saveEverything(result)} canDownload={!!result && !busy && !error} />
      <HelpLayer />
      {/* Phones: the view on top and the settings below it; wider screens: settings on the left. */}
      <div className="flex min-h-0 flex-1 flex-col md:flex-row">
        <Sidebar {...state} />
        <main className="relative order-first h-[42dvh] min-h-[220px] min-w-0 shrink-0 md:order-none md:h-auto md:min-h-0 md:flex-1 md:shrink">
          {view === 'profile' && <ProfileEditor />}
          {result && view !== 'profile' && <MouldView result={result} project={geometry} view={view} bed={bed} />}
          <div className={`pointer-events-none absolute right-4 hidden md:block ${view === 'profile' ? 'top-8' : 'top-4'}`}>
            <StatsPanel {...state} />
          </div>
          {busy && <div className="absolute right-3 top-3 rounded-md bg-panel px-2 py-1 text-xs text-muted shadow-sm md:hidden">Building…</div>}
          <Toast />
        </main>
      </div>
      <DropZone />
      <Welcome />
    </div>
  )
}
