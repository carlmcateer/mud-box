import { AlertTriangle, BookOpen, Box, Clapperboard, ClipboardCheck, Cuboid, Coffee, Cylinder, Download, Droplets, Eye, FilePlus2, Flag, FolderOpen, Grip, KeyRound, Layers, Link, ListChecks, Paperclip, Plus, Printer, Puzzle, RotateCcw, Ruler, Save, Scissors, Shapes, SplitSquareVertical, Spline, Tornado, Trash2, Unlink, Upload, Wand2, Waves, Wind } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { CUP_HANDLE, defaultCupHandle, HANDLE_SECTIONS, sectionOf, BOARD_CLEARANCE, HOLLOW, KEY_LENGTH, SNAP, RELIEF_CUTS, BOX_SIZES, defaultMould, defaultShape, defaultTaperedCup, MAX_KEY_SLOPE, MIN_DRAFT, maxEdgeChamfer, FOOT, sideCount } from '../core/defaults'
import { capacityOf } from '../core/capacity'
import { betterMould, ounces, START_KINDS, startingFrom, startPoints, tooBigFor } from '../core/catalogue'
import { canCastHandle, checkHandle } from '../core/cupHandle'
import { bedLabel, fitsBed, PRINT_BEDS, printerFor, printersFor } from '../core/printBed'
import { buildProfile } from '../core/profile'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { isEnd, longestStretch, splitStretch, type CurveNode } from '../core/curve'
import { castScale, CURVE_LIMITS, firedOutline, hasBase, mostSeam, nodesOf, POT_SIZE, restOf, ringDepth, seamOf, type CurveId } from '../core/pot'
import { catches, clampSeam, holdsOn } from '../core/seam'
import { bucketLitres, formatBucket, EXTRA_PLASTER, formatRatio, formatWeight, mixes, WATER_RATIO } from '../core/plaster'
import type { CupHandle, HandleSize, WeightUnits, BlockShape, BoxSize, FootStyle, Handle, TwistSettings, MouldResult, MouldSettings, MouldType } from '../core/types'
import { docsPageUrl } from '../help/topics'
import { warningDocs } from '../help/warnings'
import { useStore, type SidebarTab } from '../state/store'
import { Adv, Button, Check, Hint, NumberField, Row, Section, Segmented } from './controls'
import { KindPicker, leastRadius, Mini } from './DrawBar'
import { helpHover, HelpTip } from './HelpCard'
import { downloadPiece, downloadPlates, downloadPrototype } from './downloads'
import { VideoPanel } from './VideoPanel'
import { pickModel, pickSession, saveEverything, saveGuide, saveSession } from './files'
import { GuidePreview } from './GuidePreview'
import { SectionEditor } from './SectionEditor'
import { TextureTab } from './TextureTab'
import { useSuggestion } from './useSuggestion'
import { beforeOption, isOption, type MouldOption, type Verdict } from '../core/suggest'
import { PART_LABEL, pieceLabel, sharingNote } from './labels'

const fmt = (n: number) => n.toFixed(0)
const round = (n: number) => Math.round(n * 10) / 10
const hundredth = (n: number) => Math.round(n * 100) / 100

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
  const project = useStore((s) => s.project)
  const { mouldType } = project
  const printBed = useStore((s) => s.printBed)
  const { setMouldType, setPrintBed, newProject, useOption } = useStore.getState()
  const { suggestion, busy } = useSuggestion()
  const best = suggestion?.options[suggestion.best]
  const base = project.mould.footStyle === 'seam'
  /** How this kind suits the pot, as it would be with the foot part in use. */
  const suits = (type: MouldType) => suggestion?.options.find((o) => o.mouldType === type && (type !== 'three-part' || o.base === base))
  const choose = (type: MouldType) => {
    const option = suits(type)
    // An imported pot is turned to where that kind's seams suit it, too.
    if (project.potSource === 'import' && option && !busy) useOption(option)
    else setMouldType(type)
  }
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
        <Button className="w-full" help="import.file" onClick={pickModel}>
          <Upload size={14} /> Import an STL or STEP…
        </Button>
        <Hint>You can also drop a file onto the window.</Hint>
      </Section>
      <Section title="Kind of mould" icon={<Shapes size={15} />} help="start.mouldType">
        <div className="space-y-1.5" role="radiogroup" aria-label="Kind of mould">
          <Choice active={mouldType === 'one-piece'} title="One-piece" detail="One block of plaster. For shapes that widen all the way up. The easiest first test." option={suits('one-piece')} busy={busy} onSelect={() => choose('one-piece')} />
          <Choice active={mouldType === 'two-part'} title="Two-part" detail="A top and a bottom, split across the pot. For shapes that get wider, then narrower." option={suits('two-part')} busy={busy} onSelect={() => choose('two-part')} />
          <Choice active={mouldType === 'three-part'} title="Three-part" detail="Two sides and a foot. For any shape that gets wider and narrower." option={suits('three-part')} busy={busy} onSelect={() => choose('three-part')} />
          <Choice active={mouldType === 'four-part'} title="Four-part" detail="Three sides and a foot. Textures let go more easily, so they need no fade at the seams." option={suits('four-part')} busy={busy} onSelect={() => choose('four-part')} />
          <Choice active={mouldType === 'five-part'} title="Five-part" detail="Four sides and a foot. For the boldest textures. More to print, pour and strap together." option={suits('five-part')} busy={busy} onSelect={() => choose('five-part')} />
        </div>
        {best && (
          <div className="space-y-2" aria-live="polite">
            {isOption(project, best) ? (
              <Hint>{best.verdict === 'works' ? 'This is the simplest mould that lets your pot go.' : 'No kind is sure to let your pot go. This one comes closest.'}</Hint>
            ) : (
              <>
                <Hint>
                  {best.verdict === 'works' ? 'Simplest that works' : 'Comes closest'}: {best.mouldType}
                  {best.base ? ' with a base' : ''}. {best.reason}
                </Hint>
                <Button className="w-full" help="start.suggest" disabled={busy} onClick={() => useOption(best)}>
                  <Wand2 size={14} /> Use the suggestion
                </Button>
              </>
            )}
          </div>
        )}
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

