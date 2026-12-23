/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.2.0',
  bullets: [
    'Hover over any control to see what it does, or tap the ⓘ on a phone.',
    'Simple mode shows only what a first mould needs; Advanced has everything.',
    'Undo and redo, designs you can save and open, and one zip with every piece.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
