/**
 * The highlights of the latest version, shown on the welcome screen. Keep `version` equal to APP_VERSION and the
 * bullets short; the full list is in docs/changelog.md (help.test.ts checks both).
 */
export const WHATS_NEW = {
  version: '0.16.0',
  bullets: [
    'The 3D views have a cube in the corner. Click a side for a flat view from the front, top or any side, or drag it to turn the model. The house beside it brings everything back into view.',
    'Pry bars to print, if you want them: long, rounded handles to flex the side boards and spread the walls. One pair fits every mould with slots. Tick the box in the Parts tab.',
    'In four- and five-part moulds, the clips lever the side boards off the plaster: push one into each slot in the back, and squeeze.',
    'Those moulds take less plastic too: the boards leave out what the plaster never touches. Saved designs stay as they are. See Trim the boards, in the Parts tab.',
    'Videos come in smaller sizes: one under 10 MB for email, and one under 5 MB. Choose the size in the Review tab, under Present.',
    'Import a pot from another program, as an STL or STEP file. It is in the Start tab, or drop the file onto the window.',
    'Mud Box suggests the simplest mould that lets your pot go, and says how every kind does. It is in the Start tab.',
    'A mould with sides can stand on a base, which takes the whole lower part of the pot. Drag its seam where you want it: Foot part, in the Mould tab.',
    'Two-part moulds: a top and a bottom, split across the pot. They suit round shapes, and need fewer pieces than a three-part mould.',
    'Drag the seam up or down in the Profile view, or let it follow the widest place.',
    'Start from what you are making: mugs, cups, bowls, plates, vases, moon jars and more, in their usual sizes. It is at the top of the Form tab.',
    'See what your pot holds in ml and oz, or type an amount and the shape scales to it.',
    'Cups can have handles, cast in one with the cup in a three-part mould. Turn one on at the bottom of the Form tab.',
    'Draw the handle’s centre line in the Profile view, then choose its section, size and flares.',
    'Every piece has its name in front of it in the Pieces view.',
    'End plugs are a new option in the Parts tab. They fill the ends of a hollow side board while you pour.',
    'Boards fit closer in their walls, and you can set the gap: Board clearance, in the Parts tab.',
    'Brim ears now hold the walls to the bed inside as well as outside, right up to the ends.',
    'Keys are longer, so they don’t snap off the plaster. Saved designs keep their round ones.',
    'Side boards are now hollow, with finger grips on the back. Squeeze them to free the plaster.',
    'Make a video of the whole job with your own mould, to download or share. It is in the Review tab.',
  ],
}

/** The changelog anchor for a version, e.g. 0.2.0 → v0-2-0. */
export const changelogAnchor = (v: string) => `v${v.replace(/\./g, '-')}`