const VERDICT: Record<Verdict, { label: string; look: string }> = {
  works: { label: 'Works', look: 'bg-accent-soft text-accent' },
  'may-stick': { label: 'May stick', look: 'bg-warn/15 text-warn' },
  locks: { label: 'Locks', look: 'bg-danger/15 text-danger' },
  'no-handle': { label: 'No handle', look: 'bg-warn/15 text-warn' },
}

function Choice({ active, title, detail, option, busy, onSelect }: { active: boolean; title: string; detail: string; option?: MouldOption; busy: boolean; onSelect: () => void }) {
  const project = useStore((s) => s.project)
  const verdict = option && VERDICT[option.verdict]
  // The verdict is for the best place for the seams, which may not be where they are now.
  const before = option && active ? beforeOption(project, option) : null
  return (
    <button
      type="button"
      role="radio"
      aria-checked={active}
      onClick={onSelect}
      className={`w-full rounded-lg border p-2.5 text-left transition ${active ? 'border-accent bg-accent-soft' : 'border-line hover:bg-panel-2'}`}
    >
      <span className="flex items-center justify-between gap-2 text-xs font-semibold">
        {title}
        {verdict && <span className={`rounded-full px-1.5 py-0.5 text-[10px] leading-none ${verdict.look} ${busy ? 'opacity-40' : ''}`}>{verdict.label}</span>}
      </span>
      <span className="mt-0.5 block text-[11px] leading-snug text-muted">{detail}</span>
      {option && <span className={`mt-1 block text-[11px] leading-snug ${busy ? 'opacity-40' : ''}`}>{before ? `${before}: ${option.reason}` : option.reason}</span>}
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
  const pot = useStore((s) => s.project.pot)
  const { points } = pot
  const wall = useStore((s) => s.pieceWall)
  const percent = useStore((s) => s.project.shrinkagePercent)
  const locked = useStore((s) => s.lockProportions)
  const { resizePot, setLockProportions } = useStore.getState()
  const { height, maxRadius } = useMemo(() => buildProfile(points), [points])
  const { usual, brim } = useMemo(() => capacityOf(pot, wall), [pot, wall])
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
      <NumberField
        label="Holds"
        help="form.capacity"
        slider={false}
        unit="ml"
        value={Math.round(usual)}
        min={10}
        max={12000}
        step={5}
        onChange={(holds) => resizePot({ holds })}
        hint={`${ounces(usual)}, with room at the top. ${fmt(brim)} ml to the brim, if the clay is ${wall} mm thick.`}
      />
      <Shrinkage />
      {draftAngle != null && (
        <p className="text-xs text-muted">
          {draftAngle < 0 ? `Leans in by ${(-draftAngle).toFixed(1)}° in places.` : `Least slope: ${draftAngle.toFixed(1)}°.`} A one-piece mould needs an outward slope of at least {MIN_DRAFT}° to pull out.
        </p>
      )}
    </Section>
  )
}

const taller = (h: Handle | null, k: number) => h && { ...h, up: h.up * k }

/** The points of the outline, the foot ring's curve or the handle's centre line: exact sizes for the one that is picked. */
function PointsCard({ curve }: { curve: CurveId }) {
  const pot = useStore((s) => s.project.pot)
  const { picked, pickedCurve } = useStore()
  const { editCurve, pick, clearPicks, deletePicked, setView } = useStore.getState()
  const ring = curve === 'ring'
  const nodes = useMemo(() => nodesOf(pot, curve), [pot, curve])
  const picks = pickedCurve === curve ? picked.filter((i) => nodes[i]) : []
  const i = picks.length === 1 ? picks[0] : null
  const point = i === null ? undefined : nodes[i]
  const handle = curve === 'handle'
  const limits = CURVE_LIMITS[curve]
  const foot = pot.points[0].radius
  const set = (patch: Partial<CurveNode>) => editCurve(curve, (n) => n.map((q, k) => (k === i ? { ...q, ...patch } : q)))
  const name = ring ? 'Foot ring point' : handle ? 'Handle point' : 'Point'
  return (
    <div className="rounded-lg border border-line bg-panel-2/60 p-3">
      <div className="mb-2 flex items-center justify-between">
        <HelpTip id={ring ? 'form.footRingCurve' : handle ? 'form.handleLine' : 'form.points'}>
          <span className="text-xs font-semibold">{point ? `${name} ${i! + 1} of ${nodes.length}` : picks.length > 1 ? `${picks.length} of ${nodes.length} points` : ring ? `Foot ring curve: ${nodes.length} points` : handle ? `Centre line: ${nodes.length} points` : `${nodes.length} points`}</span>
        </HelpTip>
        <div className="flex">
          <Button
            variant="ghost"
            title={ring ? 'Add a foot ring point' : handle ? 'Add a handle point' : 'Add a point'}
            disabled={nodes.length >= limits.max}
            onClick={() => {
              const at = longestStretch(nodes)
              editCurve(curve, (n) => splitStretch(n, at, 0.5), [at + 1])
            }}
          >
            <Plus size={14} />
          </Button>
          <Button variant="ghost" title="Delete what is selected" disabled={picks.length === 0 || nodes.length - picks.length < limits.min} onClick={deletePicked}>
            <Trash2 size={14} />
          </Button>
        </div>
      </div>
      {picks.length > 0 ? (
        <div key={picks.join()} className="space-y-2.5">
          <KindPicker edit={(change) => editCurve(curve, change)} nodes={nodes} picks={picks} labels />
          {point && (
            <>
              {point.kind === 'rounded' && !isEnd(nodes, i!) && <NumberField label="Corner radius" help="draw.corner" slider={false} unit="mm" value={hundredth(point.cornerRadius)} min={0} max={200} step={0.5} onChange={(cornerRadius) => set({ cornerRadius })} />}
              <NumberField label="Height" slider={false} unit="mm" value={hundredth(point.y)} min={0} max={ring ? 40 : 300} step={0.5} disabled={i === 0 && !handle} onChange={(y) => set({ y })} hint={handle ? (isEnd(nodes, i!) ? 'Where the handle meets the wall.' : undefined) : i === 0 ? (ring ? 'The first point is the ring’s inner edge, so it stays at 0.' : 'The first point is the foot, so it stays at 0.') : undefined} />
              {ring ? (
                <NumberField label="In from the edge" slider={false} unit="mm" value={hundredth(foot - point.x)} min={FOOT.minRing} max={Math.max(round(foot - 1), FOOT.minRing)} step={0.5} onChange={(v) => set({ x: foot - v })} />
              ) : handle && isEnd(nodes, i!) ? null : (
                <NumberField label="Radius" slider={false} unit="mm" value={hundredth(point.x)} min={leastRadius(curve, nodes, i!)} max={200} step={0.5} onChange={(x) => set({ x })} />
              )}
            </>
          )}
          <Button className="w-full" onClick={clearPicks}>
            Deselect
          </Button>
        </div>
      ) : (
        <Hint>
          {ring ? 'Drag the teal points under the pot in the ' : handle ? 'Drag the violet points in the ' : 'Drag the points in the '}
          <button type="button" className="underline hover:text-fg" onClick={() => setView('profile')}>
            Profile view
          </button>
          , or{' '}
          <button type="button" className="underline hover:text-fg" onClick={() => (setView('profile'), pick(curve, nodes.map((_, k) => k)))}>
            select them all
          </button>
          .{!ring && ' Double-click there to add one.'}
        </Hint>
      )}
    </div>
  )
}

