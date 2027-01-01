/** The sizes a video can be made in. All are 9:16, and `width` is never more than FULL_WIDTH. */
export interface VideoSize {
  label: string
  width: number
  height: number
  /** The best quality it is ever given, bits per second. */
  bitrate: number
  /** The biggest the file may be, MB (a million bytes, as mail services count). Null for no limit. */
  limit: number | null
}

export const VIDEO_SIZES = {
  full: { label: 'Full', width: 1080, height: 1920, bitrate: 6_000_000, limit: null },
  email: { label: 'Email', width: 720, height: 1280, bitrate: 3_000_000, limit: 10 },
  small: { label: 'Small', width: 540, height: 960, bitrate: 1_500_000, limit: 5 },
} as const satisfies Record<string, VideoSize>

export type VideoSizeId = keyof typeof VIDEO_SIZES
export const isVideoSize = (v: unknown): v is VideoSizeId => typeof v === 'string' && Object.hasOwn(VIDEO_SIZES, v)

/** Encoders only come near the bitrate they are asked for, so aim this far below the limit. */
const AIM = 0.85

/** The bitrate that keeps a video this long inside its size's limit, bits per second. */
export function bitrateFor({ bitrate, limit }: VideoSize, seconds: number): number {
  return limit === null ? bitrate : Math.min(bitrate, Math.floor((limit * 8e6 * AIM) / seconds))
}

/** A file's size in words, e.g. "8.4 MB". */
export const inMegabytes = (bytes: number) => `${(bytes / 1e6).toFixed(bytes < 9.95e6 ? 1 : 0)} MB`
