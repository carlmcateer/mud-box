import { describe, expect, it } from 'vitest'
import { DAY_MS, resolveUiMode, sanitizeSnooze } from './store'

describe('Simple / Advanced on load', () => {
  it('new visitors start Simple, existing users keep Advanced, a saved choice is kept', () => {
    expect(resolveUiMode(undefined)).toBe('simple')
    expect(resolveUiMode({ project: {}, theme: 'dark' })).toBe('advanced')
    expect(resolveUiMode({ uiMode: 'simple' })).toBe('simple')
    expect(resolveUiMode({ uiMode: 'weird' })).toBe('advanced')
  })
})

describe('the welcome snooze', () => {
  it('lasts a day at most, and bad values show the screen', () => {
    expect(sanitizeSnooze(500, 1000)).toBe(0)
    expect(sanitizeSnooze(1000 + 99 * DAY_MS, 1000)).toBe(1000 + DAY_MS)
    expect(sanitizeSnooze('soon', 1000)).toBe(0)
  })
})
