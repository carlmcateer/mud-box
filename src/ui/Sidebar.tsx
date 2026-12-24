import { AlertTriangle, Coffee, Box, ClipboardCheck, Cylinder, Download, Droplets, FilePlus2, Flag, FolderOpen, KeyRound, Layers, Link, ListChecks, Paperclip, Plus, Printer, Puzzle, RotateCcw, Ruler, Save, Scissors, Shapes, Spline, Trash2, Tornado, Unlink, Waves, Wind } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { RELIEF_CUTS, BOX_SIZES, defaultMould, defaultShape, defaultTaperedCup, MAX_KEY_SLOPE, MIN_DRAFT, maxEdgeChamfer, POINTS, PRESETS, RING_POINTS, FOOT } from '../core/defaults'
import { bedLabel, fitsBed, PRINT_BEDS, printerFor, printersFor } from '../core/printBed'
import { buildProfile } from '../core/profile'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { castScale, firedOutline, POT_SIZE, ringDepth } from '../core/pot'
import type { BlockShape, BoxSize, FootStyle, TwistSettings, MouldResult, MouldSettings } from '../core/types'
import { docsPageUrl } from '../help/topics'
import { warningDocs } from '../help/warnings'
import { useStore, type SidebarTab } from '../state/store'
import { Adv, Button, Check, NumberField, Row, Section, Segmented } from './controls'
import { helpHover, HelpTip } from './HelpCard'
import { downloadEverything, downloadPiece, downloadPlates, downloadPrototype } from './downloads'
import { pickSession, saveSession } from './files'
import { TextureTab } from './TextureTab'
import { PART_LABEL, pieceLabel, sharingNote } from './labels'

const fmt = (n: number) => n.toFixed(0)
const round = (n: number) => Math.round(n * 10) / 10

