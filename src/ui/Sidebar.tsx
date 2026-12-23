import { Box, Cylinder, KeyRound, RotateCcw } from 'lucide-react'
import type { MouldResult } from '../core/types'
import { useStore } from '../state/store'
import { Button, NumberField, Section } from './controls'

const fmt = (n: number) => n.toFixed(0)

export function Sidebar({ result, busy, error }: { result: MouldResult | null; busy: boolean; error: string | null }) {
  const shape = useStore((s) => s.project.shape)
  const mould = useStore((s) => s.project.mould)
  const { setShape, setMould, reset } = useStore.getState()
  return (
    <aside className="scroll-thin flex w-full shrink-0 flex-col overflow-y-auto border-line bg-panel md:w-[300px] md:border-r">
      <p className="m-3 rounded-lg border border-warn/40 bg-warn/10 p-2.5 text-[12px] leading-snug">
        <strong>Before pouring:</strong> coat every inside face of the PLA boxes with mould release, or the plaster will grip
        the plastic.
      </p>

      <Section title="Test cup" icon={<Cylinder size={15} />} note="A built-in plain cup for the first print and pour. Uploading your own shape comes next.">
        <NumberField label="Height" unit="mm" value={shape.height} min={20} max={300} onChange={(v) => setShape({ height: v })} />
        <NumberField label="Foot diameter" unit="mm" value={shape.footDiameter} min={10} max={250} onChange={(v) => setShape({ footDiameter: v })} />
        <NumberField label="Belly diameter" unit="mm" value={shape.bellyDiameter} min={10} max={250} onChange={(v) => setShape({ bellyDiameter: v })} />
        <NumberField label="Belly height" unit="mm" value={shape.bellyHeight} min={2} max={shape.height} onChange={(v) => setShape({ bellyHeight: v })} />
        <NumberField label="Rim diameter" unit="mm" value={shape.rimDiameter} min={10} max={250} onChange={(v) => setShape({ rimDiameter: v })} />
      </Section>

      <Section title="Plaster and box" icon={<Box size={15} />}>
        <NumberField label="Plaster thickness" unit="mm" value={mould.plasterThickness} min={15} max={80} onChange={(v) => setMould({ plasterThickness: v })} hint="Beside the piece and under its foot. The top is flush with the rim, which is the pour opening for now." />
        <NumberField label="Box wall thickness" unit="mm" value={mould.boxWallThickness} min={0.6} max={5} step={0.1} onChange={(v) => setMould({ boxWallThickness: v })} />
        <NumberField label="Box floor thickness" unit="mm" value={mould.boxFloorThickness} min={1} max={10} step={0.1} onChange={(v) => setMould({ boxFloorThickness: v })} hint="Side B's floor grows if it needs to, so the key dips keep at least 1.2 mm under them." />
      </Section>

      <Section title="Keys" icon={<KeyRound size={15} />}>
        <NumberField label="Key radius" unit="mm" value={mould.keyRadius} min={2} max={38} step={0.5} onChange={(v) => setMould({ keyRadius: v })} />
        <NumberField label="Key depth" unit="mm" value={mould.keyDepth} min={1} max={mould.keyRadius} step={0.5} onChange={(v) => setMould({ keyDepth: v })} />
        <NumberField label="Key clearance" unit="mm" value={mould.keyClearance} min={0} max={1.5} step={0.05} onChange={(v) => setMould({ keyClearance: v })} />
        <NumberField label="Key inset" unit="mm" value={mould.keyInset} min={4} max={mould.plasterThickness} step={0.5} onChange={(v) => setMould({ keyInset: v })} hint="From the outer edge of the plaster to each key centre." />
      </Section>

      <Section title="Result" icon={<Box size={15} />}>
        {error && <p className="text-xs text-danger">Couldn't build the mould: {error}</p>}
        {result?.warnings.map((w) => (
          <p key={w} className="text-xs text-warn">
            {w}
          </p>
        ))}
        {result ? (
          <table className={`w-full text-xs tabular-nums ${busy ? 'opacity-60' : ''}`}>
            <thead className="text-muted">
              <tr>
                <th className="text-left font-normal">Part</th>
                <th className="text-right font-normal">Box size (mm)</th>
                <th className="text-right font-normal">Plaster (cm³)</th>
              </tr>
            </thead>
            <tbody>
              {result.parts.map((p) => (
                <tr key={p.name}>
                  <td>{p.name === 'side-a' ? 'Side A' : 'Side B'}</td>
                  <td className="text-right">{p.boxSize.map(fmt).join(' × ')}</td>
                  <td className="text-right">{fmt(p.plasterVolume / 1000)}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
