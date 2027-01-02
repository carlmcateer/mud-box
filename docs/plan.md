# Mud Box: plan

Draft 1, 23 December 2026

Mud Box turns a pottery shape into a set of 3D-printable PLA mould boxes. You print the boxes, pour plaster into them, and the plaster parts assemble into a multi-part mould for slip casting.

**Shape → PLA mould boxes → plaster mould parts → slip-cast piece**

Items marked **[proposed]** are suggestions still to be agreed. Items marked **[test]** are starting values that need a real print or pour to confirm.

## 1. Scope

### Version 1

- Load a shape from STL, STEP or a Mud Wire session file (`.mudwire`).
- Scale it up for clay shrinkage, so the fired piece comes out at the size you asked for.
- Split it into a 2-part mould (two sides) or a 3-part mould (two sides and a base).
- Check whether each plaster part can pull away cleanly, and highlight where it can't.
- Generate one PLA box per plaster part, with:
  - thin walls that flex, plus relief slits to help release
  - registration keys, so the plaster parts line up
  - a pour opening with a reservoir for slip
  - a fill line at the top of each box
  - chamfers on the box edges, to cut cleanup
  - embossed text on the outside: part name, plaster weight and water weight
  - the part name on the plaster itself
- Export STL and 3MF for a normal slicer.
- Show a clear notice that mould release must be applied to the PLA before pouring.

### Not in version 1

- Handles, spouts and other shapes that need four or more parts
- Curved or stepped parting surfaces
- Several pieces in one mould
- Slicing or G-code: the slicer handles that

## 2. How the boxes work

**Side parts.** The floor of the box is the parting plane. Half of the shape rises from it as a solid, with four walls around it and an open top. Plaster is poured in up to the fill line.

**Base part (3-part moulds).** The floor is the horizontal plane at the foot of the piece. A recessed foot becomes a dip in the floor, so the plaster base rises to fill it.

**Keys.** A bump in one box makes a hollow in its plaster part. A matching dip in the other box makes the bump that fits it, slightly smaller for clearance.

**One check covers two problems.** If a side part has no undercuts in its pull direction, its half-shape also has no overhangs when printed on the box floor. So a box that releases should also print without supports. The keys, slits and text need their own overhang check.

**Round shapes are the easy case.** Any plain revolved form splits down the middle without undercuts, however curvy its profile. Textures, twists and imported shapes are where undercuts appear.

**Lettering.** Text on the outside of the box reads normally. Text that marks the plaster has to be mirrored in the box so it reads correctly on the plaster.

## 3. Starting values

| Setting | Start at | Note |
|---|---|---|
| Clay shrinkage | 12% | [test] Depends on the slip body and firing. Now the default for new designs |
| Plaster thickness around the piece | 30 mm | [test] |
| Box wall thickness | 1.2 mm | [test] Must flex without leaking or bulging |
| Box floor thickness | 3 mm | [test] Thicker where a foot recess dips into it |
| Edge chamfer | 1 mm | [test] |
| Key clearance | 0.3 mm | [test] |
| Water to plaster, by weight | 70 : 100 | Common for pottery plaster. Check the bag |

**Plaster calculation.** Plaster volume = space inside the box up to the fill line, minus the half-shape and keys. At 70 : 100, one litre of mixed plaster needs about 0.93 kg of plaster and 0.65 kg of water. The app adds an adjustable waste allowance, and the ratio is editable per plaster.

## 4. Technical approach

Use the same stack as Mud Wire: Vite, React, TypeScript, three.js, zustand and Tailwind, with VitePress docs and GitHub Pages hosting. Everything runs in the browser and nothing is uploaded to a server.

**Main addition: a solid-geometry library.** Mud Wire describes a vase as a radius at each angle and height. Mould boxes need solid shapes cut from and joined to each other. **[proposed]** Use `manifold-3d`, which does this in the browser and keeps meshes watertight.

**Data flow, one direction as in Mud Wire:**

`Project → Shape → Mould parts → Boxes → views, checks and exports`

| Reuse from Mud Wire | New for Mud Box |
|---|---|
| App shell, top bar, sidebar controls, theme | Watertight check and repair messages |
| STEP and STL file reading | Parting plane and part splitting |
| Reading `.mudwire` files, and the surface code that builds the shape | Undercut check |
| Save, autosave and undo | Box, key, slit, fill line and text generation |
| Help cards, docs setup and deploy workflow | Plaster calculation and 3MF export |

