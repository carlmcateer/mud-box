import { AlertTriangle, Box, ClipboardCheck, Cylinder, Download, Droplets, FilePlus2, Flag, FolderOpen, KeyRound, Layers, ListChecks, Paperclip, Printer, Puzzle, RotateCcw, Save, Scissors, Shapes, Wind } from 'lucide-react'
import type { ReactNode } from 'react'
import { BOX_SIZES, defaultMould, defaultShape, defaultTaperedCup, MAX_KEY_SLOPE, maxEdgeChamfer } from '../core/defaults'
import { fitsBed, PRINT_BEDS } from '../core/printBed'
import type { BlockShape, BoxSize, FootStyle, MouldResult, MouldSettings } from '../core/types'
import { docsPageUrl } from '../help/topics'
import { warningDocs } from '../help/warnings'
import { useStore, type SidebarTab } from '../state/store'
import { Adv, Button, Check, NumberField, Row, Section, Segmented } from './controls'
import { downloadEverything, downloadPiece } from './downloads'
import { pickSession, saveSession } from './files'
import { PART_LABEL, pieceLabel, SHARING_NOTE } from './labels'

const fmt = (n: number) => n.toFixed(0)
const round = (n: number) => Math.round(n * 10) / 10

const TABS: { id: SidebarTab; label: string; icon: ReactNode }[] = [
  { id: 'start', label: 'Start', icon: <Flag size={16} /> },
  { id: 'pot', label: 'Pot', icon: <Cylinder size={16} /> },
  { id: 'mould', label: 'Mould', icon: <Box size={16} /> },
  { id: 'parts', label: 'Parts', icon: <Puzzle size={16} /> },
  { id: 'review', label: 'Review', icon: <ClipboardCheck size={16} /> },
]

function TabBar({ warnings }: { warnings: number }) {
  const tab = useStore((s) => s.sidebarTab)
  const setTab = useStore((s) => s.setSidebarTab)
  /** Arrow keys move between tabs, as a tab list should. */
  const move = (by: number) => {
    const next = TABS[(TABS.findIndex((t) => t.id === tab) + by + TABS.length) % TABS.length].id
    setTab(next)
    document.getElementById(`tab-${next}`)?.focus()
  }
  return (
    <div
      role="tablist"
      aria-label="Settings"
      className="grid shrink-0 grid-cols-5 border-b border-line bg-panel"
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') move(1)
        if (e.key === 'ArrowLeft') move(-1)
      }}
    >
      {TABS.map((t) => {
        const active = tab === t.id
        return (
          <button
            key={t.id}
            id={`tab-${t.id}`}
            type="button"
            role="tab"
            aria-selected={active}
            aria-controls="settings-panel"
            tabIndex={active ? 0 : -1}
            onClick={() => setTab(t.id)}
            className={`relative flex flex-col items-center gap-1 px-0.5 pb-2 pt-2.5 text-[11px] leading-none transition ${active ? 'font-semibold text-accent' : 'text-muted hover:text-fg'}`}
          >
            <span className="relative">
              {t.icon}
              {t.id === 'review' && warnings > 0 && <span className="absolute -right-1.5 -top-1 h-2 w-2 rounded-full bg-warn" title={`${warnings} to check`} />}
            </span>
            <span className="whitespace-nowrap">{t.label}</span>
            {active && <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />}
          </button>
        )
      })}
    </div>
  )
}

const Hint = ({ children }: { children: ReactNode }) => <p className="text-[11px] leading-snug text-muted">{children}</p>

export interface MouldState {
  result: MouldResult | null
  busy: boolean
  error: string | null
  warnings: string[]
}

export function Sidebar(state: MouldState) {
  const tab = useStore((s) => s.sidebarTab)
  return (
    <aside className="flex min-h-0 w-full flex-1 flex-col border-t border-line bg-panel md:h-full md:w-[300px] md:flex-none md:shrink-0 md:border-r md:border-t-0">
      <TabBar warnings={state.warnings.length + (state.error ? 1 : 0)} />
      <div id="settings-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className="scroll-thin relative min-h-0 flex-1 overflow-y-auto">
        {tab === 'start' && <StartTab />}
        {tab === 'pot' && <PotTab draftAngle={state.result?.draftAngle ?? null} />}
        {tab === 'mould' && <MouldTab />}
        {tab === 'parts' && <PartsTab />}
        {tab === 'review' && <ReviewTab {...state} />}
      </div>
      {/* A rule of the app: this one stays in view, whichever tab is open. */}
      <p className="shrink-0 border-t border-warn/40 bg-warn/10 px-3 py-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] text-[11px] leading-snug">
        <strong>Before pouring:</strong> coat every face the plaster touches with mould release.
      </p>
    </aside>
  )
}

