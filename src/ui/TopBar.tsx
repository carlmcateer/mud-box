import { Box, Download, FolderOpen, Info, Layers, Monitor, Moon, Package, Redo2, Save, SlidersHorizontal, Sun, Spline, Undo2 } from 'lucide-react'
import { useState } from 'react'
import { redo, undo, useHistory } from '../state/history'
import { useStore, type ThemeMode, type ViewMode } from '../state/store'
import { About } from './About'
import { Button, Segmented } from './controls'
import { pickSession, saveSession } from './files'

const THEME_NEXT: Record<ThemeMode, ThemeMode> = { system: 'light', light: 'dark', dark: 'system' }

export function TopBar({ onDownload, canDownload }: { onDownload: () => void; canDownload: boolean }) {
  const view = useStore((s) => s.view)
  const theme = useStore((s) => s.theme)
  const uiMode = useStore((s) => s.uiMode)
  const name = useStore((s) => s.project.name)
  const { setView, setTheme, setUiMode, setName } = useStore.getState()
  const { canUndo, canRedo } = useHistory()
  const [about, setAbout] = useState(false)
  const advanced = uiMode === 'advanced'
  return (
    <header className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-line bg-panel px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))] md:h-14 md:flex-nowrap md:py-0">
      <div className="flex min-w-0 flex-1 items-center gap-2.5 lg:w-[276px] lg:flex-none">
        <img src={`${import.meta.env.BASE_URL}icon.svg`} alt="" className="h-8 w-8 rounded-lg" />
        <div className="min-w-0 flex-1">
          <div className="text-[13px] font-semibold leading-tight tracking-tight">Mud Box{__PREVIEW__ && <span className="ml-1.5 rounded bg-warn px-1 py-px align-middle text-[9px] font-semibold uppercase tracking-wide text-white" title="A preview of the next version. Your design here is saved apart from the live app.">Preview</span>}</div>
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-label="Design name"
            className="w-full truncate rounded bg-transparent text-xs text-muted outline-none hover:text-fg focus:text-fg"
          />
        </div>
      </div>
      {/* Phones: the view switcher gets its own row under the title. */}
      <div className="order-last flex w-full justify-center md:order-none md:w-auto md:flex-1">
        <Segmented<ViewMode>
          value={view}
          onChange={setView}
          options={[
            { value: 'profile', help: 'view.profile', label: <><Spline size={15} className="hidden sm:block" /> Profile</> },
            { value: 'plaster', help: 'view.plaster', label: <><Layers size={15} className="hidden sm:block" /> Plaster</> },
            { value: 'pieces', help: 'view.pieces', label: <><Box size={15} className="hidden sm:block" /> Pieces</> },
            { value: 'assembled', help: 'view.assembled', label: <><Package size={15} className="hidden sm:block" /> Assembled</> },
          ]}
        />
      </div>
      <div className="flex items-center gap-0.5 md:gap-1">
        <Button variant="ghost" title="Undo (⌘Z / Ctrl+Z)" onClick={undo} disabled={!canUndo}>
          <Undo2 size={16} />
        </Button>
        {/* Open and Save are in the Start tab too, so narrow screens drop them here. */}
        <div className="hidden items-center md:flex">
          <Button variant="ghost" title="Redo (⇧⌘Z / Ctrl+Y)" onClick={redo} disabled={!canRedo}>
            <Redo2 size={16} />
          </Button>
        </div>
        <div className="hidden items-center lg:flex">
          <Button variant="ghost" title="Open a saved design" onClick={pickSession}>
            <FolderOpen size={16} />
          </Button>
          <Button variant="ghost" title="Save this design as a file" onClick={saveSession}>
            <Save size={16} />
          </Button>
        </div>
        <div className="hidden xl:block">
          <Segmented
            size="sm"
            value={uiMode}
            onChange={setUiMode}
            options={[
              { value: 'simple', label: 'Simple', help: 'ui.mode' },
              { value: 'advanced', label: 'Advanced', help: 'ui.mode' },
            ]}
          />
        </div>
        <Button
          variant={advanced ? 'default' : 'ghost'}
          className={`xl:hidden ${advanced ? '!border-accent !text-accent' : ''}`}
          title={advanced ? 'Advanced mode: switch to Simple' : 'Simple mode: switch to Advanced'}
          onClick={() => setUiMode(advanced ? 'simple' : 'advanced')}
        >
          <SlidersHorizontal size={16} />
        </Button>
        <Button variant="ghost" title={`Theme: ${theme}`} onClick={() => setTheme(THEME_NEXT[theme])} className="hidden sm:inline-flex">
          {theme === 'system' ? <Monitor size={16} /> : theme === 'light' ? <Sun size={16} /> : <Moon size={16} />}
        </Button>
        <Button variant="ghost" title="About Mud Box" onClick={() => setAbout(true)}>
          <Info size={16} />
        </Button>
        <Button variant="primary" onClick={onDownload} disabled={!canDownload} className="ml-1" title="Download everything" help="export.download">
          <Download size={15} /> <span className="hidden sm:inline">Download</span>
        </Button>
      </div>
      {about && <About onClose={() => setAbout(false)} />}
    </header>
  )
}
