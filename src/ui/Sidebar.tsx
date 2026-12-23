import { Box, Cylinder, KeyRound, Paperclip, RotateCcw } from 'lucide-react'
import { maxEdgeChamfer } from '../core/defaults'
import type { MouldResult, MouldType, PartName } from '../core/types'
import { useStore } from '../state/store'
import { Button, NumberField, Section, Segmented } from './controls'

const fmt = (n: number) => n.toFixed(0)
const round = (n: number) => Math.round(n * 10) / 10
const PIECE_LABEL: Record<string, string> = {
  'board-side-a': 'Board, side A',
  'board-side-b': 'Board, side B',
  'wall-left': 'Wall, left',
  'wall-right': 'Wall, right',
  'clip-jaw': 'Clip jaw (upright)',
  'clip-handle': 'Clip handle (flat)',
  'one-piece-board': 'Board',
  'one-piece-wall': 'Wall',
  'one-piece-clip-jaw': 'Clip jaw (upright)',
  'one-piece-clip-handle': 'Clip handle (flat)',
}
const PART_LABEL: Record<PartName, string> = { 'side-a': 'side A ', 'side-b': 'side B ', 'one-piece': '' }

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
            { value: 'two-part', label: 'Two-part', title: 'Two sides split down the middle, with keys' },
          ]}
        />
      </div>
      <p className="mx-3 mb-3 rounded-lg border border-line bg-panel-2 p-2.5 text-[12px] leading-snug text-muted">
        <strong className="text-fg">{onePiece ? 'To cast it:' : 'Each side:'}</strong> push a handle down through each clip jaw until it snaps. Stand two walls on the board over its pegs and slide a clip down each
        rail. Pour to the top of the walls. Once set, pull the clips up by their handles, pull the walls off sideways (they
        hook over the chamfer, so they won't lift), then lift the plaster off the board. If it grips, flex the board along
        its relief cuts. Sand the raised top back to the chamfer.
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
      <Section title="Two-part cup" icon={<Cylinder size={15} />} note="A built-in plain cup for the first print and pour. Uploading your own shape comes next.">
        <NumberField label="Height" unit="mm" value={shape.height} min={20} max={300} onChange={(v) => setShape({ height: v })} />
        <NumberField label="Foot diameter" unit="mm" value={shape.footDiameter} min={10} max={250} onChange={(v) => setShape({ footDiameter: v })} />
        <NumberField label="Belly diameter" unit="mm" value={shape.bellyDiameter} min={10} max={250} onChange={(v) => setShape({ bellyDiameter: v })} />
        <NumberField label="Belly height" unit="mm" value={shape.bellyHeight} min={2} max={shape.height} onChange={(v) => setShape({ bellyHeight: v })} />
        <NumberField label="Rim diameter" unit="mm" value={shape.rimDiameter} min={10} max={250} onChange={(v) => setShape({ rimDiameter: v })} />
      </Section>
      )}

      <Section title="Plaster, board and walls" icon={<Box size={15} />}>
        <NumberField label="Plaster thickness" unit="mm" value={mould.plasterThickness} min={15} max={80} onChange={(v) => setMould({ plasterThickness: v })} hint="Beside the piece and under its foot. The top is flush with the rim, which is the pour opening for now." />
        <NumberField label="Edge chamfer" unit="mm" value={mould.edgeChamfer} min={0} max={Math.floor(maxEdgeChamfer(mould) * 2) / 2} step={0.5} onChange={(v) => setMould({ edgeChamfer: v })} hint={onePiece ? '45° bevel on every outside edge of the plaster.' : '45° bevel on every outside edge of the plaster, except across the rim end of the seam, where it would cut into the cup.'} />
        <NumberField label="Sanding allowance" unit="mm" value={mould.sandingAllowance} min={1} max={20} step={0.5} onChange={(v) => setMould({ sandingAllowance: v })} hint="Extra plaster above the chamfer. Sand it back until you reach the chamfer's edge." />
        <NumberField label="Box wall thickness" unit="mm" value={mould.boxWallThickness} min={0.8} max={5} step={0.1} onChange={(v) => setMould({ boxWallThickness: v })} />
        <NumberField label="Board thickness" unit="mm" value={mould.boxFloorThickness} min={1.5} max={10} step={0.1} onChange={(v) => setMould({ boxFloorThickness: v })} hint={onePiece ? undefined : "Side B's board grows if it needs to, so the key dips keep at least 1.2 mm under them."} />
      </Section>

      {!onePiece && (
      <Section title="Keys" icon={<KeyRound size={15} />}>
        <NumberField label="Key radius" unit="mm" value={mould.keyRadius} min={2} max={38} step={0.5} onChange={(v) => setMould({ keyRadius: v })} />
        <NumberField label="Key depth" unit="mm" value={mould.keyDepth} min={1} max={mould.keyRadius} step={0.5} onChange={(v) => setMould({ keyDepth: v })} />
        <NumberField label="Key clearance" unit="mm" value={mould.keyClearance} min={0} max={1.5} step={0.05} onChange={(v) => setMould({ keyClearance: v })} />
        <NumberField label="Key inset" unit="mm" value={mould.keyInset} min={4} max={mould.plasterThickness} step={0.5} onChange={(v) => setMould({ keyInset: v })} hint="From the outer edge of the plaster to each key centre." />
      </Section>
      )}

      <Section title="Clips and relief cuts" icon={<Paperclip size={15} />}>
        <NumberField label="Clip clearance" unit="mm" value={mould.clipClearance} min={0.05} max={0.5} step={0.05} onChange={(v) => setMould({ clipClearance: v })} hint="Gap between each clip and its rail, all round. Loosen it if the clips are hard to slide on." />
        <p className="text-[11px] leading-snug text-muted">Print the jaws standing up and the handles flat, as they come in the files: that keeps the layers along the load.</p>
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
              {onePiece ? ' Let it dry fully before casting.' : ' Each side takes one left wall, one right wall and two clips, and both sides can share them if you pour one at a time.'}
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
