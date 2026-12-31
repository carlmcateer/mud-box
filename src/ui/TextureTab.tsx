// Adapted from Mud Wire (the Texture tab and AttractorsPanel.tsx there).
import { AlignVerticalSpaceAround, Crosshair, ImagePlus, Link, Minus, Plus, Spline, Trash2, Unlink, Waves } from 'lucide-react'
import { useMemo, useRef } from 'react'
import { hasBase } from '../core/pot'
import { defaultFades, FLUTES, MAX_ATTRACTORS, MIN_ROUND_FADE, sideCount } from '../core/defaults'
import { buildProfile } from '../core/profile'
import { bubblesAround, cutsFlat, flutesAround, goesOutward, textureBand, textureReach, TEXTURES, wavesAround } from '../core/textures'
import type { Attractor, MouldType, TextureSettings } from '../core/types'
import { loadTextureImage, TEXTURE_IMAGE_ACCEPT, textureImageUrl } from '../io/textureImage'
import { useStore } from '../state/store'
import { Adv, Button, Check, NumberField, Row, Section, Segmented } from './controls'
import { HelpTip } from './HelpCard'

const round = (n: number) => Math.round(n * 10) / 10

/** Grow is drawn in the accent colour and fade in orange, in the list and in the Profile view. */
export const ATTRACTOR_COLORS = { grow: 'var(--accent)', fade: '#ea580c' } as const

const Note = ({ children }: { children: React.ReactNode }) => <p className="text-[11px] leading-snug text-muted">{children}</p>