function StartTab() {
  const mouldType = useStore((s) => s.project.mouldType)
  const printBed = useStore((s) => s.printBed)
  const { setMouldType, setPrintBed, newProject } = useStore.getState()
  return (
    <>
      <Section title="Your design" icon={<Save size={15} />} help="start.design">
        <div className="grid grid-cols-3 gap-1.5">
          <Button onClick={newProject}>
            <FilePlus2 size={14} /> New
          </Button>
          <Button onClick={pickSession}>
            <FolderOpen size={14} /> Open…
          </Button>
          <Button onClick={saveSession}>
            <Save size={14} /> Save
          </Button>
        </div>
        <Hint>You can also drop a saved design onto the window.</Hint>
      </Section>
      <Section title="Kind of mould" icon={<Shapes size={15} />} help="start.mouldType">
        <div className="space-y-1.5" role="radiogroup" aria-label="Kind of mould">
          <Choice active={mouldType === 'one-piece'} title="One-piece" detail="One block of plaster. For straight, tapered cups. The easiest first test." onSelect={() => setMouldType('one-piece')} />
          <Choice active={mouldType === 'three-part'} title="Three-part" detail="Two sides and a foot. For cups with a belly and a foot ring." onSelect={() => setMouldType('three-part')} />
        </div>
      </Section>
      <Section title="Printer size" icon={<Printer size={15} />} help="start.printer">
        <Row label="Bed and height">
          <select
            aria-label="Printer size"
            value={printBed}
            onChange={(e) => setPrintBed(Number(e.target.value) as (typeof PRINT_BEDS)[number])}
            className="rounded-md border border-line bg-panel-2 px-2 py-1 text-xs outline-none focus:border-accent"
          >
            {PRINT_BEDS.map((b) => (
              <option key={b} value={b}>
                {b} mm
              </option>
            ))}
          </select>
        </Row>
      </Section>
    </>
  )
}

function Choice({ active, title, detail, onSelect }: { active: boolean; title: string; detail: string; onSelect: () => void }) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={`w-full rounded-lg border p-2.5 text-left transition ${active ? 'border-accent bg-accent-soft' : 'border-line hover:bg-panel-2'}`}
    >
      <span className="block text-xs font-semibold">{title}</span>
      <span className="mt-0.5 block text-[11px] leading-snug text-muted">{detail}</span>
    </button>
  )
}

function PotTab({ draftAngle }: { draftAngle: number | null }) {
  const shape = useStore((s) => s.project.shape)
  const mould = useStore((s) => s.project.mould)
  const cup = useStore((s) => s.project.taperedCup)
  const onePiece = useStore((s) => s.project.mouldType === 'one-piece')
  const { setShape, setTaperedCup, setMould } = useStore.getState()
  return (
    <>
      {onePiece ? (
        <Section title="Tapered cup" icon={<Cylinder size={15} />} help="pot.draft">
          <NumberField label="Height" help="pot.height" unit="mm" value={cup.height} min={20} max={200} onChange={(v) => setTaperedCup({ height: v })} />
          <NumberField label="Rim diameter" help="pot.diameters" unit="mm" value={round(cup.rimDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ rimDiameter: v })} />
          <NumberField label="Foot diameter" help="pot.draft" unit="mm" value={round(cup.footDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ footDiameter: v })} />
          <Adv inUse={cup.footRadius !== defaultTaperedCup().footRadius}>
            <NumberField label="Foot edge radius" help="pot.footEdge" unit="mm" value={round(cup.footRadius)} min={1} max={15} step={0.5} onChange={(v) => setTaperedCup({ footRadius: v })} />
          </Adv>
          {draftAngle != null && <p className="text-xs text-muted">Slope: {draftAngle.toFixed(1)}° all round. It needs at least 3° to pull out.</p>}
        </Section>
      ) : (
        <>
          <Section title="Cup shape" icon={<Cylinder size={15} />}>
            <NumberField label="Height" help="pot.height" unit="mm" value={shape.height} min={20} max={300} onChange={(v) => setShape({ height: v })} />
            <NumberField label="Rim diameter" help="pot.diameters" unit="mm" value={shape.rimDiameter} min={10} max={250} onChange={(v) => setShape({ rimDiameter: v })} />
            <NumberField label="Belly diameter" help="pot.belly" unit="mm" value={shape.bellyDiameter} min={10} max={250} onChange={(v) => setShape({ bellyDiameter: v })} />
            <NumberField label="Belly height" help="pot.belly" unit="mm" value={round(shape.bellyHeight)} min={round(shape.height * 0.1)} max={round(shape.height * 0.9)} onChange={(v) => setShape({ bellyHeight: v })} />
            <NumberField label="Foot diameter" help="pot.diameters" unit="mm" value={shape.footDiameter} min={10} max={250} onChange={(v) => setShape({ footDiameter: v })} />
          </Section>
          <Section title="Foot" icon={<Layers size={15} />}>
            <Row label="Foot part" help="pot.footStyle">
              <Segmented<FootStyle>
                size="sm"
                value={mould.footStyle}
                onChange={(v) => setMould({ footStyle: v })}
                options={[
                  { value: 'outside', label: 'Outside' },
                  { value: 'inset', label: 'Inset' },
                ]}
              />
            </Row>
            <NumberField label="Foot ring depth" help="pot.footRing" unit="mm" value={round(shape.footRingDepth)} min={0} max={15} step={0.5} onChange={(v) => setShape({ footRingDepth: v })} />
            <Adv inUse={shape.footRingWidth !== defaultShape().footRingWidth}>
              <NumberField label="Foot ring width" help="pot.footRing" unit="mm" value={round(shape.footRingWidth)} min={2} max={round(shape.footDiameter / 2 - 3)} step={0.5} onChange={(v) => setShape({ footRingWidth: v })} />
            </Adv>
          </Section>
        </>
      )}
      <Section title="Slip well" icon={<Droplets size={15} />} help="pot.slipWell">
        <NumberField label="Well height" help="pot.slipWell" unit="mm" value={mould.galleryHeight} min={5} max={60} onChange={(v) => setMould({ galleryHeight: v })} />
        <Adv inUse={mould.galleryLedge !== defaultMould().galleryLedge}>
          <NumberField label="Trimming ledge" help="pot.ledge" unit="mm" value={mould.galleryLedge} min={0} max={15} step={0.5} onChange={(v) => setMould({ galleryLedge: v })} />
        </Adv>
      </Section>
    </>
  )
}

