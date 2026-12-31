import { beforeAll, describe, expect, it } from 'vitest'
import { loadManifold, type ManifoldApi } from '../geom/manifold'
import { potOf, projectOf, type Shape } from '../import/fitChecks'
import { START_KINDS, startHandle, startPoints } from './catalogue'
import { defaultProject, normalizeProject } from './defaults'
import { buildMould } from './mould'
import { beforeOption, isOption, suggestMould, withOption } from './suggest'
import type { Project } from './types'

let api: ManifoldApi
beforeAll(async () => {
  api = await loadManifold()
})
const verdicts = (project: Project) => {
  const { options, best } = suggestMould(project)
  return { options, best: options[best], by: Object.fromEntries(options.map((o) => [`${o.mouldType}${o.base ? ' base' : ''}`, o.verdict])) }
}
const imported = (shape: Shape) => projectOf(potOf(api, shape), 'three-part')

describe('the simplest mould for an imported pot', () => {
  it.each([
    ['tapered', 'one-piece'],
    ['jar', 'two-part'],
    ['vase', 'three-part'],
    ['mug', 'three-part'],
    ['square', 'three-part'],
  ] as const)('%s: %s, and it really lets go', (shape, mouldType) => {
    const project = imported(shape)
    const { best, by } = verdicts(project)
    expect(best, JSON.stringify(by)).toMatchObject({ mouldType, base: false, verdict: 'works' })
    const made = withOption(project, best)
    expect(isOption(made, best)).toBe(true)
    const result = buildMould(api, normalizeProject(made))
    expect(result.locking).toBeNull()
    expect(result.warnings.filter((w) => !w.includes('will need supports'))).toEqual([])
  }, 60_000)

  it('puts the seam through a handle, with the handle on the right', () => {
    const { best } = verdicts(imported('mug'))
    // It was turned 33° in its file.
    expect(best.turnDegrees).toBeGreaterThan(326)
    expect(best.turnDegrees).toBeLessThan(328)
    expect(best.reason).toContain('handle')
  })

  it('says when the pot or its seam has been moved from there', () => {
    const { best } = verdicts(imported('mug'))
    const made = withOption(imported('mug'), best)
    expect(beforeOption(made, best)).toBeNull()
    // Half a turn puts the handle on the other end of the same seam.
    const turned = (by: number): Project => ({ ...made, imported: { ...made.imported!, turnDegrees: (best.turnDegrees + by) % 360 } })
    expect(beforeOption(turned(180), best)).toBeNull()
    expect(beforeOption(turned(30), best)).toBe('With the pot turned to 327°')
    const jar = verdicts(imported('jar')).best
    const moved = { ...withOption(imported('jar'), jar), seamHeight: 20 }
    expect(isOption(moved, jar)).toBe(false)
    expect(beforeOption(moved, jar)).toMatch(/^With the seam /)
  })

  it('splits a square pot at its corners', () => {
    const { best } = verdicts(imported('square'))
    expect(best.turnDegrees % 90).toBeCloseTo(45, 0)
  })

  it('says what is wrong with the others', () => {
    const jar = verdicts(imported('jar'))
    expect(jar.by['one-piece']).toBe('locks')
    expect(jar.options[0].reason).toMatch(/holds on to the pot from \d+ to \d+ mm up/)
    expect(verdicts(imported('square')).by['one-piece']).toBe('may-stick')
    expect(verdicts(imported('mug')).by['two-part']).toBe('locks')
  })
})

describe('the simplest mould for a drawn pot', () => {
  it('agrees with the warnings a mould of it gives', () => {
    for (const kind of START_KINDS) {
      const { sizes } = kind.variations[0]
      const size = sizes[0]
      const start = defaultProject()
      const points = startPoints(size, start.pot, 5)
      const design = normalizeProject({ ...start, pot: { ...start.pot, points, handle: startHandle(size, points[points.length - 1].height) } })
      const { options } = suggestMould(design)
      for (const option of options.slice(0, 3)) {
        if (option.verdict === 'no-handle') continue
        const { locking, warnings } = buildMould(api, normalizeProject(withOption(design, option)), 0.5)
        const said = `${kind.id} ${option.mouldType}: ${option.reason} / ${warnings.join(' ')}`
        expect(option.verdict === 'locks', said).toBe(locking !== null)
        expect(option.verdict === 'works', said).toBe(!warnings.some((w) => /stick|won't lift|holds on|locks/.test(w)))
      }
    }
  }, 60_000)

  it('keeps a drawn handle', () => {
    const start = defaultProject()
    const design = normalizeProject({ ...start, pot: { ...start.pot, handle: { ...start.pot.handle, enabled: true } } })
    const { best, by } = verdicts(design)
    expect(best.mouldType).toBe('three-part')
    expect(by['one-piece']).toBe('no-handle')
  })
})