/** What to make and how big, from the usual kinds and sizes. Choosing one replaces the outline, and the handle with it. */
function StartFromSection() {
  const project = useStore((s) => s.project)
  const wall = useStore((s) => s.pieceWall)
  const bed = useStore((s) => s.printBed)
  const startKind = useStore((s) => s.startKind)
  const { startFrom, setMouldType } = useStore.getState()
  const { pot, mould, mouldType, shrinkagePercent } = project
  const choice = useMemo(() => startingFrom(pot, wall), [pot, wall])
  const kind = choice?.kind ?? START_KINDS.find((k) => k.id === startKind)
  const { footRing, texture } = pot
  const tooBig = useMemo(
    () => new Set((kind?.variations ?? []).flatMap((v) => v.sizes).filter((z) => tooBigFor(z, startPoints(z, { footRing, texture }, wall), { mould, mouldType, shrinkagePercent }, bed)).map((z) => z.id)),
    [kind, footRing, texture, wall, mould, mouldType, shrinkagePercent, bed],
  )
  const better = choice && betterMould(choice, { mouldType, shrinkagePercent }, pot.points)
  const list = 'w-full rounded-md border border-line bg-panel-2 px-2 py-1.5 text-xs text-fg outline-none focus:border-accent disabled:opacity-50'
  const own = 'Your own shape'
  return (
    <Section title="Start from" icon={<Shapes size={15} />}>
      <div>
        <HelpTip id="form.presets" className="mb-1.5">
          <label htmlFor="start-kind" className="text-xs text-muted">
            What are you making?
          </label>
        </HelpTip>
        <select id="start-kind" value={kind?.id ?? ''} onChange={(e) => startFrom(START_KINDS.find((k) => k.id === e.target.value)!.usual)} className={list}>
          {!kind && (
            <option value="" disabled>
              {own}
            </option>
          )}
          {START_KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <HelpTip id="form.startSize" className="mb-1.5">
          <label htmlFor="start-size" className="text-xs text-muted">
            Size
          </label>
        </HelpTip>
        <select id="start-size" value={choice?.size.id ?? ''} disabled={!kind} onChange={(e) => startFrom(e.target.value)} className={list}>
          {!choice && (
            <option value="" disabled>
              {own}
            </option>
          )}
          {kind?.variations.map((v) => {
            const sizes = v.sizes.map((z) => (
              <option key={z.id} value={z.id}>
                {[z.name, z.label].filter(Boolean).join(' · ')}
                {tooBig.has(z.id) ? ' – too big' : ''}
              </option>
            ))
            return kind.variations.length > 1 ? (
              <optgroup key={v.name} label={v.name}>
                {sizes}
              </optgroup>
            ) : (
              sizes
            )
          })}
        </select>
      </div>
      {choice && tooBig.has(choice.size.id) && <Hint>Some of its pieces are too big for your printer ({bedLabel(bed)}).</Hint>}
      {better ? (
        <div className="space-y-2">
          <Hint>{better === 'one-piece' ? 'It widens all the way up, so a one-piece mould suits it too, with less to print.' : better === 'two-part' ? 'A two-part mould can print this full a curve without supports.' : choice.size.handle ? 'Its handle needs a three-part mould.' : 'This shape needs a mould with sides.'}</Hint>
          <Button className="w-full" onClick={() => setMouldType(better)}>
            Use a {better} mould
          </Button>
        </div>
      ) : (
        <Hint>{choice ? 'Then change anything you like below, or drag its points.' : 'Choosing from the lists replaces your shape. Undo brings it back.'}</Hint>
      )}
    </Section>
  )
}

/** The points of a drawn pot. */
function ShapeSection() {
  return (
    <Section title="Shape" icon={<Spline size={15} />}>
      <PointsCard curve="outline" />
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
  const { setFootRing } = useStore.getState()
  const deepest = useMemo(() => ringDepth(points), [points])
  const most = Math.max(round(footRadius - 1), FOOT.minRing)
  return (
    <>
      <Check label="Foot ring" help="pot.footRing" checked={enabled} onChange={(v) => setFootRing({ enabled: v })} />
      {enabled && (
        <>
          <NumberField label="Foot ring depth" help="pot.footRing" unit="mm" value={round(deepest)} min={0.5} max={15} step={0.5} onChange={(v) => setFootRing({ points: deepest > 0 ? points.map((p) => ({ ...p, height: (p.height * v) / deepest, cornerRadius: (p.cornerRadius * v) / deepest, handleIn: taller(p.handleIn, v / deepest), handleOut: taller(p.handleOut, v / deepest) })) : points.map((p, i) => ({ ...p, height: i === 0 ? 0 : v })) })} />
          <NumberField label="Foot ring width" help="pot.footRing" unit="mm" value={round(points[0].inset)} min={FOOT.minRing} max={most} step={0.5} onChange={(v) => setFootRing({ points: points.map((p) => ({ ...p, inset: round(p.inset + v - points[0].inset) })) })} />
          <PointsCard curve="ring" />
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

const sameSize = (a: HandleSize, b: HandleSize) => a.width === b.width && a.thickness === b.thickness

/** The cup's handle: on or off, the centre line's points, the section and its sizes. */
function HandleSection() {
  const pot = useStore((s) => s.project.pot)
  const mouldType = useStore((s) => s.project.mouldType)
  const { setCupHandle } = useStore.getState()
  const { handle, points } = pot
  const check = useMemo(() => (handle.enabled ? checkHandle({ points, handle }) : null), [points, handle])
  const preset = HANDLE_SECTIONS.find((p) => JSON.stringify(p.section) === JSON.stringify(handle.section) && !!p.round === (handle.middle.width === handle.middle.thickness)) ?? HANDLE_SECTIONS.find((p) => JSON.stringify(p.section) === JSON.stringify(handle.section))
  /** The size half way along, with the ends kept in proportion. */
  const setSize = (key: keyof HandleSize, mm: number) => {
    const k = mm / handle.middle[key]
    const { min, max } = CUP_HANDLE[key]
    const scaled = (s: HandleSize): HandleSize => ({ ...s, [key]: Math.min(Math.max(round(s[key] * k), min), max) })
    setCupHandle({ top: scaled(handle.top), middle: { ...handle.middle, [key]: mm }, bottom: scaled(handle.bottom) })
  }
  const start = (name: string, asRound?: boolean) => {
    const even = (s: HandleSize): HandleSize => ({ width: Math.min(s.width, s.thickness), thickness: Math.min(s.width, s.thickness) })
    // A round one is as wide as it is thick. Coming back from one, it needs its width again.
    const patch: Partial<CupHandle> = asRound
      ? { top: even(handle.top), middle: even(handle.middle), bottom: even(handle.bottom) }
      : sameSize(handle.middle, even(handle.middle)) && preset?.round
        ? { top: defaultCupHandle().top, middle: defaultCupHandle().middle, bottom: defaultCupHandle().bottom }
        : {}
    setCupHandle({ section: sectionOf(name), ...patch })
  }
  const even = sameSize(handle.top, handle.middle) && sameSize(handle.bottom, handle.middle)
  return (
    <Section title="Handle" icon={<Coffee size={15} />} help="form.handle">
      <Check label="Handle" help="form.handle" checked={handle.enabled} onChange={(enabled) => setCupHandle({ enabled })} />
      {handle.enabled && (
        <>
          {!canCastHandle(mouldType) && <NeedsSides>A handle can only be cast in one with the cup in a three-part mould. In this one it is left out, but the design keeps it.</NeedsSides>}
          <PointsCard curve="handle" />
          <div>
            <HelpTip id="form.handleSection" className="mb-1.5">
              <span className="text-xs text-muted">Section</span>
            </HelpTip>
            <div className="flex flex-wrap gap-1.5">
              {HANDLE_SECTIONS.map((p) => (
                <button key={p.name} type="button" aria-pressed={preset === p} onClick={() => start(p.name, p.round)} className={`rounded-md border px-2 py-1 text-xs ${preset === p ? 'border-accent bg-accent-soft text-accent' : 'border-line hover:border-accent hover:text-accent'}`}>
                  {p.name}
                </button>
              ))}
            </div>
          </div>
          <Adv inUse={!preset}>
            <SectionEditor />
          </Adv>
          <NumberField label="Width" help="form.handleSize" unit="mm" value={round(handle.middle.width)} {...CUP_HANDLE.width} step={0.5} onChange={(v) => setSize('width', v)} hint={even ? undefined : 'Half way along. The ends keep their proportions.'} />
          <NumberField label="Thickness" help="form.handleSize" unit="mm" value={round(handle.middle.thickness)} {...CUP_HANDLE.thickness} step={0.5} onChange={(v) => setSize('thickness', v)} />
          <Adv inUse={!even}>
            <div className="space-y-1.5">
              {(['top', 'bottom'] as const).map((end) => (
                <Row key={end} label={end === 'top' ? 'At the top' : 'At the bottom'} help="form.handleSize">
                  <span className="flex gap-2">
                    {(['width', 'thickness'] as const).map((key) => (
                      <Mini key={key} label={key === 'width' ? 'W' : 'T'} name={`${key === 'width' ? 'Width' : 'Thickness'} at the ${end}`} value={handle[end][key]} {...CUP_HANDLE[key]} onChange={(v) => setCupHandle({ [end]: { ...handle[end], [key]: v } })} />
                    ))}
                  </span>
                </Row>
              ))}
            </div>
          </Adv>
          <NumberField label="Upper flare" help="form.handleFlare" unit="mm" value={round(handle.topFlare)} {...CUP_HANDLE.flare} step={0.5} onChange={(topFlare) => setCupHandle({ topFlare })} />
          <NumberField label="Lower flare" help="form.handleFlare" unit="mm" value={round(handle.bottomFlare)} {...CUP_HANDLE.flare} step={0.5} onChange={(bottomFlare) => setCupHandle({ bottomFlare })} />
          {check && (
            <p className="text-xs text-muted">
              Room for fingers: {fmt(check.room)} mm. It casts solid once the clay is {round(check.solidAt)} mm thick; with less it is hollow.
            </p>
          )}
          <Button className="w-full" onClick={() => setCupHandle({ ...defaultCupHandle(points[points.length - 1].height), enabled: true })}>
            <RotateCcw size={14} /> Start the handle again
          </Button>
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

/** An imported pot: its size, which way its seams run, and how to change it. Drawing tools don't apply. */
function ImportedSection() {
  const project = useStore((s) => s.project)
  const { setImported, drawInstead } = useStore.getState()
  const pot = project.imported!
  const { height } = firedOutline(project)
  const k = pot.scalePercent / 100
  const size = (label: string, now: number) => (
    <NumberField label={label} help="import.size" unit="mm" value={round(now)} min={Math.ceil((now * scaleOf.min) / pot.scalePercent)} max={Math.floor((now * scaleOf.max) / pot.scalePercent)} onChange={(v) => setImported({ scalePercent: (pot.scalePercent * v) / now })} />
  )
  const most = Math.min(POT_SIZE.maxHeight / (height / k), POT_SIZE.maxDiameter / Math.max(pot.width, pot.depth, 2 * firedOutline(project).maxRadius / k))
  const scaleOf = { min: Math.max(10, (100 * POT_SIZE.minHeight) / (height / k)), max: 100 * most }
  const sides = sideCount(project.mouldType)
  return (
    <>
      <Section title="Imported shape" icon={<Cuboid size={15} />} help="import.file">
        <p className="truncate text-xs font-semibold" title={pot.name}>{pot.name}</p>
        <Hint>Its outline, foot, texture and handle come from the file, so the drawing tools are off.</Hint>
        <div className="grid grid-cols-2 gap-1.5">
          <Button onClick={pickModel}>
            <Upload size={14} /> Replace…
          </Button>
          <Button onClick={drawInstead}>
            <Spline size={14} /> Draw instead
          </Button>
        </div>
      </Section>
      <Section title="Size" icon={<Ruler size={15} />}>
        {size('Height', height)}
        {size('Width', pot.width * k)}
        <Hint>The proportions stay as they are in the file.</Hint>
        <Shrinkage />
      </Section>
      {sides > 0 && (
        <Section title="Seam direction" icon={<SplitSquareVertical size={15} />}>
          <NumberField label="Turn the pot" help="import.turn" unit="°" value={round(pot.turnDegrees)} min={0} max={359} step={1} onChange={(turnDegrees) => setImported({ turnDegrees })} hint="Moves where the upright seams fall. A handle must lie along one. The Start tab can set this for you." />
        </Section>
      )}
    </>
  )
}

function FormTab({ draftAngle }: { draftAngle: number | null }) {
  const drawn = useStore((s) => s.project.potSource === 'profile')
  const fromFile = useStore((s) => s.project.potSource === 'import')
  if (fromFile) return <ImportedSection />
  return (
    <>
      {drawn ? (
        <>
          <StartFromSection />
          <SizeSection draftAngle={draftAngle} />
          <ShapeSection />
          <TwistSection />
        </>
      ) : (
        <CupSection draftAngle={draftAngle} />
      )}
      <FootSection />
      {drawn && <HandleSection />}
    </>
  )
}

/** Whether any of these mould settings differs from its default, so Simple mode must still show it. */
const changed = (m: MouldSettings, ...keys: (keyof MouldSettings)[]) => {
  const d = defaultMould()
  return keys.some((k) => m[k] !== d[k])
}

function boxHint(size: BoxSize, mouldType: MouldType, foot: FootStyle): string {
  const sides = sideCount(mouldType) > 0
  const box = BOX_SIZES.find((b) => b.name === size)
  if (!box) return 'Its walls and clips may not fit another design.'
  return `Plaster ${box.width} mm across and ${mouldType === 'two-part' ? `each half ${box.depth} mm deep` : !sides ? `${box.depth} mm deep` : foot === 'seam' ? `the sides ${box.height} mm tall on a base ${box.depth} mm deep` : `${box.height} mm tall`}. Its walls and clips fit any design in this size, if the other mould and part settings match.${sides && foot === 'inset' ? ' An inset foot has its own walls, which follow the foot diameter.' : ''}`
}

/** Where a two-part mould is split, or a base ends. The Profile view has the same seam to drag. */
function SeamControls() {
  const project = useStore((s) => s.project)
  const { setSeamHeight, setMouldType } = useStore.getState()
  const { curve, height } = firedOutline(project)
  const twoPart = project.mouldType === 'two-part'
  const [seam, best, most] = [seamOf(project), restOf(project), mostSeam(project)]
  const follows = project.seamHeight === null
  // Only what is below it holds on to a base.
  const holds = (at: number) => (twoPart ? holdsOn(catches(curve, at)) : catches(curve, at).bottom.length > 0)
  const held = holds(seam)
  const fixed = held && !holds(best)
  const place = twoPart ? 'the widest place' : 'the shape'
  const under = most < height ? ` It has to stay below the handle, so ${round(most)} mm is as high as it goes.` : ''
  return (
    <>
      <NumberField label="Seam height" help="mould.seam" unit="mm" value={round(seam)} min={round(clampSeam(0, height, most))} max={round(clampSeam(height, height, most))} step={0.5} onChange={setSeamHeight} hint={(twoPart ? (follows ? 'Follows the widest place as you change the shape. You can also drag it in the Profile view.' : `Stays where you put it. The widest place is at ${round(best)} mm.`) : follows ? 'Follows the shape: a third of the way up, or lower where the pot would catch. You can also drag it in the Profile view.' : 'Stays where you put it.') + under} />
      {held && (
        <div className="space-y-2 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[11px] leading-snug">
          <p>{fixed ? `The pot catches on the ${twoPart ? 'mould' : 'base'} here: see the red parts of its outline.` : twoPart ? 'No level seam will let this shape out.' : 'The pot narrows right from its foot, so a base can’t let go of it.'}</p>
          {!fixed && twoPart && <Button onClick={() => setMouldType('three-part')}>Change to three-part</Button>}
        </div>
      )}
      {!follows && (
        <Button className="w-full" onClick={() => setSeamHeight(null)}>
          <RotateCcw size={14} /> Follow {place}
        </Button>
      )}
    </>
  )
}

function MouldTab() {
  const mould = useStore((s) => s.project.mould)
  const mouldType = useStore((s) => s.project.mouldType)
  const [onePiece, twoPart] = [mouldType === 'one-piece', mouldType === 'two-part']
  const { setMould, resetMould } = useStore.getState()
  const base = useStore((s) => hasBase(s.project))
  const mostChamfer = Math.floor(maxEdgeChamfer(mould, onePiece ? 'one-piece' : undefined) * 2) / 2
  return (
    <>
      {twoPart && (
        <Section title="Seam" icon={<SplitSquareVertical size={15} />} help="mould.seam">
          <SeamControls />
        </Section>
      )}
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
          <Hint>{boxHint(mould.boxSize, mouldType, mould.footStyle === 'seam' && !base ? 'inset' : mould.footStyle)}</Hint>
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
        {twoPart && <NeedsSides>A two-part mould has the foot in its bottom half, so this does nothing here. It needs a mould with sides.</NeedsSides>}
        <Row label="Position" help="mould.footStyle">
          <Segmented<FootStyle>
            size="sm"
            value={mould.footStyle}
            onChange={(v) => setMould({ footStyle: v })}
            options={[
              { value: 'inset', label: 'Inset' },
              { value: 'outside', label: 'Outside' },
              { value: 'seam', label: 'Base' },
            ]}
          />
        </Row>
        {!onePiece && !twoPart && mould.footStyle === 'seam' && (base ? <SeamControls /> : <Hint>The handle starts too close to the foot to leave room for a base, so the foot is inset. Move the handle’s lower join up.</Hint>)}
      </Section>
      <Section title="Slip well" icon={<Droplets size={15} />} help="mould.slipWell">
        <NumberField label="Well height" help="mould.slipWell" unit="mm" value={mould.galleryHeight} min={5} max={60} onChange={(v) => setMould({ galleryHeight: v })} />
        <Adv inUse={changed(mould, 'galleryLedge')}>
          <NumberField label="Trimming ledge" help="mould.ledge" unit="mm" value={mould.galleryLedge} min={0} max={15} step={0.5} onChange={(v) => setMould({ galleryLedge: v })} />
        </Adv>
      </Section>
      {!onePiece && (
        <Section title="Keys" icon={<KeyRound size={15} />} help="mould.keys" advanced={{ inUse: changed(mould, 'keyRadius', 'keyLength', 'keyDepth', 'keyClearance', 'keyInset') }}>
          <NumberField label="Key radius" help="mould.keys" unit="mm" value={round(mould.keyRadius)} min={2} max={38} step={0.5} onChange={(v) => setMould({ keyRadius: v })} />
          <NumberField label="Key length" help="mould.keyLength" unit="mm" value={round(mould.keyLength)} min={round(2 * mould.keyRadius)} max={KEY_LENGTH} step={1} onChange={(v) => setMould({ keyLength: v })} />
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
  const mouldType = useStore((s) => s.project.mouldType)
  /** Whether there are side boards. */
  const sides = sideCount(mouldType) > 0
  const bottom = useStore((s) => (hasBase(s.project) ? 'base' : 'foot'))
  /** A base's board has them only without an air valve. */
  const baseCuts = bottom === 'base' && !mould.airRelease
  const cutBoards = !sides ? 'each board.' : mould.hollowBoards ? 'the base board.' : `each side board${baseCuts ? ' and the base board.' : `. The ${bottom} board has none${bottom === 'base' ? ' while it has an air valve' : ''}.`}`
  /** Its side boards really are trimmed (`lift` in mould.ts). */
  const trimmed = sideCount(mouldType) > 2 && mould.trimBoards && mould.boxSize === 'fit' && !(mould.hollowBoards && mould.endPlugs)
  const { setMould } = useStore.getState()
  return (
    <>
      <Section title="Clips and fit" icon={<Paperclip size={15} />} help="parts.clips">
        <NumberField label="Clip clearance" help="parts.clipClearance" unit="mm" value={mould.clipClearance} min={0} max={0.5} step={0.05} onChange={(v) => setMould({ clipClearance: v })} />
        <NumberField label="Board clearance" help="parts.boardClearance" unit="mm" value={mould.boardClearance} min={BOARD_CLEARANCE.min} max={BOARD_CLEARANCE.max} step={0.05} onChange={(v) => setMould({ boardClearance: v })} />
      </Section>
      <Section title="Print bed" icon={<Printer size={15} />} help="parts.brimEars">
        <Check label="Brim ears" help="parts.brimEars" checked={mould.brimEars} onChange={(brimEars) => setMould({ brimEars })} />
        <Hint>{mould.brimEars ? 'On every piece that stands on little plastic. Snip their small tabs flush after printing, and twist off any stubs inside the walls.' : 'Off, so add a brim in your slicer to the tall, thin pieces.'}</Hint>
      </Section>
      <Section title="Words on the box" icon={<Droplets size={15} />} help="parts.amounts">
        <Check label="Name and plaster amounts" help="parts.amounts" checked={mould.amountsOnWalls} onChange={(v) => setMould({ amountsOnWalls: v })} />
        <Hint>{mould.boxSize === 'fit' ? 'Raised letters on every wall.' : 'On a label that slides onto the wall, so you can use the walls again for another design.'} Set the mix in the Review tab.</Hint>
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
            {sides && <Hint>Only the {bottom} board has it. On the sides it would mark the pot.</Hint>}
            {mouldType === 'two-part' && <Hint>Only the bottom half has it. The top half pushes out through its opening.</Hint>}
          </>
        )}
      </Section>
      <Section title="Board and walls" icon={<Layers size={15} />} advanced={{ inUse: changed(mould, 'boxWallThickness', 'boxFloorThickness', 'snapHeight') }}>
        <NumberField label="Wall thickness" help="parts.walls" unit="mm" value={mould.boxWallThickness} min={0.8} max={5} step={0.1} onChange={(v) => setMould({ boxWallThickness: v })} />
        <NumberField label="Board thickness" help="parts.board" unit="mm" value={mould.boxFloorThickness} min={2.5} max={10} step={0.1} onChange={(v) => setMould({ boxFloorThickness: v })} />
        <NumberField label="Snap size" help="parts.snaps" unit="mm" value={mould.snapHeight} min={SNAP.least} max={SNAP.most} step={0.1} onChange={(v) => setMould({ snapHeight: v })} />
      </Section>
      {sides && (
        <Section title="Flexing boards" icon={<Grip size={15} />} help="parts.hollow">
          <Check label="Hollow, so they bend" help="parts.hollow" checked={mould.hollowBoards} onChange={(hollowBoards) => setMould({ hollowBoards })} />
          {mould.hollowBoards && <Check label="End plugs" help="parts.endPlugs" checked={mould.endPlugs} onChange={(endPlugs) => setMould({ endPlugs })} />}
          {mould.hollowBoards && mould.endPlugs && <Hint>Two loose plugs for each side board. Take them out before you squeeze its grips.</Hint>}
          {mould.hollowBoards && (
            <Adv inUse={changed(mould, 'shellThickness')}>
              <NumberField label="Shell thickness" help="parts.shell" unit="mm" value={mould.shellThickness} min={HOLLOW.shell.min} max={HOLLOW.shell.max} step={0.1} onChange={(v) => setMould({ shellThickness: v })} />
            </Adv>
          )}
          {sideCount(mouldType) > 2 && (
            <>
              <Check label="Trim the boards" help="parts.trim" checked={mould.trimBoards} onChange={(trimBoards) => setMould({ trimBoards })} />
              {trimmed && mould.hollowBoards && <Check label="Slots for the clips" help="parts.clipSlots" checked={mould.clipSlots} onChange={(clipSlots) => setMould({ clipSlots })} />}
              {trimmed && mould.hollowBoards && mould.clipSlots && <Check label="Pry bars" help="parts.pryBars" checked={mould.pryBars} onChange={(pryBars) => setMould({ pryBars })} />}
              {trimmed && mould.hollowBoards && mould.clipSlots && mould.pryBars && <Hint>Adds two to the pieces. They fit every mould with slots, so print them once, then untick this.</Hint>}
              {mould.trimBoards && mould.boxSize !== 'fit' && <Hint>Not in a fixed box size, whose walls have to fit every design.</Hint>}
              {mould.trimBoards && mould.boxSize === 'fit' && mould.hollowBoards && mould.endPlugs && <Hint>Not with end plugs, which need the full height.</Hint>}
            </>
          )}
          <Hint>{trimmed && mould.hollowBoards && mould.clipSlots ? 'Push the grip of a clip, or a pry bar, into each slot in the back of a side board, and push the two together. A pot with no room for slots has finger grips.' : mould.hollowBoards ? 'Squeeze the two bars on the back of a side board to pull it in from the plaster.' : 'Solid, with relief cuts to flex it by.'}</Hint>
        </Section>
      )}
      {(!sides || !mould.hollowBoards || baseCuts) && <Section title="Relief cuts" icon={<Scissors size={15} />} help="parts.relief">
        <NumberField label="Number of cuts" help="parts.reliefCount" value={mould.reliefCutCount} min={RELIEF_CUTS.min} max={RELIEF_CUTS.max} step={1} onChange={(v) => setMould({ reliefCutCount: v })} />
        <Adv inUse={changed(mould, 'reliefCutWidth')}>
          <NumberField label="Cut width" help="parts.relief" unit="mm" value={mould.reliefCutWidth} min={0.4} max={3} step={0.1} onChange={(v) => setMould({ reliefCutWidth: v })} />
        </Adv>
        <Adv inUse={changed(mould, 'reliefSkin')}>
          <NumberField label="Skin" help="parts.relief" unit="mm" value={round(mould.reliefSkin)} min={0.4} max={round(mould.boxFloorThickness - 0.5)} step={0.1} onChange={(v) => setMould({ reliefSkin: v })} />
        </Adv>
        <Hint>{mould.reliefCutCount === 0 ? 'None, so the board stays stiff.' : `Evenly spaced across ${cutBoards}`}</Hint>
      </Section>}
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
        {text.includes('Move the seam') && (
          <button type="button" onClick={() => useStore.getState().setSeamHeight(null)} className="mt-1.5 block rounded-md border border-current px-2 py-0.5 font-medium hover:bg-warn/10">
            Move the seam
          </button>
        )}
      </span>
    </div>
  )
}

const STEPS = (mouldType: MouldType, foot: 'inset' | 'outside' | 'base', air: boolean): string[] => [
  'Print every piece the way up it comes. Push a handle down through each clip jaw until it snaps.',
  'Close two walls round the board, so its edge sits in their groove, and slide a clip down each rail.',
  ...(mouldType === 'two-part' ? ['Push the reservoir plug into the rim on the top half’s board.'] : []),
  `Coat every face the plaster will touch with mould release.${air ? ' Smear the air plug and its seat with petroleum jelly and press it in flush.' : ''}`,
  'Mix the plaster and water in the table above, pour it to the top of the walls and let it set.',
  ...(mouldType === 'two-part' ? ['Pull the reservoir plug out of the top half.'] : []),
  'Pull the clips up. Turn the key on a clip handle in the slots of each seam to spread the walls, then pull them off sideways.',
  `Lift the plaster off the board.${air ? (mouldType === 'one-piece' ? ' The air valve can help.' : mouldType === 'two-part' ? ' The air valve can help with the bottom half. Push the top half’s board out through its opening.' : ` On the ${foot === 'base' ? 'base' : 'foot'}, the air valve can help.`) : ''} Sand the raised back down to the chamfer, and let the plaster dry fully.`,
  ...(mouldType === 'one-piece' ? [] : [mouldType === 'two-part' ? 'Put the top half on the bottom half, and strap them over the top and under the bottom.' : foot === 'inset' ? 'Close the sides round the foot, so their ridge sits in its groove, and strap them.' : foot === 'base' ? 'Put the sides together over the base, lower them onto its keys, and strap them.' : 'Stand the sides on the foot and strap them.']),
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

/** What to weigh out for each pour, and how it is worked out. */
function PlasterSection({ result, busy }: { result: MouldResult; busy: boolean }) {
  const project = useStore((s) => s.project)
  const { setPlaster } = useStore.getState()
  const { plaster: settings, mould } = project
  const { each, total } = useMemo(() => mixes(result.parts, settings), [result, settings])
  const weigh = (grams: number) => formatWeight(grams, settings.units)
  const label = result.pieces.some((p) => p.kind === 'label')
  const row = (name: string, plaster: number, water: number, strong = false) => (
    <tr key={name} className={strong ? 'font-semibold' : ''}>
      <th scope="row" className={`py-1.5 text-left ${strong ? 'font-semibold' : 'font-normal text-muted'}`}>{name}</th>
      <td className="py-1.5 text-right">{weigh(plaster)}</td>
      <td className="py-1.5 text-right">{weigh(water)}</td>
    </tr>
  )
  return (
    <Section title="Plaster and water" icon={<Droplets size={15} />} help="review.plaster">
      <table className={`w-full text-xs tabular-nums ${busy ? 'opacity-60' : ''}`}>
        <thead>
          <tr className="text-[11px] text-muted">
            <th scope="col" className="pb-1 text-left font-normal">Pour</th>
            <th scope="col" className="pb-1 text-right font-normal">Plaster</th>
            <th scope="col" className="pb-1 text-right font-normal">Water</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line border-t border-line">
          {each.map(({ part, mix }) => row(PART_LABEL[part.name], mix.plaster, mix.water))}
          {each.length > 1 && row('Total', total.plaster, total.water, true)}
        </tbody>
      </table>
      <Hint>
        Use a bucket that holds at least {formatBucket(bucketLitres(Math.max(...each.map((x) => x.mix.water))), settings.units)}{each.length > 1 ? `, or ${formatBucket(bucketLitres(total.water), settings.units)} to mix it all at once` : ''}. {sharingNote(project.mouldType, result)}
      </Hint>
      <NumberField label="Water to 100 parts plaster" help="review.waterRatio" value={settings.waterRatio} min={WATER_RATIO.min} max={WATER_RATIO.max} step={1} onChange={(waterRatio) => setPlaster({ waterRatio })} />
      <div className="flex flex-wrap gap-1.5">
        {([[WATER_RATIO.usual, 'usual'], [WATER_RATIO.easy, 'two to three']] as const).map(([ratio, name]) => (
          <button key={ratio} type="button" aria-pressed={settings.waterRatio === ratio} onClick={() => setPlaster({ waterRatio: ratio })} className={`rounded-md border px-2 py-1 text-xs ${settings.waterRatio === ratio ? 'border-accent text-accent' : 'border-line hover:border-accent hover:text-accent'}`}>
            {formatRatio(ratio)} <span className="text-muted">{name}</span>
          </button>
        ))}
      </div>
      <NumberField label="Extra to mix" help="review.extraPlaster" unit="%" value={settings.extraPercent} min={EXTRA_PLASTER.min} max={EXTRA_PLASTER.max} step={1} onChange={(extraPercent) => setPlaster({ extraPercent })} />
      <Row label="Units" help="review.units">
        <Segmented<WeightUnits> size="sm" value={settings.units} onChange={(units) => setPlaster({ units })} options={[{ value: 'g', label: 'g' }, { value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb, oz' }]} />
      </Row>
      {mould.amountsOnWalls && <Hint>These amounts are also printed on {label ? 'the label for each box' : 'the walls'}. If you change them after printing, go by this table{label ? ' or print new labels' : ''}.</Hint>}
    </Section>
  )
}

function ReviewTab({ result, busy, error, warnings }: MouldState) {
  const project = useStore((s) => s.project)
  const bed = useStore((s) => s.printBed)
  const ready = !!result && !busy && !error
  const slicerPrinter = useStore((s) => s.slicerPrinter)
  const printer = printerFor(slicerPrinter, bed)
  const { setSlicerPrinter } = useStore.getState()
  const [reading, setReading] = useState(false)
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
          <Button variant="primary" className="w-full" help="export.download" disabled={!ready} onClick={() => void saveEverything(result)}>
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
      {result && <PlasterSection result={result} busy={busy} />}
      <Section title="Guide to your mould" icon={<BookOpen size={15} />} help="review.guide">
        <Hint>A PDF to keep by the bench, with pictures of your own mould and steps to tick off.</Hint>
        <div className="flex gap-1.5">
          <Button className="flex-1" help="review.guide" disabled={!ready} onClick={() => setReading(true)}>
            <Eye size={14} /> Preview
          </Button>
          <Button className="flex-1" help="review.guide" disabled={!ready} onClick={() => result && void saveGuide(result)}>
            <Download size={14} /> Download
          </Button>
        </div>
        {reading && result && <GuidePreview result={result} onClose={() => setReading(false)} />}
      </Section>
      <Section title="Present" icon={<Clapperboard size={15} />} help="review.video">
        <VideoPanel result={result} ready={ready} />
      </Section>
      <PrototypeSection ready={ready} />
      <Section title="From print to pot" icon={<ListChecks size={15} />} help="review.steps">
        <ol className="list-decimal space-y-1.5 pl-4 text-xs leading-snug text-muted">
          {STEPS(project.mouldType, hasBase(project) ? 'base' : project.mould.footStyle === 'outside' ? 'outside' : 'inset', project.mould.airRelease).map((s) => (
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
