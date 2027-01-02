import { useEffect, useMemo, type ReactNode } from 'react'
import * as THREE from 'three'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { castScale } from '../core/pot'
import { bedOf, type BedSize } from '../core/printBed'
import type { MeshArrays, MouldResult, Project } from '../core/types'
import type { HelpId } from '../help/topics'
import type { ViewMode } from '../state/store'
import { useStore, type AssembledMode, type PreviewMode } from '../state/store'
import { Segmented } from './controls'
import { useGeometry } from './geometry'
import { helpHover } from './HelpCard'
import { PART_LABEL, footIsInset } from './labels'
import { bedsLayout, layoutView, NAME, pieceLayout, plasterLayout, releaseLayout, type Item } from './layout'
import { CARD, PlayerBar, usePlayback } from './Player'
import { ProcessView } from './ProcessView'
import { Scene } from './Scene'
import { useResolvedTheme } from './theme'
import { usePiece } from './usePiece'

/** Everything made from one mesh, so that copies share its geometry. */
function Copies({ mesh, items }: { mesh: MeshArrays; items: Item[] }) {
  const g = useGeometry(mesh)
  return items.map(({ key, color, opacity, position, turn = 0 }) => (
    <mesh key={key} geometry={g} position={position} rotation={[0, 0, (turn * Math.PI) / 180]}>
      <meshStandardMaterial
        color={color}
        roughness={0.75}
        transparent={opacity < 1}
        opacity={opacity}
        depthWrite={opacity === 1}
        side={THREE.DoubleSide}
        // Translucent walls share faces with the plaster inside them: push them back so the plaster wins.
        polygonOffset={opacity < 1}
        polygonOffsetFactor={2}
        polygonOffsetUnits={2}
      />
    </mesh>
  ))
}

function Items({ items }: { items: Item[] }) {
  const byMesh = new Map<MeshArrays, Item[]>()
  for (const x of items) byMesh.set(x.mesh, [...(byMesh.get(x.mesh) ?? []), x])
  return [...byMesh].map(([mesh, copies]) => <Copies key={copies[0].key} mesh={mesh} items={copies} />)
}

/** Controls along the bottom of the 3D view. */
const Bar = ({ children }: { children: ReactNode }) => <div className="pointer-events-none absolute inset-x-2 bottom-3 flex flex-col items-center gap-2 [&>*]:pointer-events-auto">{children}</div>

/** The mould in 3D. In the pieces view, anything too big for a `bed` mm printer is red. */
export function MouldView({ result, project, view, bed }: { result: MouldResult; project: Project; view: ViewMode; bed: BedSize }) {
  const onBeds = useStore((s) => s.onBeds)
  if (view === 'preview') return <Preview result={result} project={project} />
  if (view === 'pieces')
    return (
      <>
        {onBeds ? <Beds result={result} bed={bed} /> : <Plain result={result} view="pieces" bed={bed} />}
        <Bar>
          <Segmented
            size="sm"
            value={onBeds ? 'beds' : 'each'}
            onChange={(v) => useStore.getState().setOnBeds(v === 'beds')}
            options={[
              { value: 'each', label: 'One of each', help: 'pieces.layout' },
              { value: 'beds', label: 'Print beds', help: 'pieces.layout' },
            ]}
          />
        </Bar>
      </>
    )
  return <Assembled result={result} project={project} bed={bed} />
}

/** The boxes with their plaster, pulled apart, or the whole job from box to pot as an animation. */
function Assembled({ result, project, bed }: { result: MouldResult; project: Project; bed: BedSize }) {
  const mode = useStore((s) => s.assembledMode)
  const modes = (
    <Segmented<AssembledMode>
      size="sm"
      value={mode}
      onChange={useStore.getState().setAssembledMode}
      options={[
        { value: 'boxes', label: 'Boxes', help: 'assembled.boxes' },
        { value: 'process', label: 'Step by step', help: 'assembled.process' },
      ]}
    />
  )
  if (mode === 'process')
    return (
      <ProcessView result={result} project={project}>
        {(player, scene) => (
          <>
            <Above>{scene}</Above>
            <Bar>
              {player}
              {modes}
            </Bar>
          </>
        )}
      </ProcessView>
    )
  return (
    <>
      <Plain result={result} view="assembled" bed={bed} />
      <Bar>{modes}</Bar>
    </>
  )
}

