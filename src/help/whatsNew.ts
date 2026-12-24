/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.4.1',
  bullets: [
    'Side boxes now seal on all four edges. Print the side boards and side walls again, together.',
    'Make a video of the whole job with your own mould, to download or share. It is in the Review tab.',
    'Your design’s name is on the box, above the plaster and water.',
    'Step by step shows the clip keys prying the seams open, and the boards flexing along their relief cuts.',
    'An inset foot now holds its board as firmly as the sides do. If you printed its board and walls before, print both again.',
    'The PDF guide recommends a rubber band size for your mould.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