export function TextureTab() {
  const drawn = useStore((s) => s.project.potSource === 'profile')
  const t = useStore((s) => s.project.pot.texture)
  const mouldType = useStore((s) => s.project.mouldType)
  const sides = sideCount(mouldType)
  const onePiece = sides === 0
  const base = useStore((s) => hasBase(s.project))
  const leastFoot = onePiece || base ? 0 : MIN_ROUND_FADE
  const { setTexture, editAsProfile } = useStore.getState()
  const on = t.type !== 'none'
  const fromFile = useStore((s) => s.project.potSource === 'import')
  if (fromFile)
    return (
      <Section title="Surface texture" icon={<Waves size={15} />}>
        <Note>Textures go on a pot drawn here. This one is imported, so add any texture in the program it came from.</Note>
      </Section>
    )
  if (!drawn)
    return (
      <Section title="Surface texture" icon={<Waves size={15} />}>
        <Note>Textures go on a pot drawn as a profile. This design uses a built-in cup. Turn it into a profile first; the shape may change slightly.</Note>
        <Button className="w-full" help="form.edit" onClick={editAsProfile}>
          <Spline size={14} /> Edit as a profile
        </Button>
      </Section>
    )
  const [each, waves] = [Math.max(1, sides), wavesAround(t, { sides })]
  return (
    <>
      <Section title="Surface texture" icon={<Waves size={15} />} help="texture.type">
        <div className="grid grid-cols-2 gap-1.5" role="radiogroup" aria-label="Texture">
          {TEXTURES.map((x) => (
            <button
              key={x.id}
              type="button"
              role="radio"
              aria-checked={t.type === x.id}
              onClick={() => setTexture({ type: x.id })}
              className={`rounded-lg border px-2 py-1.5 text-xs transition ${t.type === x.id ? 'border-accent bg-accent-soft font-semibold' : 'border-line hover:bg-panel-2'}`}
            >
              {x.label}
            </button>
          ))}
        </div>
        <Note>{TEXTURES.find((x) => x.id === t.type)!.description}</Note>
        {on && (
          <>
            {t.type === 'image' && <PicturePicker />}
            {t.type === 'flutes' && <FluteCut t={t} />}
            {!cutsFlat(t) && <NumberField label={goesOutward(t.type) ? 'Amplitude' : 'Depth'} help="texture.amplitude" unit="mm" value={round(t.amplitude)} min={0} max={10} step={0.1} onChange={(v) => setTexture({ amplitude: v })} />}
            {t.type === 'flutes' && <FluteCount t={t} sides={sides} />}
            {t.type === 'waves' && (
              <NumberField
                label="Waves around"
                help="texture.count"
                value={waves}
                min={each}
                max={Math.floor(80 / each) * each}
                step={each}
                onChange={(v) => setTexture({ count: v })}
                hint={onePiece ? undefined : perSide(waves, sides)}
              />
            )}
            {(t.type === 'bubbles' || t.type === 'facets') && <BubbleSize t={t} sides={sides} />}
            {t.type === 'facets' && (
              <NumberField label="Randomness" help="texture.facets" unit="%" value={t.facetRandomness} min={0} max={100} onChange={(v) => setTexture({ facetRandomness: v })} hint={sides > 0 ? 'Uneven, but the same on every side, so they are still one piece.' : '0 is even rows. More looks hand carved.'} />
            )}
            {t.type === 'image' && <ImageControls t={t} sides={sides} />}
          </>
        )}
      </Section>
      {on && <SmoothBands t={t} mouldType={mouldType} />}
      {on && (
        <Section title="Letting go of the mould" icon={<Unlink size={15} />} help="texture.release">
          <NumberField
            label="Seam fade"
            help="texture.seamFade"
            unit="°"
            value={t.seamFadeAngle}
            min={0}
            max={90}
            onChange={(v) => setTexture({ seamFadeAngle: v })}
            hint={mouldType === 'two-part' ? 'Does nothing in a two-part mould, whose seam is level.' : onePiece ? 'Does nothing in a one-piece mould, which has no seam.' : cutsFlat(t) ? 'Flat faces let go without it, because a ridge lies on every seam.' : sides === 2 ? 'Smooths the texture away towards the two seams, where it would lock into the plaster.' : `Smooths the texture away towards the ${sides} seams. With this many sides, most textures let go without it.`}
          />
          <NumberField label="Rim fade" help="texture.edgeFade" unit="mm" value={t.rimFadeHeight} min={0} max={50} step={0.5} onChange={(v) => setTexture({ rimFadeHeight: v })} hint={t.rimFadeHeight === 0 ? 'The texture runs right to the rim, which is cut off flat.' : onePiece ? `Fading out here can lock the pot into a ${mouldType} mould. 0 runs the texture right to the rim.` : 'Smooths the texture away over this height below the rim.'} />
          <Adv inUse={t.footFadeHeight !== defaultFades(mouldType, t, base ? 'seam' : 'inset').footFadeHeight}>
            <NumberField label="Foot fade" help="texture.edgeFade" unit="mm" value={Math.max(t.footFadeHeight, leastFoot)} min={leastFoot} max={50} step={0.5} onChange={(v) => setTexture({ footFadeHeight: v })} hint={onePiece ? (t.footFadeHeight > 0 ? `Fading out here can lock the pot into a ${mouldType} mould. 0 runs the texture right to the foot.` : undefined) : base ? (t.footFadeHeight > 0 ? 'Fading out here can lock the pot into the base. 0 runs the texture right to the foot.' : undefined) : 'At least 1 mm, because the foot part is round.'} />
          </Adv>
        </Section>
      )}
      {on && (
        <Section title="Z gradient" icon={<Waves size={15} className="rotate-90" />} help="texture.gradient" advanced={{ inUse: t.gradientStrength > 0 }}>
          <NumberField label="Strength" help="texture.gradient" unit="%" value={t.gradientStrength} min={0} max={100} onChange={(v) => setTexture({ gradientStrength: v })} hint="0 is the same all the way up. More fades the texture away from the peak." />
          <NumberField label="Peak" help="texture.gradient" unit="%" value={t.gradientPeak} min={0} max={100} onChange={(v) => setTexture({ gradientPeak: v })} hint="Where it is strongest: 0 is the foot, 100 the rim." />
        </Section>
      )}
      <Attractors />
    </>
  )
}

/** Where the seams are, by the number of sides, counted as attractor angles are. */
const SEAMS: Record<number, string> = { 2: ' The seams are at 90° and −90°.', 3: ' The seams are at 60°, −60° and 180°.', 4: ' The seams are at 45°, −45°, 135° and −135°.' }

const perSide = (count: number, sides: number) => `${count / sides} on each of the ${sides} sides, so they are all the same piece.`

function FluteCut({ t }: { t: TextureSettings }) {
  const { setTexture } = useStore.getState()
  return (
    <Row label="Cut" help="texture.flutes">
      <Segmented<TextureSettings['fluteCut']>
        size="sm"
        value={t.fluteCut}
        // Flat faces are usually wider, so a number you haven't changed goes with the cut.
        onChange={(fluteCut) => setTexture({ fluteCut, ...(t.fluteCount === FLUTES[t.fluteCut] ? { fluteCount: FLUTES[fluteCut] } : {}) })}
        options={[
          { value: 'scooped', label: 'Scooped' },
          { value: 'flat', label: 'Flat' },
        ]}
      />
    </Row>
  )
}