function Plain({ result, view, bed }: { result: MouldResult; view: 'pieces' | 'assembled'; bed: BedSize }) {
  const { items, names, ...camera } = useMemo(() => layoutView(result, view, bed), [result, view, bed])
  const dark = useResolvedTheme() === 'dark'
  return (
    <Scene {...camera}>
      <Items items={items} />
      {names?.map(({ key, lines, position }) => <GroundText key={key} lines={lines} line={NAME.line} color={dark ? '#a1a1aa' : '#57534e'} position={position} />)}
    </Scene>
  )
}

/** Lettering that lies on the ground. `position` is the middle of its top edge, or its left end. */
function GroundText({ lines, line, color, position, left = false }: { lines: string[]; line: number; color: string; position: [number, number, number]; left?: boolean }) {
  const text = lines.join('\n')
  const { texture, width, height } = useMemo(() => {
    const lines = text.split('\n')
    const px = 112
    const font = '600 92px system-ui, sans-serif'
    const canvas = document.createElement('canvas')
    const ctx = canvas.getContext('2d')!
    ctx.font = font
    canvas.width = Math.ceil(Math.max(...lines.map((l) => ctx.measureText(l).width))) + 8
    canvas.height = lines.length * px
    // Setting the size clears the font.
    ctx.font = font
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    lines.forEach((l, i) => ctx.fillText(l, canvas.width / 2, (i + 0.5) * px + 4))
    const texture = new THREE.CanvasTexture(canvas)
    texture.colorSpace = THREE.SRGBColorSpace
    texture.anisotropy = 8
    return { texture, width: canvas.width / px, height: lines.length }
  }, [text, color])
  useEffect(() => () => texture.dispose(), [texture])
  const [x, y, z] = position
  return (
    <mesh position={[x + (left ? (width * line) / 2 : 0), y - (height * line) / 2, z + 0.3]}>
      <planeGeometry args={[width * line, height * line]} />
      <meshBasicMaterial map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  )
}

function Beds({ result, bed }: { result: MouldResult; bed: BedSize }) {
  const { items, beds, ...camera } = useMemo(() => bedsLayout(result, bed), [result, bed])
  const { width, depth } = bedOf(bed)
  const dark = useResolvedTheme() === 'dark'
  return (
    <Scene {...camera} grid={false}>
      {beds.map(([x, y], i) => (
        <group key={i} position={[x + width / 2, y + depth / 2, 0]}>
          <mesh position={[0, 0, -1.6]}>
            <boxGeometry args={[width, depth, 2]} />
            <meshStandardMaterial color={dark ? '#26262b' : '#dcd9d4'} roughness={0.9} />
          </mesh>
          <gridHelper args={[width, Math.round(width / 20), dark ? '#3d3d44' : '#bfbab3', dark ? '#3d3d44' : '#bfbab3']} rotation={[Math.PI / 2, 0, 0]} scale={[1, 1, depth / width]} position={[0, 0, -0.4]} />
          <GroundText lines={[`Bed ${i + 1} of ${beds.length}`]} line={16} color={dark ? '#a1a1aa' : '#57534e'} position={[-width / 2, -depth / 2 - 4, 0]} left />
        </group>
      ))}
      <Items items={items} />
    </Scene>
  )
}

function PieceSlider({ label, help, limits, value, onChange }: { label: string; help: HelpId; limits: { min: number; max: number }; value: number; onChange: (mm: number) => void }) {
  return (
    <label className="contents" {...helpHover(help)}>
      <span>{label}</span>
      <input type="range" min={limits.min} max={limits.max} step={0.5} value={value} onChange={(e) => onChange(Number(e.target.value))} className="w-28 accent-accent sm:w-40" />
      <span className="w-12 text-right tabular-nums">{value} mm</span>
    </label>
  )
}