A `.mudwire` file already carries its own shrinkage setting. Mud Box must read the fired size and apply shrinkage once, using the value for the casting slip rather than the printing clay.

Mud Wire's mesh import reduces a model to a single outer wall. Mud Box needs the full solid, so it can reuse the file reading but not that later step.

**[proposed]** Copy the shared code across at first. Only split it into a shared package if keeping two copies becomes a nuisance.

## 5. Build order

Each stage ends with something to check. Stages 1 and 4 need a real print and pour before moving on.

1. **One plain box.** A built-in round test shape, split in two, with plain walls and keys. Export STL.
   *Check:* print both boxes, pour plaster, and confirm that the parts release and fit together.
2. **Real shapes.** Load STL, STEP and `.mudwire`. Add shrinkage, the watertight check and the undercut display.
   *Check:* a known-good shape passes and a deliberately undercut one is flagged.
3. **Complete mould.** Add the base part, foot recess, pour opening and reservoir.
   *Check:* automated tests confirm that the plaster parts don't overlap and that the cavity matches the shape.
4. **Workshop features.** Add flexing walls, relief slits, fill line, chamfers, embossed text and the plaster calculation.
   *Check:* pour a full set, compare the plaster used with the embossed figure, then slip cast a piece.
5. **Release.** Add 3MF export, saved projects, help cards, docs and the GitHub Pages site.
   *Check:* someone else makes a mould using only the docs.

## 6. Risks

| Risk | Plan |
|---|---|
| Plaster grips the PLA | Mould release notice, flexing walls, relief slits, and the early test in stage 1 |
| Setting plaster gets warm enough to soften PLA, especially in thick parts | Measure it in stage 1. Warn about thick sections if needed |
| Relief slits leak | Test slit designs separately, such as thin score lines or taped slits |
| Thin walls bulge under wet plaster | Add outside ribs, or limit wall height by thickness |
| Print layer lines show on the cast piece | Docs advice on layer height and sanding |
| Uploaded meshes have holes | Explain the problem clearly and refuse to build a bad box |
| Box is larger than the printer | Printer size setting with a warning. Splitting boxes can come later |

## 7. Decisions needed

1. **Upload only, or design in the app?** **[proposed]** Upload only for version 1, plus `.mudwire` files. Mud Wire is then the design tool, and there is no second editor to build.
2. **Which mould comes first?** **[proposed]** 2-part for the first test, then 3-part in stage 3.
3. **What is the first real test piece?** **[proposed]** A small, plain, round cup or bottle about 80 mm tall, to keep each test quick and cheap.

### Decided (23 December 2026)

All three proposals above were accepted: upload only plus `.mudwire`, 2-part first, and an 80 mm plain round cup as the first test piece. Exports are one STL per box, with a combined 3MF added in stage 5. Shared code is copied from Mud Wire for now.

### Changed since

