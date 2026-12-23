import { Box, Cylinder, Droplets, KeyRound, Paperclip, RotateCcw, Wind } from 'lucide-react'
import { BOX_SIZES, MAX_KEY_SLOPE, maxEdgeChamfer } from '../core/defaults'
import type { BlockShape, BoxSize, FootStyle, MouldResult, MouldType, PartName } from '../core/types'
import { useStore } from '../state/store'
import { Button, NumberField, Section, Segmented } from './controls'

const fmt = (n: number) => n.toFixed(0)
const round = (n: number) => Math.round(n * 10) / 10
const PIECE_LABEL: Record<string, string> = {
  'side-a-board': 'Side A board (upright)',
  'side-b-board': 'Side B board (upright)',
  'side-wall': 'Side wall',
  'side-clip-jaw': 'Side clip jaw (upright)',
  'side-clip-handle': 'Side clip handle (flat)',
  'foot-board': 'Foot board',
  'foot-air-plug': 'Foot air plug',
  'foot-wall': 'Foot wall',
  'foot-clip-jaw': 'Foot clip jaw (upright)',
  'foot-clip-handle': 'Foot clip handle (flat)',
  'one-piece-board': 'Board',
  'one-piece-air-plug': 'Air plug',
  'one-piece-wall': 'Wall',
  'one-piece-clip-jaw': 'Clip jaw (upright)',
  'one-piece-clip-handle': 'Clip handle (flat)',
}
/** What the chosen box means for this kind of mould. */
function boxHint(size: BoxSize, onePiece: boolean): string {
  const box = BOX_SIZES.find((b) => b.name === size)
  if (!box) return 'Sized to fit this design, so its walls and clips may not fit another.'
  const spare = onePiece ? 'Spare depth goes into the plaster under the foot' : 'Spare height makes the slip well taller, but you only need to fill it as far as usual'
  return `Plaster ${box.width} mm across and ${onePiece ? `${box.depth} mm deep` : `${box.height} mm tall`}. Walls and clips fit any design in this size, if the shape and the settings below stay the same. ${spare}. The plaster can be up to a third thinner than set beside the cup.`
}
const PART_LABEL: Record<PartName, string> = { 'side-a': 'side A ', 'side-b': 'side B ', foot: 'foot ', 'one-piece': '' }

