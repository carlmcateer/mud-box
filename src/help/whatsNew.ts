/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.5.6',
  bullets: [
    'Boards fit closer in their walls, and you can set the gap: Board clearance, in the Parts tab.',
    'Brim ears hold tall, thin pieces to the bed better and take less room. Snip their small tabs after printing.',
    'Side boards are now hollow, with finger grips on the back. Squeeze them to free the plaster.',
    'One bead runs along the board and round the pot, to keep plaster out of the hollow.',
    'Bigger snaps hold the walls to the board, and teeth in the seam stop the walls sliding up or down.',
    'Print every board and wall again to get these. The clips haven’t changed.',
    'Make a video of the whole job with your own mould, to download or share. It is in the Review tab.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