/** Whether any of these mould settings differs from its default, so Simple mode must still show it. */
const changed = (m: MouldSettings, ...keys: (keyof MouldSettings)[]) => {
  const d = defaultMould()
  return keys.some((k) => m[k] !== d[k])
}

function boxHint(size: BoxSize, onePiece: boolean, inset: boolean): string {
  const box = BOX_SIZES.find((b) => b.name === size)
  if (!box) return 'Its walls and clips may not fit another design.'
  return `Plaster ${box.width} mm across and ${onePiece ? `${box.depth} mm deep` : `${box.height} mm tall`}. Its walls and clips fit any design in this size, if the other mould and part settings match.${!onePiece && inset ? ' An inset foot has its own walls, which follow the foot diameter.' : ''}`
}

function MouldTab() {
  const mould = useStore((s) => s.project.mould)
  const onePiece = useStore((s) => s.project.mouldType === 'one-piece')
  const { setMould, resetMould } = useStore.getState()
  return (
    <>
      <Section title="Plaster block" icon={<Box size={15} />}>
        <Row label="Shape" help="mould.blockShape">
          <Segmented<BlockShape>
            size="sm"
            value={mould.blockShape}
            onChange={(v) => setMould({ blockShape: v })}
            options={[
              { value: 'box', label: 'Box' },
              { value: 'octagon', label: 'Octagon' },
              { value: 'round', label: 'Round' },
            ]}
          />
        </Row>
        <div className="space-y-1.5">
          <Row label="Box size" help="mould.boxSize">
            <Segmented<BoxSize>
              size="sm"
              value={mould.boxSize}
              onChange={(v) => setMould({ boxSize: v })}
              options={[
                { value: 'fit', label: 'Fit' },
                { value: 'small', label: 'S' },
                { value: 'medium', label: 'M' },
                { value: 'large', label: 'L' },
              ]}
            />
          </Row>
          <Hint>{boxHint(mould.boxSize, onePiece, mould.footStyle === 'inset')}</Hint>
        </div>
        <NumberField label="Plaster thickness" help="mould.plasterThickness" unit="mm" value={mould.plasterThickness} min={15} max={80} onChange={(v) => setMould({ plasterThickness: v })} />
        <Adv inUse={changed(mould, 'edgeChamfer')}>
          <NumberField label="Edge chamfer" help="mould.chamfer" unit="mm" value={round(mould.edgeChamfer)} min={0} max={Math.floor(maxEdgeChamfer(mould) * 2) / 2} step={0.5} onChange={(v) => setMould({ edgeChamfer: v })} />
        </Adv>
        <Adv inUse={changed(mould, 'sandingAllowance')}>
          <NumberField label="Sanding allowance" help="mould.sanding" unit="mm" value={mould.sandingAllowance} min={1} max={20} step={0.5} onChange={(v) => setMould({ sandingAllowance: v })} />
        </Adv>
      </Section>
      {!onePiece && (
        <Section title="Keys" icon={<KeyRound size={15} />} help="mould.keys" advanced={{ inUse: changed(mould, 'keyRadius', 'keyDepth', 'keyClearance', 'keyInset') }}>
          <NumberField label="Key radius" help="mould.keys" unit="mm" value={round(mould.keyRadius)} min={2} max={38} step={0.5} onChange={(v) => setMould({ keyRadius: v })} />
          <NumberField label="Key depth" help="mould.keys" unit="mm" value={round(mould.keyDepth)} min={0.5} max={Math.floor(mould.keyRadius * MAX_KEY_SLOPE * 10) / 10} step={0.1} onChange={(v) => setMould({ keyDepth: v })} />
          <NumberField label="Key clearance" help="mould.keyClearance" unit="mm" value={mould.keyClearance} min={0} max={1.5} step={0.05} onChange={(v) => setMould({ keyClearance: v })} />
          <NumberField label="Key inset" help="mould.keyInset" unit="mm" value={round(mould.keyInset)} min={4} max={mould.plasterThickness} step={0.5} onChange={(v) => setMould({ keyInset: v })} />
        </Section>
      )}
      <div className="p-4">
        <Button onClick={resetMould} className="w-full">
          <RotateCcw size={14} /> Reset mould and parts
        </Button>
        <p className="mt-1.5 text-center text-[11px] text-muted">Keeps your pot’s shape. Undo brings the settings back.</p>
      </div>
    </>
  )
}

