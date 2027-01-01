import { describe, expect, it } from 'vitest'
import { bitrateFor, inMegabytes, isVideoSize, VIDEO_SIZES } from './videoSizes'

describe('video sizes', () => {
  it('are all 9:16 with even sides, which H.264 needs', () => {
    for (const { width, height } of Object.values(VIDEO_SIZES)) {
      expect(width / height).toBe(9 / 16)
      expect([width % 2, height % 2]).toEqual([0, 0])
    }
  })

  it('stay under their limit however long the video is, and never go above their best quality', () => {
    for (const size of Object.values(VIDEO_SIZES))
      for (const seconds of [5, 47, 90, 300]) {
        const bitrate = bitrateFor(size, seconds)
        expect(bitrate).toBeLessThanOrEqual(size.bitrate)
        if (size.limit !== null) expect((bitrate * seconds) / 8e6).toBeLessThan(size.limit * 0.9)
      }
    expect(bitrateFor(VIDEO_SIZES.full, 300)).toBe(VIDEO_SIZES.full.bitrate)
  })

  it('knows its own names, and says a file size in words', () => {
    expect(['full', 'email', 'small'].every(isVideoSize)).toBe(true)
    expect(['toString', 'huge', null, 3].some(isVideoSize)).toBe(false)
    expect([8_440_000, 9_990_000, 24_400_000].map(inMegabytes)).toEqual(['8.4 MB', '10 MB', '24 MB'])
  })
})
