import { Pause, Play } from 'lucide-react'
import { useEffect, useMemo, useState, type ReactNode } from 'react'
import * as THREE from 'three'
import { PIECE_RIM, PIECE_WALL } from '../core/piece'
import { castScale } from '../core/pot'
import type { MeshArrays, MouldResult, Project } from '../core/types'
import type { HelpId } from '../help/topics'
import type { ViewMode } from '../state/store'
import { useStore, type PreviewMode } from '../state/store'
import { Segmented } from './controls'
import { helpHover } from './HelpCard'
import { PART_LABEL } from './labels'
import { bedsLayout, layoutView, pieceLayout, plasterLayout, releaseLayout, type Item } from './layout'
import { Scene } from './Scene'
import { useResolvedTheme } from './theme'
import { usePiece } from './usePiece'

/** Flat-shaded geometry (manifold shares vertices across sharp edges, so smooth normals would smear them). */
function useGeometry(m: MeshArrays) {
  const g = useMemo(() => {
    const indexed = new THREE.BufferGeometry()
    indexed.setAttribute('position', new THREE.BufferAttribute(m.positions, 3))
    indexed.setIndex(new THREE.BufferAttribute(m.indices, 1))
    const flat = indexed.toNonIndexed()
    indexed.dispose()
    flat.computeVertexNormals()
    return flat
  }, [m])
  useEffect(() => () => g.dispose(), [g])
  return g
}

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
const CARD = 'rounded-xl border border-line bg-panel/90 px-3 py-2 text-xs shadow-sm backdrop-blur'

/** The mould in 3D. In the pieces view, anything too big for a `bed` mm printer is red. */
export function MouldView({ result, project, view, bed }: { result: MouldResult; project: Project; view: ViewMode; bed: number }) {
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
  return <Plain result={result} view="assembled" bed={bed} />
}

function Plain({ result, view, bed }: { result: MouldResult; view: 'pieces' | 'assembled'; bed: number }) {
  const { items, ...camera } = useMemo(() => layoutView(result, view, bed), [result, view, bed])
  return (
    <Scene {...camera}>
      <Items items={items} />
    </Scene>
  )
}

/** Lettering that lies on the ground in front of a bed. */
function BedLabel({ text, color, position }: { text: string; color: string; position: [number, number, number] }) {
  const texture = useMemo(() => {
    const canvas = document.createElement('canvas')
    canvas.width = 720
    canvas.height = 128
    const ctx = canvas.getContext('2d')!
    ctx.font = '600 92px system-ui, sans-serif'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = color
    ctx.fillText(text, 0, 68)
    const t = new THREE.CanvasTexture(canvas)
    t.colorSpace = THREE.SRGBColorSpace
    t.anisotropy = 8
    return t
  }, [text, color])
  useEffect(() => () => texture.dispose(), [texture])
  return (
    <mesh position={position}>
      <planeGeometry args={[90, 16]} />
      <meshBasicMaterial map={texture} transparent toneMapped={false} />
    </mesh>
  )
}

function Beds({ result, bed }: { result: MouldResult; bed: number }) {
  const { items, beds, ...camera } = useMemo(() => bedsLayout(result, bed), [result, bed])
  const dark = useResolvedTheme() === 'dark'
  return (
    <Scene {...camera} grid={false}>
      {beds.map(([x, y], i) => (
        <group key={i} position={[x + bed / 2, y + bed / 2, 0]}>
          <mesh position={[0, 0, -1.6]}>
            <boxGeometry args={[bed, bed, 2]} />
            <meshStandardMaterial color={dark ? '#26262b' : '#dcd9d4'} roughness={0.9} />
          </mesh>
          <gridHelper args={[bed, Math.round(bed / 20), dark ? '#3d3d44' : '#bfbab3', dark ? '#3d3d44' : '#bfbab3']} rotation={[Math.PI / 2, 0, 0]} position={[0, 0, -0.4]} />
          <BedLabel text={`Bed ${i + 1} of ${beds.length}`} color={dark ? '#a1a1aa' : '#57534e'} position={[-bed / 2 + 45, -bed / 2 - 12, 0]} />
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
  const piece = usePiece(project, wall, rim, mode !== 'plaster')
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
  if (mode === 'release') return <ReleasePlayer result={result} piece={piece} footInset={project.mould.footStyle === 'inset'} modes={modes} />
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
  const [t, setT] = useState(0)
  const [playing, setPlaying] = useState(false)
  const release = useMemo(() => releaseLayout(result, piece, footInset), [result, piece, footInset])
  useEffect(() => {
    if (!playing) return
    let last = performance.now()
    let frame = requestAnimationFrame(function tick(now) {
      const step = Math.max(0, now - last) / PLAY_TIME
      last = now
      setT((was) => Math.min(1, was + step))
      frame = requestAnimationFrame(tick)
    })
    return () => cancelAnimationFrame(frame)
  }, [playing])
  useEffect(() => {
    if (t >= 1) setPlaying(false)
  }, [t])
  const toggle = () => {
    if (!playing && t >= 1) setT(0)
    setPlaying(!playing)
  }
  const step = release.steps.find((s) => t < s.to) ?? release.steps[release.steps.length - 1]
  const caught = result.lockedParts
  return (
    <>
      <Above>
        <Scene center={release.center} size={release.size} fitKey={release.fitKey}>
          <Items items={release.at(t)} />
        </Scene>
      </Above>
      <Bar>
        <div className={`w-full max-w-md space-y-1.5 ${CARD}`}>
          <div className="flex items-center gap-3">
            <button type="button" onClick={toggle} aria-label={playing ? 'Pause' : 'Play'} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-accent text-accent-fg">
              {playing ? <Pause size={15} /> : <Play size={15} />}
            </button>
            <input
              type="range"
              aria-label="How far the mould has come apart"
              aria-valuetext={`${Math.round(t * 100)}%: ${step.label}`}
              min={0}
              max={1}
              step={0.005}
              value={t}
              onChange={(e) => {
                setPlaying(false)
                setT(Number(e.target.value))
              }}
              className="min-w-0 flex-1 accent-accent"
            />
          </div>
          <div className="flex justify-between gap-3">
            <span className="text-muted">{t <= 0 ? 'Closed' : t >= 1 ? 'Apart' : step.label}</span>
            <span className={`text-right font-medium ${caught.length ? 'text-danger' : ''}`}>
              {caught.length === 0 ? 'Every part lets go' : caught[0] === 'one-piece' ? 'The pot catches on the plaster' : `${caught.map((p) => PART_LABEL[p]).join(', ')} ${caught.length > 1 ? 'catch' : 'catches'} on the pot`}
            </span>
          </div>
        </div>
        {modes}
      </Bar>
    </>
  )
}