export function Sidebar({ result, busy, error }: { result: MouldResult | null; busy: boolean; error: string | null }) {
  const shape = useStore((s) => s.project.shape)
  const mould = useStore((s) => s.project.mould)
  const mouldType = useStore((s) => s.project.mouldType)
  const cup = useStore((s) => s.project.taperedCup)
  const onePiece = mouldType === 'one-piece'
  const { setShape, setTaperedCup, setMould, setMouldType, reset } = useStore.getState()
  return (
    <aside className="scroll-thin flex w-full shrink-0 flex-col overflow-y-auto border-line bg-panel md:w-[300px] md:border-r">
      <p className="m-3 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[12px] leading-snug">
        <strong>Before pouring:</strong> coat every face the plaster touches (board, half-cup and walls) with mould release,
        or the plaster will grip the plastic.
      </p>
      <div className="mx-3 mb-3">
        <Segmented<MouldType>
          value={mouldType}
          onChange={setMouldType}
          options={[
            { value: 'one-piece', label: 'One-piece', title: 'One block of plaster, for a tapered cup that pulls straight out' },
            { value: 'three-part', label: 'Three-part', title: 'Two sides split down the middle, and a foot that forms the foot ring' },
          ]}
        />
      </div>
      <p className="mx-3 mb-3 rounded-lg border border-line bg-panel-2 p-2.5 text-[12px] leading-snug text-muted">
        <strong className="text-fg">{onePiece ? 'To cast it:' : 'Each part:'}</strong> push a handle down through each clip jaw until it snaps. Close two walls round the board, so the bead on its edge sits in their groove, and slide a clip down each
        rail. Pour to the top of the walls. Once set, pull the clips up by their handles. Push the key on the end of a handle into the slots in the seams and
        turn it gently, using the clip as a lever, to spread the walls. Pull them off sideways (they hook over the chamfer, so they won't lift), then lift the plaster off the board. If it grips, flex the board along
        its relief cuts. Sand the raised top back to the chamfer.
        {!onePiece && (mould.footStyle === 'inset'
          ? ' To cast a cup, close the sides round the foot part, so their ridge sits in its groove, and strap them. To open the mould, pull the sides apart, then take the foot off the cup.'
          : ' To cast a cup, stand the sides on the foot part and strap them. To open the mould, take the foot off first, then pull the sides apart.')}
      </p>

      {onePiece ? (
        <Section title="Tapered cup" icon={<Cylinder size={15} />} note="Straight sides, widest at the rim, so the finished cup pulls straight out of one block of plaster. The foot is kept narrow enough to hold at least 3° of draft.">
          <NumberField label="Height" unit="mm" value={cup.height} min={20} max={200} onChange={(v) => setTaperedCup({ height: v })} />
          <NumberField label="Rim diameter" unit="mm" value={round(cup.rimDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ rimDiameter: v })} />
          <NumberField label="Foot diameter" unit="mm" value={round(cup.footDiameter)} min={15} max={250} onChange={(v) => setTaperedCup({ footDiameter: v })} />
          <NumberField label="Foot edge radius" unit="mm" value={round(cup.footRadius)} min={1} max={15} step={0.5} onChange={(v) => setTaperedCup({ footRadius: v })} />
          {result?.draftAngle != null && <p className="text-xs text-muted">Draft: {result.draftAngle.toFixed(1)}° all round.</p>}
        </Section>
      ) : (
      <Section title="Three-part cup" icon={<Cylinder size={15} />} note="A built-in plain cup for the first print and pour. Uploading your own shape comes next.">
        <NumberField label="Height" unit="mm" value={shape.height} min={20} max={300} onChange={(v) => setShape({ height: v })} />
        <NumberField label="Foot diameter" unit="mm" value={shape.footDiameter} min={10} max={250} onChange={(v) => setShape({ footDiameter: v })} />
        <NumberField label="Belly diameter" unit="mm" value={shape.bellyDiameter} min={10} max={250} onChange={(v) => setShape({ bellyDiameter: v })} />
        <NumberField label="Belly height" unit="mm" value={shape.bellyHeight} min={2} max={shape.height} onChange={(v) => setShape({ bellyHeight: v })} />
        <NumberField label="Rim diameter" unit="mm" value={shape.rimDiameter} min={10} max={250} onChange={(v) => setShape({ rimDiameter: v })} />
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">Foot part</span>
            <Segmented<FootStyle>
              value={mould.footStyle}
              onChange={(v) => setMould({ footStyle: v })}
              options={[
                { value: 'outside', label: 'Outside', title: 'A slab under the two sides, the same size as them' },
                { value: 'inset', label: 'Inset', title: 'A round plug inside the two sides, which lock round it' },
              ]}
            />
          </div>
          <p className="text-[11px] leading-snug text-muted">
            {mould.footStyle === 'inset' ? 'A round plug inside the sides. They lock round it, so it cannot drop out. Less plaster in the foot, more in the sides.' : 'A slab under the sides, the same size as them.'}
          </p>
        </div>
        <NumberField label="Foot ring depth" unit="mm" value={round(shape.footRingDepth)} min={0} max={15} step={0.5} onChange={(v) => setShape({ footRingDepth: v })} hint="How far the underside is hollowed out inside the ring. 0 leaves it flat." />
        <NumberField label="Foot ring width" unit="mm" value={round(shape.footRingWidth)} min={2} max={shape.footDiameter / 2 - 3} step={0.5} onChange={(v) => setShape({ footRingWidth: v })} />
      </Section>
      )}

      <Section title="Plaster, board and walls" icon={<Box size={15} />}>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">Shape</span>
            <Segmented<BlockShape>
              value={mould.blockShape}
              onChange={(v) => setMould({ blockShape: v })}
              options={[
                { value: 'box', label: 'Box', title: 'Square corners: the simplest walls, and the most plaster' },
                { value: 'octagon', label: 'Octagon', title: 'Eight sides: less plaster, more even in thickness' },
                { value: 'round', label: 'Round', title: 'Round: the least plaster' },
              ]}
            />
          </div>
          <p className="text-[11px] leading-snug text-muted">
            {mould.blockShape === 'box'
              ? 'Uses the most plaster, but strapping and stacking are easy.'
              : mould.blockShape === 'octagon'
                ? 'Less plaster, and a more even thickness round the cup, so it dries more evenly.'
                : onePiece
                  ? 'The least plaster, and an even thickness all round the cup.'
                  : 'The least plaster. The sides have a flat back, because that is where they are poured.'}
          </p>
        </div>
        <div className="space-y-1.5">
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs text-muted">Box size</span>
            <Segmented<BoxSize>
              value={mould.boxSize}
              onChange={(v) => setMould({ boxSize: v })}
              options={[
                { value: 'fit', label: 'Fit', title: 'Sized to fit this design' },
                { value: 'small', label: 'S', title: 'Small fixed box' },
                { value: 'medium', label: 'M', title: 'Medium fixed box' },
                { value: 'large', label: 'L', title: 'Large fixed box' },
              ]}
            />
          </div>
          <p className="text-[11px] leading-snug text-muted">
            {boxHint(mould.boxSize, onePiece)}
            {!onePiece && mould.boxSize !== 'fit' && mould.footStyle === 'inset' && ' An inset foot has its own walls, which follow the foot diameter.'}
          </p>
        </div>
        <NumberField label="Plaster thickness" unit="mm" value={mould.plasterThickness} min={15} max={80} onChange={(v) => setMould({ plasterThickness: v })} hint="Beside the piece and under its foot." />
        <NumberField label="Edge chamfer" unit="mm" value={mould.edgeChamfer} min={0} max={Math.floor(maxEdgeChamfer(mould) * 2) / 2} step={0.5} onChange={(v) => setMould({ edgeChamfer: v })} hint={onePiece ? '45° bevel on every outside edge of the plaster.' : '45° bevel on every outside edge of the plaster, except across the ends of the seam, where it would cut into the slip well and the foot.'} />
        <NumberField label="Sanding allowance" unit="mm" value={mould.sandingAllowance} min={1} max={20} step={0.5} onChange={(v) => setMould({ sandingAllowance: v })} hint="Extra plaster above the chamfer. Sand it back until you reach the chamfer's edge." />
        <NumberField label="Box wall thickness" unit="mm" value={mould.boxWallThickness} min={0.8} max={5} step={0.1} onChange={(v) => setMould({ boxWallThickness: v })} />
        <NumberField label="Board thickness" unit="mm" value={mould.boxFloorThickness} min={2.5} max={10} step={0.1} onChange={(v) => setMould({ boxFloorThickness: v })} hint={onePiece ? undefined : 'The foot board is thicker, to hold the foot shape.'} />
      </Section>

      <Section title="Slip well" icon={<Droplets size={15} />} note="A gallery above the rim that holds spare slip while the cast thickens. Trim the clay in it off against the ledge.">
        <NumberField label="Well height" unit="mm" value={mould.galleryHeight} min={5} max={60} onChange={(v) => setMould({ galleryHeight: v })} />
        <NumberField label="Trimming ledge" unit="mm" value={mould.galleryLedge} min={0} max={15} step={0.5} onChange={(v) => setMould({ galleryLedge: v })} hint="Flat step out from the rim, to run a knife along." />
      </Section>

      {!onePiece && (
      <Section title="Keys" icon={<KeyRound size={15} />}>
        <NumberField label="Key radius" unit="mm" value={mould.keyRadius} min={2} max={38} step={0.5} onChange={(v) => setMould({ keyRadius: v })} />
        <NumberField label="Key depth" unit="mm" value={mould.keyDepth} min={0.5} max={Math.floor(mould.keyRadius * MAX_KEY_SLOPE * 10) / 10} step={0.1} onChange={(v) => setMould({ keyDepth: v })} />
        <NumberField label="Key clearance" unit="mm" value={mould.keyClearance} min={0} max={1.5} step={0.05} onChange={(v) => setMould({ keyClearance: v })} />
        <NumberField label="Key inset" unit="mm" value={mould.keyInset} min={4} max={mould.plasterThickness} step={0.5} onChange={(v) => setMould({ keyInset: v })} hint="From the outer edge of the plaster to each key centre." />
      </Section>
      )}

      <Section title="Air release" icon={<Wind size={15} />} note={`Blows the set plaster off ${onePiece ? 'the cup' : "the foot board (the side boards don't have it)"} with a blow gun. A loose plug in the cup's foot keeps plaster out while you pour, and lifts when air comes up from under the board.`}>
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">Air valve</span>
          <Segmented<'on' | 'off'>
            value={mould.airRelease ? 'on' : 'off'}
            onChange={(v) => setMould({ airRelease: v === 'on' })}
            options={[
              { value: 'off', label: 'Off', title: 'Leave the air valve out' },
              { value: 'on', label: 'On', title: 'Add the air valve, its plug and the blow gun socket' },
            ]}
          />
        </div>
        {mould.airRelease && (
          <>
            <NumberField label="Socket width" unit="mm" value={mould.airSocketDiameter} min={10} max={30} step={0.5} onChange={(v) => setMould({ airSocketDiameter: v })} hint="Where it opens under the board. Make it a little wider than your blow gun's rubber tip at its middle." />
            <p className="text-[11px] leading-snug text-muted">
              <strong className="text-fg">Before pouring:</strong> smear the plug and its seat with petroleum jelly and press it in flush.
              <br />
              <strong className="text-fg">To release:</strong> take the walls off first. Lay the block on its side on something soft, facing away from you, and wear eye protection. Use a regulator: start at 5 psi with short bursts and go up slowly, to 15 psi at most.
              <br />
              Print the board with at least 4 perimeters so the channel doesn't leak.
            </p>
          </>
        )}
      </Section>

      <Section title="Clips and relief cuts" icon={<Paperclip size={15} />}>
        <NumberField label="Clip clearance" unit="mm" value={mould.clipClearance} min={0.05} max={0.5} step={0.05} onChange={(v) => setMould({ clipClearance: v })} hint="Gap between each clip and its rail, all round. Loosen it if the clips are hard to slide on." />
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs text-muted">Brim ears</span>
          <Segmented<'on' | 'off'>
            value={mould.clipBrimEars ? 'on' : 'off'}
            onChange={(v) => setMould({ clipBrimEars: v === 'on' })}
            options={[
              { value: 'off', label: 'Off', title: 'Leave the ears off the clip jaws' },
              { value: 'on', label: 'On', title: 'Add an ear at each corner of the clip jaws' },
            ]}
          />
        </div>
        <p className="text-[11px] leading-snug text-muted">Thin discs that hold the tall clip jaws to the bed, so they need no brim in your slicer. Cut them off flush after printing.</p>
        <p className="text-[11px] leading-snug text-muted">Print every piece the way up it comes in its file. Jaws stand up and handles lie flat so their layers run along the load. The cup always stands up, so its layers ring the pot and leave no steps in the plaster.</p>
        <NumberField label="Relief cut width" unit="mm" value={mould.reliefCutWidth} min={0.4} max={3} step={0.1} onChange={(v) => setMould({ reliefCutWidth: v })} />
        <NumberField label="Relief cut skin" unit="mm" value={mould.reliefSkin} min={0.4} max={mould.boxFloorThickness - 0.5} step={0.1} onChange={(v) => setMould({ reliefSkin: v })} hint="PLA left over each cut, under the plaster: the hinge the board flexes on. Thinner bends more easily but may leak." />
      </Section>

      <Section title="Result" icon={<Box size={15} />}>
        {error && <p className="text-xs text-danger">Couldn't build the mould: {error}</p>}
        {result?.warnings.map((w) => (
          <p key={w} className="text-xs text-warn">
            {w}
          </p>
        ))}
        {result ? (
          <div className={`space-y-3 ${busy ? 'opacity-60' : ''}`}>
            <table className="w-full text-xs tabular-nums">
              <thead className="text-muted">
                <tr>
                  <th className="text-left font-normal">Print</th>
                  <th className="text-right font-normal">×</th>
                  <th className="text-right font-normal">Size (mm)</th>
                </tr>
              </thead>
              <tbody>
                {result.pieces.map((p) => (
                  <tr key={p.name}>
                    <td>{PIECE_LABEL[p.name] ?? p.name}</td>
                    <td className="text-right">{p.count}</td>
                    <td className="text-right">{p.size.map(fmt).join(' × ')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="text-xs text-muted">
              Plaster to pour: {result.parts.map((p) => `${PART_LABEL[p.name]}${fmt(p.pouredVolume / 1000)} cm³`).join(', ')}.
              {onePiece ? ' Let it dry fully before casting.' : ' The two sides can share walls and clips if you pour one at a time (print half as many). The foot has its own.'}
            </p>
          </div>
        ) : (
          <p className="text-xs text-muted">Building…</p>
        )}
        <Button onClick={reset} className="w-full">
          <RotateCcw size={14} /> Reset to defaults
        </Button>
      </Section>
    </aside>
  )
}
