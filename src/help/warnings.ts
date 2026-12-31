/**
 * Where the docs explain each warning. `says` is a phrase from the warning itself: help.test.ts checks that the code
 * still says it and that the Troubleshooting page quotes it.
 */
export const WARNING_HELP: { says: string; anchor: string }[] = [
  { says: 'the side boards will need supports', anchor: 'supports' },
  { says: 'so its board will need supports', anchor: 'supports' },
  { says: 'overhangs by more than 45° as its', anchor: 'supports' },
  { says: 'This shape locks into the mould where it is shown in red', anchor: 'import-locks' },
  { says: 'comes too close to its edge for a round foot part', anchor: 'import-foot' },
  { says: 'too small for the air release', anchor: 'no-air-release' },
  { says: 'for an end plug at both ends', anchor: 'no-end-plug' },
  { says: 'too small to write the plaster amounts on', anchor: 'no-amounts' },
  { says: 'This design is too big for the', anchor: 'too-big-for-box' },
  { says: "won't lift out of a one-piece mould", anchor: 'wont-release' },
  { says: 'The texture locks into the mould near the seam', anchor: 'texture-locks' },
  { says: 'The texture stops this pot lifting out', anchor: 'texture-one-piece' },
  { says: 'so the bottom half holds on to it', anchor: 'seam-catches' },
  { says: 'so the top half holds on to it', anchor: 'seam-catches' },
  { says: 'so the base holds on to it', anchor: 'seam-catches' },
  { says: 'The texture holds on to the base below the seam', anchor: 'texture-base' },
  { says: 'to leave room for a base under it', anchor: 'no-room-for-base' },
  { says: 'The texture holds on to the mould above or below the seam', anchor: 'texture-two-part' },
  { says: 'so it may stick there', anchor: 'nearly-straight' },
  { says: 'may stick in a one-piece mould', anchor: 'little-taper' },
  { says: 'The foot ring is too big for this foot', anchor: 'foot-ring-cut' },
  { says: "The foot ring's curve widens on the way up", anchor: 'foot-ring-widens' },
  { says: 'A handle can only be cast in one with the cup', anchor: 'handle-left-out' },
  { says: 'so it will trap air as it fills', anchor: 'handle-traps-air' },
  { says: 'The handle runs into the pot', anchor: 'handle-room' },
  { says: 'which is tight for a finger', anchor: 'handle-room' },
  { says: 'so part of it has been cut off', anchor: 'handle-cut' },
  { says: 'The handle bends more tightly than it is thick', anchor: 'handle-crease' },
  { says: 'needs a box-shaped plaster block', anchor: 'handle-box' },
  { says: 'The outline folds back down on itself', anchor: 'folded' },
  { says: 'is not a valid solid', anchor: 'bad-solid' },
  { says: 'came out in more than one piece', anchor: 'loose-bits' },
  { says: 'too big for your printer', anchor: 'too-big-for-printer' },
]

/** The Troubleshooting page and heading for a warning. */
export function warningDocs(text: string): string {
  const w = WARNING_HELP.find((x) => text.includes(x.says))
  return `troubleshooting#${w?.anchor ?? 'warnings'}`
}
