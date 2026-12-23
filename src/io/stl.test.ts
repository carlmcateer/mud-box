import { describe, expect, it } from 'vitest'
import { boxFileName, writeBinaryStl } from './stl'

describe('STL export', () => {
  it('writes one 50-byte record per triangle after the 84-byte header', () => {
    const bytes = writeBinaryStl([0, 0, 0, 1, 0, 0, 0, 1, 0], [0, 1, 2])
    expect(bytes.length).toBe(84 + 50)
    const dv = new DataView(bytes.buffer)
    expect(dv.getUint32(80, true)).toBe(1)
    expect(dv.getFloat32(84 + 8, true)).toBeCloseTo(1) // normal z
  })

  it('names files without spaces or brackets', () => {
    expect(boxFileName('side-a', new Date(2026, 11, 23, 9, 5, 7))).toBe('mudbox_side-a_20261223_090507.stl')
  })
})