/** On a phone the 3D view ends above the controls, which would hide too much of it. */
const Above = ({ children }: { children: ReactNode }) => <div className="absolute inset-x-0 bottom-28 top-0 md:bottom-0">{children}</div>

function Preview({ result, project }: { result: MouldResult; project: Project }) {
  const mode = useStore((s) => s.previewMode)
  const wall = useStore((s) => s.pieceWall)
  const rim = useStore((s) => s.pieceRim)
  const { setPreviewMode, setPieceWall, setPieceRim } = useStore.getState()
  const piece = usePiece(project, wall, rim, mode !== 'plaster')?.piece ?? null
  const modes = (
    <Segmented<PreviewMode>
      size="sm"
      value={mode}
      onChange={setPreviewMode}
      options={[
        { value: 'piece', label: 'Finished piece', help: 'preview.piece' },
        { value: 'plaster', label: 'Plaster only', help: 'preview.plaster' },
        { value: 'release', label: 'Release', help: 'preview.release' },
      ]}
    />
  )
  if (mode === 'release') return <ReleasePlayer result={result} piece={piece} footInset={footIsInset(result, project)} modes={modes} />
  return (
    <>
      {mode === 'plaster' ? <PlasterOnly result={result} /> : piece && <Above><FinishedPiece piece={piece} scale={1 / castScale(project.shrinkagePercent)} /></Above>}
      <Bar>
        {mode === 'piece' && (
          <div className={`grid grid-cols-[auto_auto_auto] items-center gap-x-3 gap-y-1 ${CARD}`}>
            <PieceSlider label="Wall thickness" help="preview.wall" limits={PIECE_WALL} value={wall} onChange={setPieceWall} />
            <PieceSlider label="Rim radius" help="preview.rim" limits={PIECE_RIM} value={rim} onChange={setPieceRim} />
          </div>
        )}
        {modes}
      </Bar>
    </>
  )
}

function FinishedPiece({ piece, scale }: { piece: MeshArrays; scale: number }) {
  const { items, ...camera } = useMemo(() => pieceLayout(piece, scale), [piece, scale])
  return (
    <Scene {...camera}>
      <group scale={scale}>
        <Items items={items} />
      </group>
    </Scene>
  )
}

function PlasterOnly({ result }: { result: MouldResult }) {
  const { items, ...camera } = useMemo(() => plasterLayout(result), [result])
  return (
    <Scene {...camera}>
      <Items items={items} />
    </Scene>
  )
}

/** How long the whole release takes to play, ms. */
const PLAY_TIME = 7000

function ReleasePlayer({ result, piece, footInset, modes }: { result: MouldResult; piece: MeshArrays | null; footInset: boolean; modes: ReactNode }) {
  const playback = usePlayback(PLAY_TIME)
  const { t } = playback
  const release = useMemo(() => releaseLayout(result, piece, footInset), [result, piece, footInset])
  const step = release.steps.find((s) => t < s.to) ?? release.steps[release.steps.length - 1]
  const caught = result.lockedParts
  return (
    <>
      <Above>
        <Scene center={release.center} size={release.size} fitKey={release.fitKey} frame={() => release}>
          <Items items={release.at(t)} />
        </Scene>
      </Above>
      <Bar>
        <PlayerBar playback={playback} label="How far the mould has come apart" step={step.label}>
          <div className="flex justify-between gap-3">
            <span className="text-muted">{t <= 0 ? 'Closed' : t >= 1 ? 'Apart' : step.label}</span>
            <span className={`text-right font-medium ${caught.length ? 'text-danger' : ''}`}>
              {caught.length === 0 ? 'Every part lets go' : caught[0] === 'one-piece' ? 'The pot catches on the plaster' : `${caught.map((p) => PART_LABEL[p]).join(', ')} ${caught.length > 1 ? 'catch' : 'catches'} on the pot`}
            </span>
          </div>
        </PlayerBar>
        {modes}
      </Bar>
    </>
  )
}