function PartsTab() {
  const mould = useStore((s) => s.project.mould)
  const onePiece = useStore((s) => s.project.mouldType === 'one-piece')
  const { setMould } = useStore.getState()
  return (
    <>
      <Section title="Clips" icon={<Paperclip size={15} />} help="parts.clips">
        <NumberField label="Clip clearance" help="parts.clipClearance" unit="mm" value={mould.clipClearance} min={0.05} max={0.5} step={0.05} onChange={(v) => setMould({ clipClearance: v })} />
        <Check label="Brim ears" help="parts.brimEars" checked={mould.clipBrimEars} onChange={(v) => setMould({ clipBrimEars: v })} />
      </Section>
      <Section title="Air release" icon={<Wind size={15} />} help="parts.airRelease">
        <Check label="Air valve" help="parts.airRelease" checked={mould.airRelease} onChange={(v) => setMould({ airRelease: v })} />
        {mould.airRelease && (
          <>
            <NumberField label="Socket width" help="parts.airSocket" unit="mm" value={mould.airSocketDiameter} min={10} max={30} step={0.5} onChange={(v) => setMould({ airSocketDiameter: v })} />
            <div className="rounded-lg border border-line bg-panel-2 p-2.5 text-[11px] leading-snug text-muted">
              <strong className="text-fg">Take care with air.</strong> Walls off first, eye protection on, and the block facing away from you on something soft. Use a regulator: start at 5 psi in short bursts, 15 psi at most.{' '}
              <a href={docsPageUrl('pouring-and-casting#air')} target="_blank" rel="noreferrer" className="font-medium text-accent hover:underline">
                How to use it →
              </a>
            </div>
            {!onePiece && <Hint>Only the foot board has it. On the sides it would mark the pot.</Hint>}
          </>
        )}
      </Section>
      <Section title="Board and walls" icon={<Layers size={15} />} advanced={{ inUse: changed(mould, 'boxWallThickness', 'boxFloorThickness') }}>
        <NumberField label="Wall thickness" help="parts.walls" unit="mm" value={mould.boxWallThickness} min={0.8} max={5} step={0.1} onChange={(v) => setMould({ boxWallThickness: v })} />
        <NumberField label="Board thickness" help="parts.board" unit="mm" value={mould.boxFloorThickness} min={2.5} max={10} step={0.1} onChange={(v) => setMould({ boxFloorThickness: v })} />
      </Section>
      <Section title="Relief cuts" icon={<Scissors size={15} />} help="parts.relief" advanced={{ inUse: changed(mould, 'reliefCutWidth', 'reliefSkin') }}>
        <NumberField label="Cut width" help="parts.relief" unit="mm" value={mould.reliefCutWidth} min={0.4} max={3} step={0.1} onChange={(v) => setMould({ reliefCutWidth: v })} />
        <NumberField label="Skin" help="parts.relief" unit="mm" value={round(mould.reliefSkin)} min={0.4} max={round(mould.boxFloorThickness - 0.5)} step={0.1} onChange={(v) => setMould({ reliefSkin: v })} />
      </Section>
    </>
  )
}