const usePotSize = () => {
  const points = useStore((s) => s.project.pot.points)
  return useMemo(() => buildProfile(points), [points])
}

function FluteCount({ t, sides }: { t: TextureSettings; sides: number }) {
  const { maxRadius } = usePotSize()
  const each = Math.max(1, sides)
  const count = flutesAround(t, { sides })
  const hints = [...(sides > 0 ? [perSide(count, sides)] : []), ...(cutsFlat(t) ? [`Fewer cuts go deeper: these are ${textureReach(t, maxRadius, sides).toFixed(1)} mm deep at the widest part.`] : [])]
  return <NumberField label="Cuts around" help="texture.flutes" value={count} min={Math.ceil(FLUTES.min / each) * each} max={Math.floor(FLUTES.max / each) * each} step={each} onChange={(v) => useStore.getState().setTexture({ fluteCount: v })} hint={hints.length > 0 ? hints.join(' ') : undefined} />
}

/** Parts of the pot the texture leaves alone, with a clear edge. */
function SmoothBands({ t, mouldType }: { t: TextureSettings; mouldType: MouldType }) {
  const { height } = usePotSize()
  const { setTexture } = useStore.getState()
  const band = textureBand(t, height)
  const max = Math.max(1, Math.floor(height))
  const used = t.plainFoot + t.plainRim > 0
  const hint = band.to - band.from < 1 ? 'There is no room left for the texture.' : sideCount(mouldType) === 0 && used ? `A texture that stops short usually locks the pot into a ${mouldType} mould.` : 'The texture stops at a clear edge here. 0 runs it to the end.'
  return (
    <Section title="Smooth bands" icon={<AlignVerticalSpaceAround size={15} />} help="texture.band">
      <NumberField label="Smooth below the rim" help="texture.band" unit="mm" value={round(t.plainRim)} min={0} max={max} step={0.5} onChange={(v) => setTexture({ plainRim: v })} />
      <NumberField label="Smooth above the foot" help="texture.band" unit="mm" value={round(t.plainFoot)} min={0} max={max} step={0.5} onChange={(v) => setTexture({ plainFoot: v })} hint={hint} />
    </Section>
  )
}

function BubbleSize({ t, sides }: { t: TextureSettings; sides: number }) {
  const name = t.type === 'facets' ? 'Facet' : 'Bubble'
  const around = bubblesAround(t, { circumference: 2 * Math.PI * usePotSize().maxRadius, sides })
  const locked = useStore((s) => s.lockBubbles)
  const { setTexture, setLockBubbles } = useStore.getState()
  const fit = (v: number) => Math.min(Math.max(round(v), 4), 100)
  // A side stops at its limits, so the proportions are remembered until the sizes change some other way.
  const kept = useRef({ width: 0, height: 0, ratio: 1 })
  const ratio = kept.current.width === t.bubbleWidth && kept.current.height === t.bubbleHeight ? kept.current.ratio : t.bubbleHeight / t.bubbleWidth
  const resize = (width: number, height: number) => {
    kept.current = { width, height, ratio }
    setTexture({ bubbleWidth: width, bubbleHeight: height })
  }
  return (
    <>
      <NumberField label={`${name} width`} help="texture.bubbles" unit="mm" value={t.bubbleWidth} min={4} max={100} step={0.5} onChange={(v) => (locked ? resize(v, fit(v * ratio)) : setTexture({ bubbleWidth: v }))} hint={`Rounded to ${around} round the pot${sides > 0 ? `: ${perSide(around, sides)}` : '.'}`} />
      <button
        type="button"
        aria-pressed={locked}
        onClick={() => setLockBubbles(!locked)}
        className={`flex w-full items-center justify-center gap-1.5 rounded-md border px-2 py-1 text-xs transition ${locked ? 'border-accent bg-accent-soft text-accent' : 'border-line text-muted hover:text-fg'}`}
      >
        {locked ? <Link size={13} /> : <Unlink size={13} />} {locked ? 'Proportions locked' : 'Lock proportions'}
      </button>
      <NumberField label={`${name} height`} help="texture.bubbles" unit="mm" value={t.bubbleHeight} min={4} max={100} step={0.5} onChange={(v) => (locked ? resize(fit(v / ratio), v) : setTexture({ bubbleHeight: v }))} />
    </>
  )
}

