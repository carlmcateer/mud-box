/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.5.0',
  bullets: [
    'Side boards are now hollow, with finger grips on the back. Squeeze them to free the plaster.',
    'A bead round the pot keeps plaster out of the hollow, and side boxes seal on all four edges.',
    'Print the side boards and side walls again, together, to get these.',
    'Make a video of the whole job with your own mould, to download or share. It is in the Review tab.',
    'Your design’s name is on the box, above the plaster and water.',
    'Step by step shows the clip keys prying the seams open, and the boards flexing along their relief cuts.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