/** One warning, with a link to what to do about it. */
export function Warning({ text, error = false }: { text: string; error?: boolean }) {
  return (
    <div className={`flex gap-2 rounded-lg border bg-panel/90 p-2.5 text-[11.5px] leading-snug ${error ? 'border-danger/50 text-danger' : 'border-warn/50 text-warn'}`}>
      <AlertTriangle size={14} className="mt-px shrink-0" />
      <span>
        {text}{' '}
        <a href={docsPageUrl(warningDocs(text))} target="_blank" rel="noreferrer" className="whitespace-nowrap font-medium underline">
          What to do →
        </a>
      </span>
    </div>
  )
}

const STEPS = (onePiece: boolean, inset: boolean, air: boolean): string[] => [
  'Print every piece the way up it comes. Push a handle down through each clip jaw until it snaps.',
  'Close two walls round the board, so its edge sits in their groove, and slide a clip down each rail.',
  `Coat every face the plaster will touch with mould release.${air ? ' Smear the air plug and its seat with petroleum jelly and press it in flush.' : ''}`,
  'Pour plaster to the top of the walls and let it set.',
  'Pull the clips up. Turn the key on a clip handle in the slots of each seam to spread the walls, then pull them off sideways.',
  `Lift the plaster off the board.${air ? (onePiece ? ' The air valve can help.' : ' On the foot, the air valve can help.') : ''} Sand the raised back down to the chamfer, and let the plaster dry fully.`,
  ...(onePiece ? [] : [inset ? 'Close the sides round the foot, so their ridge sits in its groove, and strap them.' : 'Stand the sides on the foot and strap them.']),
]

function ReviewTab({ result, busy, error, warnings }: MouldState) {
  const project = useStore((s) => s.project)
  const bed = useStore((s) => s.printBed)
  const onePiece = project.mouldType === 'one-piece'
  const ready = !!result && !busy && !error
  return (
    <>
      <Section title="Checks" icon={<AlertTriangle size={15} />} help="review.checks">
        {error && <Warning error text={`Couldn’t build the mould: ${error}`} />}
        {warnings.map((w) => (
          <Warning key={w} text={w} />
        ))}
        {!error && warnings.length === 0 && <p className="text-xs text-muted">{result ? 'No problems found.' : 'Building…'}</p>}
      </Section>
      {result && (
        <Section title="What to print" icon={<Printer size={15} />} help="review.printList">
          <ul className={`divide-y divide-line text-xs tabular-nums ${busy ? 'opacity-60' : ''}`}>
            {result.pieces.map((p) => (
              <li key={p.name} className="flex items-center gap-2 py-1.5">
                <span className="w-6 shrink-0 font-semibold">{p.count}×</span>
                <span className="min-w-0 flex-1">
                  {pieceLabel(p.name)}
                  <span className={`block text-[11px] ${fitsBed(p.size, bed) ? 'text-muted' : 'text-danger'}`}>{p.size.map(fmt).join(' × ')} mm</span>
                </span>
                <Button variant="ghost" title={`Download the ${pieceLabel(p.name).toLowerCase()} STL`} disabled={!ready} onClick={() => downloadPiece(p)}>
                  <Download size={14} />
                </Button>
              </li>
            ))}
          </ul>
          <Button variant="primary" className="w-full" help="export.download" disabled={!ready} onClick={() => downloadEverything(project, result)}>
            <Download size={14} /> Download everything
          </Button>
        </Section>
      )}
      {result && (
        <Section title="Plaster to pour" icon={<Droplets size={15} />} help="review.plaster">
          <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-xs tabular-nums">
            {result.parts.map((p) => (
              <div key={p.name} className="contents">
                <dt className="text-muted">{PART_LABEL[p.name]}</dt>
                <dd className="text-right">{fmt(p.pouredVolume / 1000)} cm³</dd>
              </div>
            ))}
          </dl>
          <Hint>{SHARING_NOTE[project.mouldType]}</Hint>
        </Section>
      )}
      <Section title="From print to pot" icon={<ListChecks size={15} />} help="review.steps">
        <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-snug text-muted">
          {STEPS(onePiece, project.mould.footStyle === 'inset', project.mould.airRelease).map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
        <a href={docsPageUrl('pouring-and-casting')} target="_blank" rel="noreferrer" className="inline-block text-xs font-medium text-accent hover:underline">
          The full guide →
        </a>
      </Section>
    </>
  )
}