function PicturePicker() {
  const image = useStore((s) => s.project.pot.texture.image)
  const { setTexture, notify } = useStore.getState()
  const input = useRef<HTMLInputElement>(null)
  const url = useMemo(() => (image ? textureImageUrl(image) : null), [image])
  return (
    <div className="flex items-center gap-2.5 rounded-lg border border-line bg-panel-2/60 p-2.5">
      {url && <img src={url} alt="" className="h-12 w-12 shrink-0 rounded border border-line bg-white object-contain" />}
      <div className="min-w-0 flex-1 space-y-1.5">
        <HelpTip id="texture.image" className="max-w-full">
          <span className="truncate text-xs">{image ? image.name : 'No picture yet'}</span>
        </HelpTip>
        <div className="flex gap-1">
          <Button className="flex-1 text-xs" onClick={() => input.current?.click()}>
            <ImagePlus size={13} /> {image ? 'Replace…' : 'Choose…'}
          </Button>
          {image && (
            <Button variant="ghost" title="Remove picture" onClick={() => setTexture({ image: null })}>
              <Trash2 size={13} />
            </Button>
          )}
        </div>
      </div>
      <input
        ref={input}
        type="file"
        accept={TEXTURE_IMAGE_ACCEPT}
        className="hidden"
        aria-label="Picture for the texture"
        onChange={async (e) => {
          const file = e.target.files?.[0]
          e.target.value = ''
          if (!file) return
          try {
            setTexture({ image: await loadTextureImage(file) })
          } catch (err) {
            notify({ kind: 'error', text: err instanceof Error ? err.message : String(err) })
          }
        }}
      />
    </div>
  )
}

function ImageControls({ t, sides }: { t: TextureSettings; sides: number }) {
  const { setTexture } = useStore.getState()
  const tile = t.imageFit === 'tile'
  return (
    <>
      <Row label="Fit" help="texture.imageFit">
        <Segmented<TextureSettings['imageFit']>
          size="sm"
          value={t.imageFit}
          onChange={(imageFit) => setTexture({ imageFit, imageScale: imageFit === 'tile' ? 30 : 100 })}
          options={[
            { value: 'wrap', label: 'Wrap' },
            { value: 'tile', label: 'Tile' },
          ]}
        />
      </Row>
      <NumberField label={tile ? 'Tile width' : 'Scale'} help="texture.imageFit" unit={tile ? 'mm' : '%'} value={t.imageScale} min={10} max={400} onChange={(v) => setTexture({ imageScale: v })} hint={tile ? `Rounded so that whole tiles fit ${sides > 0 ? 'on each side, so the sides are the same piece' : 'round the pot'}.` : `100% goes once round, and from the foot to the rim.${sides > 0 ? ' The sides will differ, so each needs its own board. Tile repeats the picture on every side.' : ''}`} />
      <NumberField label="Horizontal position" help="texture.imagePosition" unit="%" value={t.imageHorizontalPosition} min={0} max={100} onChange={(v) => setTexture({ imageHorizontalPosition: v })} />
      <NumberField label="Vertical position" help="texture.imagePosition" unit="%" value={t.imageVerticalPosition} min={0} max={100} onChange={(v) => setTexture({ imageVerticalPosition: v })} />
      <Check label="Repeat horizontally" help="texture.imagePosition" checked={t.imageRepeatHorizontal} onChange={(v) => setTexture({ imageRepeatHorizontal: v })} />
      <Check label="Repeat vertically" help="texture.imagePosition" checked={t.imageRepeatVertical} onChange={(v) => setTexture({ imageRepeatVertical: v })} />
      <Check label="Invert (white stands out)" help="texture.image" checked={t.imageInvert} onChange={(v) => setTexture({ imageInvert: v })} />
    </>
  )
}

