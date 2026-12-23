import { Loader2 } from 'lucide-react'
import { useStore } from '../state/store'
import { Warning, type MouldState } from './Sidebar'

/** The key numbers and any warnings, over the corner of the 3D view on wider screens. */
export function StatsPanel({ result, busy, error, warnings }: MouldState) {
  const project = useStore((s) => s.project)
  const cup = project.mouldType === 'one-piece' ? project.taperedCup : project.shape
  const widest = 'bellyDiameter' in cup ? Math.max(cup.bellyDiameter, cup.rimDiameter, cup.footDiameter) : cup.rimDiameter
  const rows: [string, string][] = [
    ['Cup', `${widest.toFixed(0)} × ${cup.height.toFixed(0)} mm`],
    ...(result
      ? ([
          ['Pieces to print', String(result.pieces.reduce((n, p) => n + p.count, 0))],
          ['Plaster', `${(result.parts.reduce((v, p) => v + p.pouredVolume, 0) / 1e6).toFixed(2)} L`],
        ] as [string, string][])
      : []),
  ]
  return (
    <div className="w-56 space-y-2">
      <dl className="relative grid grid-cols-[1fr_auto] gap-x-3 gap-y-1 rounded-xl border border-line bg-panel/90 p-3 text-[12px] shadow-sm backdrop-blur">
        {busy && <Loader2 size={12} className="absolute -left-5 top-3 animate-spin text-muted" aria-label="Updating" />}
        {rows.map(([k, v]) => (
          <div key={k} className="contents">
            <dt className="text-muted">{k}</dt>
            <dd className="text-right font-medium tabular-nums">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="pointer-events-auto space-y-2">
        {error && <Warning error text={`Couldn’t build the mould: ${error}`} />}
        {warnings.map((w) => (
          <Warning key={w} text={w} />
        ))}
      </div>
    </div>
  )
}