- **Design in the app.** Decision 1 is reversed: pots are designed in Mud Box, with a Form tab, a Texture tab and a Profile view adapted from Mud Wire. STL and STEP files came in 0.11.0; `.mudwire` files are still to come.
- **Shrinkage** was planned for stage 2, after the first pour. It is in now, at 12% for new designs, and still to be tested.
- **Four- and five-part moulds** have three or four matching sides and a foot. Each side is cast in a V-shaped board, with the walls and clips a three-part mould uses. Still to be tested with a real pour.
- **3MF export** (from stage 5) is in, as a Bambu Studio project with the pieces laid out on plates.
- **The drawn line** goes through its points (24 December 2026). It was a curve that its points only pulled on, up to 5.6 mm away from them, so sizes couldn't be exact and there were no corners.
- **Foot ring**: its own curve, on by default (6 mm wide, 3 mm deep), in every kind of mould.
- **Textures** must release, and are checked against the pull. In a three-part mould they fade out at the seams (45°). They fade at a round foot part (4 mm) but run right to the rim. The starting sizes (1 mm, 12 round, 10 mm bubbles) are guesses, still to be tested with a real cast.
- **First real print (24 December 2026):** the box was loose. Clip clearance went from 0.15 to 0.05 mm, the board from 4 to 6 mm with a 2.5 mm bead (was 1 mm), and the walls gained snap ribs and a tongue and groove at the seam. The air plug got closer gaps and grip pips. One-piece boards lost their relief cuts. The bead is the same on every board: an inset foot's walls had room for only 0.8 mm, so they are thicker round the board. The two square ends of a side board had no V at all until 0.4.1; they now have a 2.2 mm groove with a ridge on the walls. Since 0.5.0 the side boards are hollow: past moulds leaked into their relief cuts, which then couldn't close. The bead round the pot and the size of the grips are first guesses. **Second print, an inset foot:** good, but the board still moved in its walls at 0.2 mm, so the gap is now 0.1 mm and a setting (`boardClearance`). The side boards are still to be printed at that. The inset foot's wall came off the bed, so every tall, thin piece now has brim ears. In 0.5.5 each ear was a disc on a 2 mm neck. **Third print, the default cup with an inset foot (25 December 2026):** the fit was really good, so nothing about it has changed, but the foot wall came right off the bed with those ears. Since 0.5.6 an ear is a strip along the edge on a row of small tabs: 21 mm of join on the foot wall instead of 8, thicker, and reaching out 6.5 mm instead of 15.5. **Fourth print (0.5.6):** a side wall still lifted at its ends and came right off. Its strip stopped short of the seam, and its tabs were 20 mm apart. Since 0.5.7 walls have a strip inside as well, out to the seam, with tabs 8 mm apart near the ends: 91 mm of join on that wall instead of 30. Still to be printed. The default mug takes 5 beds of 180 mm again (4 in 0.5.6), and still 2 of 256 mm.
- **Plaster** has been cast (reported 25 December 2026). **Some raised plaster keys snapped off at their base**: they were round, 12 mm across and 2.4 mm deep. Since 0.5.7 they are 15 × 28 mm and 3.1 mm deep, with 3.5 times the base and the same rounded section. Still to be cast.
- **Trimmed boards** (0.13.0, 1 January 2027, the user's idea): with three or four sides, the side boards, walls and clips leave out what is under the plaster's lowest edge. On the starting cup that is 15.5 mm in a five-part mould and 12.5 mm in a four-part one. The user wants the finger grips kept, so the plate goes up only as far as their holes still have room for three fingers (60 mm). Sliced at 15% infill, a five-part mould takes 11 to 20% less PLA. Hollowing the wedges from behind saved little or nothing, because it adds as many outlines as it takes infill away. Still to be printed and poured: whether the grips, now closer to the top of the shell, still bend it far enough, and whether a fingertip fits.
- **View cube and home button** (0.16.0, 2 January 2027, asked for by the user): sides of the cube give flat views with no perspective, which comes back when the view is turned (the user's choice). It is in the top right corner, beside the numbers.
- **Pry bars** (0.15.0, 1 January 2027, the user's idea): an optional pair, one for each hand, made from constants alone so that one pair does for every mould. The blade is a clip's grip and the key is a clip's key, with about twice the lever. Still to be printed: whether they are comfortable, and whether the longer handle makes it too easy to push past the board's stop.
- **Hollow wedges, tried and left out** (1 January 2027): the wedges beside the shell look like solid plastic, but they print at 15% infill, and every new wall costs nearly as much as the infill it replaces. Closed pockets saved 2 to 3 g of a 114 g board and took longer to print. Opening the wedges right up, to a 3 mm sheet on a frame, saved 11 to 20% of a side board (5 to 10% of a mould) and took 5 to 9% longer, but the user found it too extreme. The boards stay as they were in 0.14.
- **Slots for the clips** (0.14.0, 1 January 2027, the user's idea): the clips lever a trimmed board, in place of finger grips. The plain end of a clip's grip (24 × 8 mm, as strong as anything in the kit) goes 18 mm into a slot in each wedge, jaw and all. Pushed together, the clips fold the board about the top of its shell, like squeezing the bars but with about two and a half times the lever. That frees the board from the finger holes' limits: the plate goes all the way up, and the back is open but for a 10 mm strip at each end, with a 6 mm gap as the stop. Still to be printed and poured: whether a slot holds in a wedge printed at 15% infill, whether the grip slides in (0.3 mm all round), and whether the stop comes before the shell cracks.
- **End plugs** (0.6.0, asked for by the user after a cast): loose plugs in both ends of a hollow side board, against leaks and to stop the shell squeezing in. They can't be part of the walls: those slide off sideways, so anything deeper than the bead's 1 mm would lock on the shell, and both walls are one piece while the pot's ends differ in size. Off by default until they have been printed and poured. If the middle of the shell still bends, a full-length core is the next thing to try.
- **Handles cast in one with the cup** (0.7.0, 26 December 2026): a section swept along a centre line on the seam, for a three-part mould. Half handles are pieces of their own that slot into the side boards, so that the piece still prints with its axis vertical and nothing on the boards overhangs. All of these are guesses, still to be printed and poured: 16 × 9 mm with 4 mm flares, about 25 mm of room for fingers; the half handle's base, 2 mm deep at 45°, in a seat with the board clearance (0.1 mm); two diamond pegs with 0.1 mm of room and pips that press in 0.02 mm. To look at in the first print: whether a half handle stays on its pegs with the board on edge, whether plaster gets under it, and how clean the thin edge of its flare is. In the first cast: whether the loop cracks before the mould is opened. The default cup with a handle takes 3 beds of 256 mm (2 without one) and 5 of 180 mm.
- **Starting points** (0.8.0): two lists, the kind of thing and its usual size (`catalogue.ts`), in place of five presets. Cups are named for what they hold with a tenth of their height empty, which matches shop mugs (an "11 oz" one is about 82 × 96 mm). Tumbler, vase, bottle and planter sizes are our own. Plates and big bowls build without warnings, but none has been printed or poured.
- **Two-part moulds** (0.9.0, asked for by the user): a top and a bottom half, split at a level seam that follows the pot's widest place until it is moved. Both halves of the pot print standing on their widest end, so a true ball needs no supports. The reservoir is a loose plug (the user's choice), pulled out before the walls. Its top stands 2 mm above the poured plaster, or plaster would run over it. All of these are guesses, still to be printed and poured: the plug's fit, 15 mm as the most a half may be nearly straight (under 3°) before it warns, and two bands over the top and under the bottom. The starting cup takes 16 pieces and three 256 mm beds.
- **A base under the sides** (0.10.0, asked for by the user): a mould with sides can stand on a base that takes in the pot up to a level seam, the two-part mould's, instead of only the foot. It comes off first, straight down, so the pot may only widen up to there. The keys are low pyramids on the upright seams, half of each hollow made by each side board, so the walls don't change. All of these are guesses, still to be printed and poured: the pyramids (8 mm wide, 26 mm long at most, 46° sides), a third of the height as the place to start, and 15 mm as the most a base may be nearly straight. A cast-on handle lies on the upright seams, so the base must end 3 mm below it: that leaves only 5 to 10 mm on the usual mugs.
- **Separate handles** come later: a mould of their own from the same design, with extra length and a cutting guide. Planned in full once the cast-on ones have been tested.
- **Keys** are the same on both sides: raised on the right and hollow on the left, seen face on. The two sides of a pot that looks the same from front and back are then one piece, made with one board.
- **One-piece moulds** keep every design tool. A shape or texture that won't release gives a warning that suggests a three-part mould.
- **Plaster amounts** (from stage 4) are in: 70 : 100 water to plaster by weight, 10% extra, plaster at 2.7 g/cm³. They are raised letters on the walls, or a slide-in label for a fixed box, so that its walls still fit every design. The letter size and the label's 0.2 mm gap are guesses, still to be printed.
- **Name on the box** (24 December 2026): the design's name is written above the amounts. Still to be printed.
- **PDF guide**: made in the browser, in our own words, with pictures from the step-by-step animation.
- **STL and STEP import, with a suggested mould** (0.11.0, 31 December 2026, asked for by the user before a slip-cast result). Pots with a level opening and one flat foot; not solid figures, separate feet or pouring lips. The simplest mould that works is set on import, and drawn pots get the same verdicts without being changed. Half of an imported handle is part of its side board, which needs supports: a loose half handle needs a flat back and a known section. All of these are guesses, still to be printed and poured: a trapped strip under 0.15 mm wide is ignored; 10 mm of flat side or 8 mm of straight rim may stick; two sides that differ by less than 0.12 mm share one board; a rounded rim is squared off over up to 6 mm. To look at in the first print: how well supports come off under a handle, and whether the board of a square or oval pot still flexes, since the hollow in its back stays round and the shell is thicker there.
