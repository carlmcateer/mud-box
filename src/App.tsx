import { useEffect, useMemo, useState } from 'react'
import { boxName } from './core/lettering'
import { bedWarning } from './core/printBed'
import { useStore } from './state/store'
import { DropZone } from './ui/DropZone'
import { saveEverything } from './ui/files'
import { HelpLayer } from './ui/HelpCard'
import { pieceLabel } from './ui/labels'
import { ImportDialog } from './ui/ImportDialog'
import { MouldView } from './ui/MouldView'
import { ProfileEditor } from './ui/ProfileEditor'
import { Sidebar } from './ui/Sidebar'
import { StatsPanel } from './ui/StatsPanel'
import { Toast } from './ui/Toast'
import { TopBar } from './ui/TopBar'
import { useApplyTheme } from './ui/theme'
import { useMould } from './ui/useMould'
import { Welcome } from './ui/Welcome'

/** A value once it has stopped changing for a moment. */
function useSettled<T>(value: T, wait: number): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const later = setTimeout(() => setSettled(value), wait)
    return () => clearTimeout(later)
  }, [value, wait])
  return settled
}

export default function App() {
  useApplyTheme()
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const bed = useStore((s) => s.printBed)
  // The name and the amounts of plaster are written on the walls. The guides don't shape anything, so changing them mustn't rebuild the mould.
  const { mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould, seamHeight, plaster } = project
  const wanted = mould.amountsOnWalls ? boxName(project.name) : ''
  const name = useSettled(wanted, 500)
  const geometry = useMemo(() => ({ name, mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould, seamHeight, plaster, guides: [] }), [name, mouldType, shrinkagePercent, potSource, pot, imported, shape, taperedCup, mould, seamHeight, plaster])
  const { result, busy: building, error } = useMould(geometry)
  // While a name is being typed, the walls still have the last one.
  const busy = building || name !== wanted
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
      <ImportDialog />
      <Welcome />
    </div>
  )
}
