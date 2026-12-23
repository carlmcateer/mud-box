import { describe, expect, it } from 'vitest'
import { defaultProject } from '../core/defaults'
import { parseSession, safeName, serializeSession, sessionFileName } from './session'

describe('saved designs', () => {
  it('come back as they were saved', () => {
    const p = { ...defaultProject(), name: 'Tall mug', mouldType: 'one-piece' as const }
    p.mould.blockShape = 'octagon'
    expect(parseSession(serializeSession(p))).toEqual(p)
  })

  it('are clamped on the way in, and refused when they are something else', () => {
    const wild = JSON.stringify({ app: 'mud-box', project: { shape: { height: 1e9 }, mould: { boxSize: 'huge' }, name: 7 } })
    const p = parseSession(wild)
    expect(p.shape.height).toBe(300)
    expect(p.mould.boxSize).toBe('fit')
    expect(p.name).toBe(defaultProject().name)
    for (const bad of ['nonsense', '{}', 'null', '[]', '{"app":"mud-wire","project":{}}', '{"app":"mud-box"}']) expect(() => parseSession(bad)).toThrow(/Mud Box/)
  })

  it('get file names with no spaces or brackets', () => {
    expect(safeName('  My mug (v2) é ')).toBe('my-mug-v2-e')
    expect(safeName('***')).toBe('mould')
    expect(sessionFileName({ ...defaultProject(), name: 'Tall mug' }, new Date(2026, 11, 23, 9, 5, 7))).toBe('tall-mug_20261223_090507.mudbox')
  })
})
