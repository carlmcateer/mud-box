import { useStore } from './state/store'
import { downloadPieceStls } from './ui/downloads'
import { MouldView } from './ui/MouldView'
import { Sidebar } from './ui/Sidebar'
import { TopBar } from './ui/TopBar'
import { useApplyTheme } from './ui/theme'
import { useMould } from './ui/useMould'

export default function App() {
  useApplyTheme()
  const project = useStore((s) => s.project)
  const view = useStore((s) => s.view)
  const { result, busy, error } = useMould(project)
  return (
    <div className="flex h-full flex-col">
      <TopBar onDownload={() => result && downloadPieceStls(result)} canDownload={!!result && !busy && !error} />
      <div className="flex min-h-0 flex-1 flex-col-reverse md:flex-row">
        <Sidebar result={result} busy={busy} error={error} />
        <main className="relative min-h-[50vh] flex-1">
          {result && <MouldView result={result} view={view} />}
          {busy && <div className="absolute right-3 top-3 rounded-md bg-panel px-2 py-1 text-xs text-muted shadow-sm">Building…</div>}
        </main>
      </div>
    </div>
  )
}
