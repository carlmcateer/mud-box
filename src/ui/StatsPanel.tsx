import { useMemo } from 'react'
import { Loader2 } from 'lucide-react'
import { capacityOf } from '../core/capacity'
import { ounces } from '../core/catalogue'
import { formatWeight, mixes } from '../core/plaster'
import { castScale, firedOutline } from '../core/pot'
import { useStore } from '../state/store'
import { Warning, type MouldState } from './Sidebar'

/** The key numbers and any warnings, over the corner of the 3D view on wider screens. */
export function StatsPanel({ result, busy, error, warnings }: MouldState) {
  const project = useStore((s) => s.project)
  const { mouldType, potSource, pot, imported, shape, taperedCup } = project
  const outline = useMemo(() => firedOutline({ mouldType, potSource, pot, imported, shape, taperedCup }), [mouldType, potSource, pot, imported, shape, taperedCup])
  const [widest, tall] = [2 * outline.maxRadius, outline.height]
  const total = useMemo(() => result && mixes(result.parts, project.plaster).total, [result, project.plaster])
  const weigh = (grams: number) => formatWeight(grams, project.plaster.units)
  const wall = useStore((s) => s.pieceWall)
  const holds = useMemo(() => (potSource === 'profile' ? capacityOf(pot, wall).usual : null), [potSource, pot, wall])
  const k = castScale(project.shrinkagePercent)
  // A shape from a file has a width and a depth, handle and all.
  const file = potSource === 'import' ? imported : null
  const across = (by: number) => (file ? `${((file.width * file.scalePercent * by) / 100).toFixed(0)} × ${((file.depth * file.scalePercent * by) / 100).toFixed(0)}` : (widest * by).toFixed(0))
  const rows: [string, string][] = [
    [k > 1 ? 'Fired size' : 'Size', `${across(1)} × ${tall.toFixed(0)} mm`],
    ...(k > 1 ? ([['In the mould', `${across(k)} × ${(tall * k).toFixed(0)} mm`]] as [string, string][]) : []),
    ...(holds ? ([['Holds', `${holds.toFixed(0)} ml · ${ounces(holds)}`]] as [string, string][]) : []),
    ...(result && total
      ? ([
          ['Pieces to print', String(result.pieces.reduce((n, p) => n + p.count, 0))],
          ['Plaster', weigh(total.plaster)],
          ['Water', weigh(total.water)],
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
