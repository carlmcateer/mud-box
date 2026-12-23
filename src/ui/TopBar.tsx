import { Box, Download, Layers, Monitor, Moon, Package, Sun } from 'lucide-react'
import { useStore, type ThemeMode, type ViewMode } from '../state/store'
import { Button, Segmented } from './controls'

const THEME_NEXT: Record<ThemeMode, ThemeMode> = { system: 'light', light: 'dark', dark: 'system' }

export function TopBar({ onDownload, canDownload }: { onDownload: () => void; canDownload: boolean }) {
  const view = useStore((s) => s.view)
  const theme = useStore((s) => s.theme)
  const { setView, setTheme } = useStore.getState()
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:h-14 md:flex-nowrap md:py-0">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 md:w-[276px] md:flex-none">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="h-8 w-8 rounded-lg" />
        <div className="min-w-0">
          <div className="text-[13px] font-semibold leading-tight tracking-tight">Mud Box</div>
          <div className="truncate text-xs text-muted" title={`Built ${__BUILD_DATE__}`}>
            Slip-casting mould boxes
          </div>
        </div>
      </div>
      <div className="order-last flex w-full justify-center md:order-none md:w-auto md:flex-1">
        <Segmented<ViewMode>
          value={view}
          onChange={setView}
          options={[
            { value: 'plaster', label: <><Layers size={15} /> Plaster</>, title: 'The finished plaster mould, opened up' },
            { value: 'pieces', label: <><Box size={15} /> Pieces</>, title: 'The PLA pieces, laid out as printed' },
            { value: 'assembled', label: <><Package size={15} /> Assembled</>, title: 'Poured plaster in its boards, walls and clips' },
          ]}
        />
      </div>
      <div className="flex items-center gap-1.5">
        <Button variant="ghost" title={`Theme: ${theme}`} onClick={() => setTheme(THEME_NEXT[theme])}>
          {theme === 'system' ? <Monitor size={16} /> : theme === 'light' ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
        <Button variant="primary" onClick={onDownload} disabled={!canDownload} title="Download one STL per piece">
          <Download size={15} /> <span className="hidden sm:inline">Download </span>STLs
        </Button>
      </div>
    </header>
  )
}
