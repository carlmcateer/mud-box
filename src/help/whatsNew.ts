/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.3.0',
  bullets: [
    'Draw your own pot with exact corners, curves, snapping and guides, or start from a preset.',
    'Add waves, flutes, facets, bubbles or a picture, with a check that the mould lets go.',
    'Four-part and five-part moulds, for bolder textures.',
    'Watch the mould come off the pot in the new Preview, and see what would catch.',
    'See how much plaster and water to mix, printed on the box and in a PDF guide to your own mould.',
    'Download every piece laid out on build plates for Bambu Studio.',
    'Type fired sizes. Mud Box makes the mould bigger for your clay’s shrinkage.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
