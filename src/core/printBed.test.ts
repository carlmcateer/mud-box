import { describe, expect, it } from 'vitest'
import { bedWarning, fitsBed } from './printBed'

describe('the printer size check', () => {
  it('counts every direction', () => {
    expect(fitsBed([180, 100, 90], 180)).toBe(true)
    expect(fitsBed([100, 181, 90], 180)).toBe(false)
    expect(fitsBed([10, 10, 200], 180)).toBe(false)
  })
  it('names the pieces that are too big', () => {
    const pieces = [{ name: 'a', size: [10, 10, 10] as [number, number, number] }, { name: 'b', size: [300, 10, 10] as [number, number, number] }]
    expect(bedWarning(pieces, 256, (n) => n.toUpperCase())).toBe('One piece is too big for your printer (256 mm): B.')
    expect(bedWarning(pieces, 350, (n) => n)).toBeNull()
  })
})
