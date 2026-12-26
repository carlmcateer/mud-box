import { describe, expect, it } from 'vitest'
import { loadManifold } from '../geom/manifold'
import { defaultProject, normalizeProject } from '../core/defaults'
import { buildMould } from '../core/mould'
import { labelLines, pieceLabel } from './labels'
import { layoutView, NAME } from './layout'

describe('names in front of the pieces', () => {
  it('split where the longer line is shortest', () => {
    expect(labelLines('Board')).toEqual(['Board'])
    expect(labelLines('Side clip handle')).toEqual(['Side clip', 'handle'])
    expect(labelLines('End plug, foot end')).toEqual(['End plug,', 'foot end'])
  })

  it('are there for every piece, clear of the pieces and of each other', async () => {
    const api = await loadManifold()
    const d = defaultProject()
    for (const [mouldType, enabled, boxSize, footStyle] of [['one-piece', false, 'medium', 'inset'], ['three-part', false, 'medium', 'inset'], ['three-part', true, 'fit', 'inset'], ['five-part', false, 'medium', 'seam']] as const) {
      const result = buildMould(api, normalizeProject({ ...d, mouldType, pot: { ...d.pot, handle: { ...d.pot.handle, enabled } }, mould: { ...d.mould, endPlugs: true, airRelease: true, boxSize, footStyle } }))
      const { items, names } = layoutView(result, 'pieces')
      for (const { name } of result.pieces) expect(pieceLabel(name), name).not.toBe(name)
      expect(names!.map((n) => n.key).sort()).toEqual(result.pieces.map((p) => p.name).sort())
      /** Left, right, front, back. */
      const words = names!.map(({ lines, position: [x, y] }) => {
        const half = (Math.max(...lines.map((l) => l.length)) * NAME.letter) / 2
        return [x - half, x + half, y - lines.length * NAME.line, y]
      })
      const pieces = items.map(({ key, position: [x, y] }) => {
        const [w, d] = result.pieces.find((p) => p.name === key)!.size
        return [x - w / 2, x + w / 2, y - d / 2, y + d / 2]
      })
      const clash = (a: number[], b: number[]) => a[0] < b[1] && b[0] < a[1] && a[2] < b[3] && b[2] < a[3]
      words.forEach((w, i) => [...pieces, ...words.slice(i + 1)].forEach((other) => expect(clash(w, other), names![i].key).toBe(false)))
    }
  })
})
