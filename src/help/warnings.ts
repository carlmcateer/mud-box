/**
 * Where the docs explain each warning. `says` is a phrase from the warning itself: help.test.ts checks that the code
 * still says it and that the Troubleshooting page quotes it.
 */
export const WARNING_HELP: { says: string; anchor: string }[] = [
  { says: 'the side boards will need supports', anchor: 'supports' },
  { says: 'too small for the air release', anchor: 'no-air-release' },
  { says: 'This design is too big for the', anchor: 'too-big-for-box' },
  { says: 'is not a valid solid', anchor: 'bad-solid' },
  { says: 'came out in more than one piece', anchor: 'loose-bits' },
  { says: 'too big for your printer', anchor: 'too-big-for-printer' },
]

/** The Troubleshooting page and heading for a warning. */
export function warningDocs(text: string): string {
  const w = WARNING_HELP.find((x) => text.includes(x.says))
  return `troubleshooting#${w?.anchor ?? 'warnings'}`
}