const TABS: { id: SidebarTab; label: string; icon: ReactNode }[] = [
  { id: 'start', label: 'Start', icon: <Flag size={16} /> },
  { id: 'form', label: 'Form', icon: <Spline size={16} /> },
  { id: 'texture', label: 'Texture', icon: <Waves size={16} /> },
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
      className="grid shrink-0 grid-cols-6 border-b border-line bg-panel"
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
        {tab === 'form' && <FormTab draftAngle={state.result?.draftAngle ?? null} />}
        {tab === 'texture' && <TextureTab />}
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
          <Choice active={mouldType === 'one-piece'} title="One-piece" detail="One block of plaster. For shapes that widen all the way up. The easiest first test." onSelect={() => setMouldType('one-piece')} />
          <Choice active={mouldType === 'three-part'} title="Three-part" detail="Two sides and a foot. For any shape that gets wider and narrower." onSelect={() => setMouldType('three-part')} />
          <Choice active={mouldType === 'four-part'} title="Four-part" detail="Three sides and a foot. Textures let go more easily, so they need no fade at the seams." onSelect={() => setMouldType('four-part')} />
          <Choice active={mouldType === 'five-part'} title="Five-part" detail="Four sides and a foot. For the boldest textures. More to print, pour and strap together." onSelect={() => setMouldType('five-part')} />
        </div>
      </Section>
      <Section title="Printer size" icon={<Printer size={15} />} help="start.printer">
        <Row label="Bed and height">
          <select
            aria-label="Printer size"
            value={printBed}
            onChange={(e) => setPrintBed(PRINT_BEDS.find((b) => String(b) === e.target.value)!)}
            className="rounded-md border border-line bg-panel-2 px-2 py-1 text-xs outline-none focus:border-accent"
          >
            {PRINT_BEDS.map((b) => (
              <option key={b} value={b}>
                {b === 'h2d' ? 'Bambu H2D' : `${b} mm`}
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

/** Clay shrinkage and, given the fired width of a built-in cup, how wide the mould makes it. */
function Shrinkage({ widest }: { widest?: number }) {
  const percent = useStore((s) => s.project.shrinkagePercent)
  const setShrinkage = useStore((s) => s.setShrinkage)
  return (
    <NumberField
      label="Shrinkage"
      help="pot.shrinkage"
      unit="%"
      value={percent}
      min={0}
      max={20}
      step={0.5}
      onChange={setShrinkage}
      hint={percent > 0 ? (widest === undefined ? 'How much your clay shrinks from the mould to the fired pot.' : `All sizes are after firing. The mould makes the cup ${fmt(widest * castScale(percent))} mm across.`) : 'No shrinkage: the cup is this size as it comes out of the mould.'}
    />
  )
}

/** Height, widest diameter and shrinkage of a drawn pot. */
function SizeSection({ draftAngle }: { draftAngle: number | null }) {
  const points = useStore((s) => s.project.pot.points)
  const percent = useStore((s) => s.project.shrinkagePercent)
  const locked = useStore((s) => s.lockProportions)
  const { resizePot, setLockProportions } = useStore.getState()
  const { height, maxRadius } = useMemo(() => buildProfile(points), [points])
  const inMould = (mm: number, how: string) => (percent > 0 ? `Final size after firing. The mould makes it ${fmt(mm * castScale(percent))} mm ${how} with ${percent}% shrinkage.` : undefined)
  return (
    <Section title="Size" icon={<Ruler size={15} />}>
      <NumberField label="Height" help="pot.height" unit="mm" value={round(height)} min={POT_SIZE.minHeight} max={POT_SIZE.maxHeight} onChange={(v) => resizePot({ height: v })} hint={inMould(height, 'tall')} />
      <button
        type="button"
        aria-pressed={locked}
        onClick={() => setLockProportions(!locked)}
        {...helpHover('form.lock')}
        className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-xs transition ${locked ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg'}`}
      >
        {locked ? <Link size={13} /> : <Unlink size={13} />} {locked ? 'Proportions locked' : 'Lock proportions'}
      </button>
      <NumberField label="Max diameter" help="form.diameter" unit="mm" value={round(2 * maxRadius)} min={POT_SIZE.minDiameter} max={POT_SIZE.maxDiameter} onChange={(v) => resizePot({ diameter: v })} hint={inMould(2 * maxRadius, 'wide')} />
      <Shrinkage />
      {draftAngle != null && (
        <p className="text-xs text-muted">
          {draftAngle < 0 ? `Leans in by ${(-draftAngle).toFixed(1)}° in places.` : `Least slope: ${draftAngle.toFixed(1)}°.`} A one-piece mould needs an outward slope of at least {MIN_DRAFT}° to pull out.
        </p>
      )}
    </Section>
  )
}

/** Presets and the control points of a drawn pot. */
function ShapeSection() {
  const points = useStore((s) => s.project.pot.points)
  const selected = useStore((s) => s.selectedPoint)
  const { setPot, movePoint, addPoint, deletePoint, selectPoint, setView } = useStore.getState()
  const point = selected === null ? undefined : points[selected]
  return (
    <Section title="Shape" icon={<Spline size={15} />}>
      <div>
        <HelpTip id="form.presets" className="mb-1.5">
          <span className="text-xs text-muted">Start from a preset</span>
        </HelpTip>
        <div className="flex flex-wrap gap-1.5">
          {PRESETS.map((p) => (
            <button key={p.name} type="button" title={`Suits ${p.suits}`} onClick={() => setPot({ points: p.points })} className="rounded-md border border-line px-2 py-1 text-xs hover:border-accent hover:text-accent">
              {p.name}
            </button>
          ))}
        </div>
      </div>
      <div className="rounded-lg border border-line bg-panel-2/60 p-3">
        <div className="mb-2 flex items-center justify-between">
          <HelpTip id="form.points">
            <span className="text-xs font-semibold">{point ? `Control point ${selected! + 1} of ${points.length}` : `${points.length} control points`}</span>
          </HelpTip>
          <div className="flex">
            <Button variant="ghost" title="Add a control point" disabled={points.length >= POINTS.max} onClick={() => addPoint()}>
              <Plus size={14} />
            </Button>
            <Button variant="ghost" title="Delete this control point" disabled={!point || points.length <= POINTS.min} onClick={() => deletePoint(selected!)}>
              <Trash2 size={14} />
            </Button>
          </div>
        </div>
        {point ? (
          <div key={selected} className="space-y-2.5">
            <NumberField label="Height" slider={false} unit="mm" value={round(point.height)} min={0} max={300} step={0.5} disabled={selected === 0} onChange={(v) => movePoint(selected!, { height: v })} hint={selected === 0 ? 'The first point is the foot, so it stays at 0.' : undefined} />
            <NumberField label="Radius" slider={false} unit="mm" value={round(point.radius)} min={selected === 0 || selected === points.length - 1 ? POINTS.endRadius : 0.5} max={200} step={0.5} onChange={(v) => movePoint(selected!, { radius: v })} />
            <Adv inUse={point.weight !== 1}>
              <NumberField label="Weight" help="form.weight" value={point.weight} min={0.1} max={5} step={0.1} onChange={(v) => movePoint(selected!, { weight: v })} />
            </Adv>
            <Button className="w-full" onClick={() => selectPoint(null)}>
              Deselect
            </Button>
          </div>
        ) : (
          <Hint>
            Drag the points in the{' '}
            <button type="button" className="underline hover:text-fg" onClick={() => setView('profile')}>
              Profile view
            </button>
            . Double-click there to add one.
          </Hint>
        )}
      </div>
    </Section>
  )
}

function TwistSection() {
  const twist = useStore((s) => s.project.pot.twist)
  const plain = useStore((s) => s.project.pot.texture.type === 'none')
  const { setTwist, setSidebarTab } = useStore.getState()
  return (
    <Section title="Twist" icon={<Tornado size={15} />} help="form.twist">
      <NumberField label="Total twist" help="form.twist" unit="°" value={twist.degrees} min={-360} max={360} step={5} onChange={(degrees) => setTwist({ degrees })} />
      {plain && (
        <Hint>
          A round pot only shows its twist through a texture. Pick one in the{' '}
          <button type="button" className="underline hover:text-fg" onClick={() => setSidebarTab('texture')}>
            Texture tab
          </button>
          .
        </Hint>
      )}
      <Adv inUse={twist.easing !== 'linear'}>
        <Row label="Build-up" help="form.twistBuildUp">
          <Segmented<TwistSettings['easing']>
            size="sm"
            value={twist.easing}
            onChange={(easing) => setTwist({ easing })}
            options={[
              { value: 'linear', label: 'Even' },
              { value: 'easeIn', label: 'In' },
              { value: 'easeOut', label: 'Out' },
              { value: 'easeInOut', label: 'In-out' },
            ]}
          />
        </Row>
      </Adv>
    </Section>
  )
}

/** Sizes of the built-in cup that older designs use. */
function CupSection({ draftAngle }: { draftAngle: number | null }) {
  const shape = useStore((s) => s.project.shape)
  const cup = useStore((s) => s.project.taperedCup)
  const percent = useStore((s) => s.project.shrinkagePercent)
  const onePiece = useStore((s) => s.project.mouldType === 'one-piece')
  const { setShape, setTaperedCup, editAsProfile } = useStore.getState()
  const heightHint = percent > 0 ? `Final size after firing. The mould makes it ${fmt((onePiece ? cup : shape).height * castScale(percent))} mm tall with ${percent}% shrinkage.` : undefined
  return (
    <Section title={onePiece ? 'Tapered cup' : 'Cup shape'} icon={<Cylinder size={15} />} help={onePiece ? 'pot.draft' : undefined}>
      {onePiece ? (
        <>
          <NumberField label="Height" help="pot.height" unit="mm" value={cup.height} min={20} max={200} onChange={(v) => setTaperedCup({ height: v })} hint={heightHint} />
          <NumberField label="Rim diameter" help="pot.diameters" unit="mm" value={round(cup.rimDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ rimDiameter: v })} />
          <NumberField label="Foot diameter" help="pot.draft" unit="mm" value={round(cup.footDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ footDiameter: v })} />
          <Adv inUse={cup.footRadius !== defaultTaperedCup().footRadius}>
            <NumberField label="Foot edge radius" help="pot.footEdge" unit="mm" value={round(cup.footRadius)} min={1} max={15} step={0.5} onChange={(v) => setTaperedCup({ footRadius: v })} />
          </Adv>
          <Shrinkage widest={cup.rimDiameter} />
          {draftAngle != null && <p className="text-xs text-muted">Slope: {draftAngle.toFixed(1)}° all round. It needs at least 3° to pull out.</p>}
        </>
      ) : (
        <>
          <NumberField label="Height" help="pot.height" unit="mm" value={shape.height} min={20} max={300} onChange={(v) => setShape({ height: v })} hint={heightHint} />
          <NumberField label="Rim diameter" help="pot.diameters" unit="mm" value={shape.rimDiameter} min={10} max={250} onChange={(v) => setShape({ rimDiameter: v })} />
          <NumberField label="Belly diameter" help="pot.belly" unit="mm" value={shape.bellyDiameter} min={10} max={250} onChange={(v) => setShape({ bellyDiameter: v })} />
          <NumberField label="Belly height" help="pot.belly" unit="mm" value={round(shape.bellyHeight)} min={round(shape.height * 0.1)} max={round(shape.height * 0.9)} onChange={(v) => setShape({ bellyHeight: v })} />
          <NumberField label="Foot diameter" help="pot.diameters" unit="mm" value={shape.footDiameter} min={10} max={250} onChange={(v) => setShape({ footDiameter: v })} />
          <Shrinkage widest={Math.max(shape.footDiameter, shape.bellyDiameter, shape.rimDiameter)} />
        </>
      )}
      <Button className="w-full" help="form.edit" onClick={editAsProfile}>
        <Spline size={14} /> Edit as a profile
      </Button>
      <Hint>Turns this cup into a curve you can drag. The shape may change slightly.</Hint>
    </Section>
  )
}

/** The foot ring of a drawn pot: on or off, its size, and the points of its curve. */
function DrawnFootRing() {
  const { enabled, points } = useStore((s) => s.project.pot.footRing)
  const footRadius = useStore((s) => s.project.pot.points[0].radius)
  const selected = useStore((s) => s.selectedRingPoint)
  const { setFootRing, moveRingPoint, addRingPoint, deleteRingPoint, selectRingPoint, setView } = useStore.getState()
  const point = selected === null ? undefined : points[selected]
  const deepest = useMemo(() => ringDepth(points), [points])
  const most = Math.max(round(footRadius - 1), FOOT.minRing)
  return (
    <>
      <Check label="Foot ring" help="pot.footRing" checked={enabled} onChange={(v) => setFootRing({ enabled: v })} />
      {enabled && (
        <>
          <NumberField label="Foot ring depth" help="pot.footRing" unit="mm" value={round(deepest)} min={0.5} max={15} step={0.5} onChange={(v) => setFootRing({ points: deepest > 0 ? points.map((p) => ({ ...p, height: round((p.height * v) / deepest) })) : points.map((p, i) => ({ ...p, height: i === 0 ? 0 : v })) })} />
          <NumberField label="Foot ring width" help="pot.footRing" unit="mm" value={round(points[0].inset)} min={FOOT.minRing} max={most} step={0.5} onChange={(v) => setFootRing({ points: points.map((p) => ({ ...p, inset: round(p.inset + v - points[0].inset) })) })} />
          <div className="rounded-lg border border-line bg-panel-2/60 p-3">
            <div className="mb-2 flex items-center justify-between">
              <HelpTip id="form.footRingCurve">
                <span className="text-xs font-semibold">{point ? `Foot ring point ${selected! + 1} of ${points.length}` : `Foot ring curve: ${points.length} points`}</span>
              </HelpTip>
              <div className="flex">
                <Button variant="ghost" title="Add a foot ring point" disabled={points.length >= RING_POINTS.max} onClick={() => addRingPoint()}>
                  <Plus size={14} />
                </Button>
                <Button variant="ghost" title="Delete this foot ring point" disabled={!point || points.length <= RING_POINTS.min} onClick={() => deleteRingPoint(selected!)}>
                  <Trash2 size={14} />
                </Button>
              </div>
            </div>
            {point ? (
              <div key={selected} className="space-y-2.5">
                <NumberField label="Height" slider={false} unit="mm" value={round(point.height)} min={0} max={40} step={0.5} disabled={selected === 0} onChange={(v) => moveRingPoint(selected!, { height: v })} hint={selected === 0 ? 'The first point is the ring’s inner edge, so it stays at 0.' : undefined} />
                <NumberField label="In from the edge" slider={false} unit="mm" value={round(point.inset)} min={FOOT.minRing} max={most} step={0.5} onChange={(v) => moveRingPoint(selected!, { inset: v })} />
                <Button className="w-full" onClick={() => selectRingPoint(null)}>
                  Deselect
                </Button>
              </div>
            ) : (
              <Hint>
                Drag the teal points under the pot in the{' '}
                <button type="button" className="underline hover:text-fg" onClick={() => setView('profile')}>
                  Profile view
                </button>
                .
              </Hint>
            )}
          </div>
        </>
      )}
    </>
  )
}

/** The foot ring. What a one-piece mould can't use stays in view, and says so. */
function FootSection() {
  const drawn = useStore((s) => s.project.potSource === 'profile')
  const shape = useStore((s) => s.project.shape)
  const onePiece = useStore((s) => s.project.mouldType === 'one-piece')
  const { setShape } = useStore.getState()
  return (
    <Section title="Foot" icon={<Layers size={15} />}>
      {drawn ? (
        <DrawnFootRing />
      ) : (
        <>
          {onePiece && <NeedsSides>A one-piece mould of this built-in cup has a flat foot, so these settings do nothing here. They need a mould with sides.</NeedsSides>}
          <NumberField label="Foot ring depth" help="pot.footRing" unit="mm" value={round(shape.footRingDepth)} min={0} max={15} step={0.5} onChange={(v) => setShape({ footRingDepth: v })} />
          <Adv inUse={shape.footRingWidth !== defaultShape().footRingWidth}>
            <NumberField label="Foot ring width" help="pot.footRing" unit="mm" value={round(shape.footRingWidth)} min={2} max={Math.max(round(shape.footDiameter / 2 - 3), 2)} step={0.5} onChange={(v) => setShape({ footRingWidth: v })} />
          </Adv>
        </>
      )}
    </Section>
  )
}

/** Says why a tool does nothing in a one-piece mould, with a way to change it. */
function NeedsSides({ children }: { children: string }) {
  return (
    <div className="space-y-2 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[11px] leading-snug">
      <p>{children}</p>
      <Button onClick={() => useStore.getState().setMouldType('three-part')}>Change to three-part</Button>
    </div>
  )
}

function FormTab({ draftAngle }: { draftAngle: number | null }) {
  const drawn = useStore((s) => s.project.potSource === 'profile')
  return (
    <>
      {drawn ? (
        <>
          <SizeSection draftAngle={draftAngle} />
          <ShapeSection />
          <TwistSection />
        </>
      ) : (
        <CupSection draftAngle={draftAngle} />
      )}
      <FootSection />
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
  const mostChamfer = Math.floor(maxEdgeChamfer(mould, onePiece ? 'one-piece' : undefined) * 2) / 2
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
          <NumberField label="Edge chamfer" help="mould.chamfer" unit="mm" value={round(mould.edgeChamfer)} min={0} max={mostChamfer} step={0.5} onChange={(v) => setMould({ edgeChamfer: v })} />
          {mould.edgeChamfer > mostChamfer - 0.5 && <Hint>{onePiece ? 'As far as it goes with this much plaster. Thicker plaster allows more.' : 'Any more would cut into the keys. Thicker plaster allows more, and so do smaller keys.'}</Hint>}
        </Adv>
        <Adv inUse={changed(mould, 'sandingAllowance')}>
          <NumberField label="Sanding allowance" help="mould.sanding" unit="mm" value={mould.sandingAllowance} min={1} max={20} step={0.5} onChange={(v) => setMould({ sandingAllowance: v })} />
        </Adv>
      </Section>
      <Section title="Foot part" icon={<Layers size={15} />} help="mould.footStyle">
        {onePiece && <NeedsSides>A one-piece mould has no separate foot, so this does nothing here. It needs a mould with sides.</NeedsSides>}
        <Row label="Position" help="mould.footStyle">
          <Segmented<FootStyle>
            size="sm"
            value={mould.footStyle}
            onChange={(v) => setMould({ footStyle: v })}
            options={[
              { value: 'inset', label: 'Inset' },
              { value: 'outside', label: 'Outside' },
            ]}
          />
        </Row>
      </Section>
      <Section title="Slip well" icon={<Droplets size={15} />} help="mould.slipWell">
        <NumberField label="Well height" help="mould.slipWell" unit="mm" value={mould.galleryHeight} min={5} max={60} onChange={(v) => setMould({ galleryHeight: v })} />
        <Adv inUse={changed(mould, 'galleryLedge')}>
          <NumberField label="Trimming ledge" help="mould.ledge" unit="mm" value={mould.galleryLedge} min={0} max={15} step={0.5} onChange={(v) => setMould({ galleryLedge: v })} />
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
        <NumberField label="Clip clearance" help="parts.clipClearance" unit="mm" value={mould.clipClearance} min={0} max={0.5} step={0.05} onChange={(v) => setMould({ clipClearance: v })} />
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
      <Section title="Relief cuts" icon={<Scissors size={15} />} help="parts.relief">
        <NumberField label="Number of cuts" help="parts.reliefCount" value={mould.reliefCutCount} min={RELIEF_CUTS.min} max={RELIEF_CUTS.max} step={1} onChange={(v) => setMould({ reliefCutCount: v })} />
        <Adv inUse={changed(mould, 'reliefCutWidth')}>
          <NumberField label="Cut width" help="parts.relief" unit="mm" value={mould.reliefCutWidth} min={0.4} max={3} step={0.1} onChange={(v) => setMould({ reliefCutWidth: v })} />
        </Adv>
        <Adv inUse={changed(mould, 'reliefSkin')}>
          <NumberField label="Skin" help="parts.relief" unit="mm" value={round(mould.reliefSkin)} min={0.4} max={round(mould.boxFloorThickness - 0.5)} step={0.1} onChange={(v) => setMould({ reliefSkin: v })} />
        </Adv>
        <Hint>{mould.reliefCutCount === 0 ? 'None, so the board stays stiff.' : `Evenly spaced across each ${onePiece ? 'board.' : 'side board. The foot board has none.'}`}</Hint>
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

/** The finished pot to print in plastic, with the wall and rim that the Preview shows. */
function PrototypeSection({ ready }: { ready: boolean }) {
  const project = useStore((s) => s.project)
  const bed = useStore((s) => s.printBed)
  const wall = useStore((s) => s.pieceWall)
  const rim = useStore((s) => s.pieceRim)
  const [making, setMaking] = useState(false)
  const { setPieceWall, setPieceRim, notify } = useStore.getState()
  const { height, maxRadius } = firedOutline(project)
  const download = async () => {
    setMaking(true)
    try {
      await downloadPrototype(project, wall, rim)
    } catch (e) {
      notify({ kind: 'error', text: `Couldn’t make the prototype: ${e instanceof Error ? e.message : e}` })
    } finally {
      setMaking(false)
    }
  }
  return (
    <Section title="Plastic prototype" icon={<Coffee size={15} />} help="review.prototype">
      <NumberField label="Wall thickness" help="preview.wall" unit="mm" value={wall} min={PIECE_WALL.min} max={PIECE_WALL.max} step={0.5} onChange={setPieceWall} />
      <NumberField label="Rim radius" help="preview.rim" unit="mm" value={rim} min={PIECE_RIM.min} max={PIECE_RIM.max} step={0.5} onChange={setPieceRim} />
      <Button className="w-full" help="review.prototype" disabled={!ready || making} onClick={download}>
        <Download size={14} /> {making ? 'Making it…' : 'Download prototype (STL)'}
      </Button>
      <Hint>
        The finished pot at its fired size, to print and hold before you make the mould.
        {!fitsBed([2 * maxRadius, 2 * maxRadius, height], bed) ? ` It is too big for your printer (${bedLabel(bed)}).` : ''}
      </Hint>
    </Section>
  )
}

function ReviewTab({ result, busy, error, warnings }: MouldState) {
  const project = useStore((s) => s.project)
  const bed = useStore((s) => s.printBed)
  const onePiece = project.mouldType === 'one-piece'
  const ready = !!result && !busy && !error
  const slicerPrinter = useStore((s) => s.slicerPrinter)
  const printer = printerFor(slicerPrinter, bed)
  const { setSlicerPrinter } = useStore.getState()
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
          <div className="space-y-2 border-t border-line pt-3">
            {printer && (
            <Row label="Bambu Lab printer" help="export.threemf">
              <select
                aria-label="Bambu Lab printer"
                value={printer.id}
                onChange={(e) => setSlicerPrinter(e.target.value)}
                className="rounded-md border border-line bg-panel-2 px-2 py-1 text-xs outline-none focus:border-accent"
              >
                {printersFor(bed).map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </Row>
            )}
            <Button className="w-full" help="export.threemf" disabled={!ready || !printer} onClick={() => downloadPlates(project, result, bed, slicerPrinter)}>
              <Download size={14} /> Download plates (3MF)
            </Button>
            <Hint>
              {printer ? `Opens in Bambu Studio with every piece laid out on ${bedLabel(bed)} plates.` : `Needs a Bambu Lab printer with a 180 or 256 mm bed, or an H2D. Your printer size is ${bedLabel(bed)}: change it in the Start tab.`}
            </Hint>
          </div>
        </Section>
      )}
      <PrototypeSection ready={ready} />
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
          <Hint>{sharingNote(project.mouldType, result.sidesMatch)}</Hint>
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