/** Points and planes that bring the texture out, or smooth it away, near them. */
function Attractors() {
  const points = useStore((s) => s.project.pot.points)
  const t = useStore((s) => s.project.pot.texture)
  const selected = useStore((s) => s.selectedAttractor)
  const sides = useStore((s) => sideCount(s.project.mouldType))
  const { addAttractor, setAttractor, removeAttractor, selectAttractor, setTexture, setView } = useStore.getState()
  const { height, maxRadius } = useMemo(() => buildProfile(points), [points])
  const off = t.type === 'none'
  const full = t.attractors.length >= MAX_ATTRACTORS
  const add = (kind: Attractor['kind']) => {
    const [r, z] = [Math.round(maxRadius), Math.round(height / 2)]
    const common = { kind, height: z, secondHeight: z, angle: 0, effect: 'grow', strength: 100 } as const
    addAttractor(
      kind === 'point'
        ? { ...common, distanceFromAxis: r, secondDistanceFromAxis: r + 60, reach: Math.max(20, Math.round(height / 4)) }
        : { ...common, distanceFromAxis: -r - 20, secondDistanceFromAxis: r + 20, reach: Math.max(15, Math.round(height / 5)) },
    )
    setView('profile')
  }
  return (
    <Section title="Attractors" icon={<Crosshair size={15} />} help="attractor.about" disabled={off} note={off ? 'Pick a texture first. Attractors bring it out, or smooth it away, in part of the pot.' : undefined}>
      <Note>Place them in the Profile view. A plane is a line that runs straight through the pot, front to back.</Note>
      <div className="flex gap-1.5">
        <Button className="flex-1" disabled={full} onClick={() => add('point')}>
          <Plus size={13} /> Point
        </Button>
        <Button className="flex-1" disabled={full} onClick={() => add('plane')}>
          <Minus size={13} /> Plane
        </Button>
      </div>
      {t.attractors.length > 0 && (
        <div className="space-y-1.5">
          {t.attractors.map((a, i) => {
            const open = a.id === selected
            const set = (patch: Partial<Attractor>) => setAttractor(a.id, patch)
            return (
              <div key={a.id} className={`rounded-lg border ${open ? 'border-accent bg-panel-2/60' : 'border-line'}`}>
                <button type="button" aria-expanded={open} className="flex w-full items-center gap-2 px-2.5 py-1.5 text-left text-xs" onClick={() => selectAttractor(open ? null : a.id)}>
                  <span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: ATTRACTOR_COLORS[a.effect] }} />
                  <span className="font-medium">
                    {a.kind === 'point' ? 'Point' : 'Plane'} {i + 1}
                  </span>
                  <span className="text-muted">
                    {a.effect === 'grow' ? 'grow' : 'fade'} · {Math.round(a.reach)} mm{a.angle ? ` · ${Math.round(a.angle)}°` : ''}
                  </span>
                </button>
                {open && (
                  <div className="space-y-3 border-t border-line px-2.5 pb-2.5 pt-2">
                    <Row label="Effect" help="attractor.effect">
                      <Segmented<Attractor['effect']>
                        size="sm"
                        value={a.effect}
                        onChange={(effect) => set({ effect })}
                        options={[
                          { value: 'grow', label: 'Grow' },
                          { value: 'fade', label: 'Fade' },
                        ]}
                      />
                    </Row>
                    <NumberField label="Reach" help="attractor.reach" unit="mm" value={a.reach} min={2} max={400} onChange={(reach) => set({ reach })} />
                    <NumberField label="Strength" help="attractor.reach" unit="%" value={a.strength} min={0} max={100} onChange={(strength) => set({ strength })} />
                    <Adv inUse={a.angle !== 0}>
                      <NumberField label="Around the pot" help="attractor.position" unit="°" value={a.angle} min={-180} max={180} step={5} onChange={(angle) => set({ angle })} hint={`0° faces you in the Profile view.${SEAMS[sides] ?? ''}`} />
                    </Adv>
                    {a.kind === 'point' ? (
                      <Adv>
                        <NumberField label="Height" help="attractor.position" unit="mm" slider={false} value={round(a.height)} min={-50} max={350} onChange={(v) => set({ height: v })} />
                        <NumberField label="From the axis" help="attractor.position" unit="mm" slider={false} value={round(a.distanceFromAxis)} min={-250} max={250} onChange={(v) => set({ distanceFromAxis: v })} />
                      </Adv>
                    ) : (
                      <Note>Drag either end of the line in the Profile view to tilt it, or the middle to move it.</Note>
                    )}
                    <button type="button" className="flex items-center gap-1 text-[11px] text-muted hover:text-danger" onClick={() => removeAttractor(a.id)}>
                      <Trash2 size={12} /> Remove
                    </button>
                  </div>
                )}
              </div>
            )
          })}
        </div>
      )}
      {sides > 0 && t.attractors.some((a) => (a.kind === 'point' ? a.distanceFromAxis !== 0 : a.height !== a.secondHeight)) && (
        <Note>An attractor that isn’t the same all round makes the sides different, so each needs its own board. A level plane keeps them the same.</Note>
      )}
      {t.attractors.some((a) => a.effect === 'grow') && (
        <NumberField label="Away from grow attractors" help="attractor.outside" unit="%" value={t.attractorOutside} min={0} max={100} onChange={(v) => setTexture({ attractorOutside: v })} hint="Texture left far from every grow attractor. 0 shows it only near them." />
      )}
    </Section>
  )
}
