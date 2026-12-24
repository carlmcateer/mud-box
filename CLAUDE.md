# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mud Box is a browser-only app (Vite + React 19 + TypeScript + three.js/R3F + zustand + Tailwind v4, with `manifold-3d` for solid geometry) that turns a pottery shape into 3D-printable PLA mould boxes. Plaster poured into the boxes makes a multi-part slip-casting mould. It is the sister app of Mud Wire (`../mud_path`), and much of its shell is copied from there. The design, stages and starting values are in `docs/plan.md`.

**Current stage: 1 of 5**, plus in-app design (docs/plan.md, "Changed since"). Pots are drawn as a profile curve and made as a one-piece mould, or one with two, three or four keyed sides and a foot (three-, four- and five-part). Older designs use one of two built-in cups. All have a slip well above the rim (stage 3's foot, foot ring and reservoir were brought forward because a real test needs them). Each pour uses a kit of PLA pieces that come apart afterwards (board, two U-walls, two clips, and a label in a fixed box), exported as one STL per distinct piece. File import waits until a real print and pour of the stage-1 boxes has confirmed that they release and fit.

## Commands

```sh
npm run dev                            # Vite on http://localhost:5173
npm test                               # vitest run (all tests)
npx vitest run src/core/mould.test.ts  # one file
npm run typecheck                      # tsc -p .
npm run build                          # tsc + vite build → dist/, then the docs site → dist/docs/
npm run docs:dev                       # VitePress docs on their own
```

There is no linter. Before committing, run typecheck, the tests and the build.

## Architecture

The data flows in one direction:

**Project → Shape → Plaster parts → PLA pieces → (views | checks | STL and 3MF export)**

- **`Project`** (`src/core/types.ts`): `mouldType`, `shrinkagePercent`, `potSource` (`profile` for a drawn pot, `test-cup` for older designs), `pot` (`PotDesign`: outline points, `footRing` curve, texture and twist), `plaster` (`PlasterSettings`), `shape` and `taperedCup` (the built-in cups) `mould` (`MouldSettings`: plaster thickness, box wall and floor, keys) and `guides` (lines to draw by, `src/core/guides.ts`; they never reach the mould). Every parameter name is spelled out in full.
- **`src/core/defaults.ts`**: defaults and `normalizeProject` / `sanitizeShape` / `sanitizeMould`, which clamp every field. Anything loaded (localStorage, `.mudbox` files through `src/io/session.ts`) goes through them. **When you add a field to `Project`, add its default and its clamping there.**
- **Shrinkage.** The project holds **fired** sizes. `castPot` (`src/core/pot.ts`) is the only place they are scaled up, by `1 / (1 - shrinkagePercent / 100)`; everything after it is in cast mm. Mould settings are never scaled. A saved project without the field loads at 0% so its mould doesn't change; only a new design gets `DEFAULT_SHRINKAGE`.
- **The pot.** `castPot` gives the mould builders one outline and foot size, whichever source it came from; `firedOutline` gives the UI the same in fired mm. The curve (`src/core/curve.ts`) goes through its points: each is `sharp`, `rounded` or `smooth`, with handles that are automatic (null) or set by hand, and `straight` for a line to the next. Automatic handles never fold the wall, and the widest point is exactly the widest place. The foot ring uses the same curve. Points saved without a `kind` are old control points, which `fromControlPoints` turns into the same shape (`nurbs.ts` is only for that). It is `thin`ned for the solid. A profile that folds back throws, and nothing is built.
- **The wall.** `makeWall` (`src/core/wall.ts`) is a (row, angle) grid of the pot's surface in cast mm. `wallSolid`, `checkRelease`, and the clearances (`outer` for plaster and keys, `inner` for relief cuts) all read it. Its rows have a multiple of 24 points, so some lie on every seam. An untextured pot is still made with `revolve`. `sidesMatch` is false when the texture differs from one side to the next: then there are `side-a-board`, `side-b-board` and so on instead of one `side-board`.
- **Textures** (`src/core/textures.ts`): offset = amplitude × pattern × `textureWeight` (gradient, attractors, seam fade, edge fade). Only the pattern turns with the twist. Flutes and facets are cuts counted from a seam, so a ridge lies on every seam. Everything but a wrapped picture goes round in a multiple of the mould's sides (`sharedOut`), so the sides are one piece unless an attractor or a wrapped picture makes them differ. `rimFadeHeight` 0 runs the texture to a flat rim, and the slip well starts outside it (`wall.rim`). `builtTexture` keeps the foot fade to at least 1 mm when there is a round foot part. `defaultFades` differ by mould type, and `setMouldType` swaps them unless the user changed them. Attractor angles count from the Profile view's plane, 90° from the seam.
- **Release check** (`checkRelease`): every face of the wall against the pull (each side straight out from the axis, up for one piece). Whatever locks is `MouldResult.locking`, drawn red. It warns and never blocks.
- **One-piece limits warn, never block** (the user's rule): every tool stays available, and a shape that won't release gets a warning that suggests a three-part mould.
- **`src/geom/manifold.ts`**: `loadManifold(wasmUrl?)` loads the wasm once (the worker passes a Vite `?url`; under vitest the package finds the file itself). `toArrays` turns a manifold into indexed arrays.
- **`src/core/shape.ts`**: profiles as (radius, z) points, revolved about Z: the three-part cup (Catmull-Rom through foot, belly and rim), the one-piece cup (`taperedProfile`), the slip well (`withGallery`), the foot ring's hollow (`footRecess`) and the foot part's disc (`footDisc`). Also `minDraft` and `steepest`.
- **`src/core/casting.ts`**: `castingKit` makes what every pour shares, in cast space (board top at y = 0, plaster poured from +y), from a `Footprint`:
  - **Pour space**: the block with every outside edge bevelled at 45° by `edgeChamfer` (vertical corners, bottom edge, top edge), then a straight collar `sandingAllowance` high. The user sands the collar off, back to the chamfer's edge. `poured` is the part with the collar, `plaster` the finished part.
  - **Board**: a plate that sits **inside** the walls, held by a V bead round its edge (`SEAT`, as big as the board's thickness allows) in a groove in them. Ribs in the walls click into notches in its edge (`SNAP`, `snaps`): the only thing that may rub as a wall slides off. It carries the piece and keys (whatever the poured plaster leaves empty). **Relief cuts** (`reliefCutCount`, `reliefCutPositions`: evenly spaced across the board) are blind slots from the underside, the full length, `reliefSkin` short of every plaster face, key dips included, and up through a valley board's wedges.
  - **The seam** (`SEAM`): a tongue up the wall's high-z end and a groove up its low-z end, short of the pry slots. So the right wall is the left one **turned round**, not mirrored.
  - **Two identical U-walls** that stand on the bench round the board and follow the bevels; the wedge that forms the bottom bevel belongs to the walls, so the board stays flat and can flex. Side pours have `squareEnds`: the bottom edge stays square at both z ends, where the cavity runs out through the seam. The walls hook over the top bevel, so **walls come off sideways, never up**: nothing on the board may block ±x.
  - **Block shape** (`blockShape`, `FACETS`): `octagon` and `round` replace the box with flats all `halfWidth` from the axis. One-piece and foot blocks take them as their `outline`. A side is cast lying down, so its flats (`back`) lean the walls in and must stop at 45° to print; past that its back is one flat, where it is poured. The outside foot matches the sides' whole outline.
  - **Box size** (`boxSize`, `BOX_SIZES`, `pickBox` in mould.ts): `fit` follows the design. The fixed sizes hold every outside dimension, so walls and clips swap between designs (the tests check this): **nothing about the walls or clips may depend on the design there**. Spare height carries the slip well on up (`extendWell`), or thickens a one-piece base. Too big a design moves up a size, with a warning. An inset foot's own kit still follows the foot.
  - **T-rails and clips** (`RAIL`, `CLIP`): dovetail beads with 45° slopes pull the flanges together under load. Each clip is **two parts, printed in different orientations on purpose**: the jaw stands up (layers run round the C and resist it opening), the handle lies flat (layers run along the pull). The handle's spine goes through a tunnel in the jaw and snaps out in a recess at its foot, so pulling squeezes the jaw rather than splitting its layers. Don't merge them or turn them. **Pry slots** (`PRY`) in the flanges' meeting faces take the key on the end of a handle's grip, which spreads the walls; the flange inside them stays whole so the seam doesn't leak. **Brim ears** (`clipBrimEars`, `EARS`, `withEars` in mould.ts) are added to the jaw's print only, never to the assembled clip.
- **`src/core/mould.ts`**: `buildMouldSolids` builds manifolds (the caller must `deleteSolids`); `buildMould` turns them into a plain `MouldResult`.
  - Every pour is a `PourSolids` in its own cast space, with `toCup` to place it round the cup. `shape` is the cup; `cavity` adds the slip well.
  - **Three-part**: sides A and B split at y = 0, from the bottom of the foot disc to the top of the slip well. Seen face on, each side has raised keys on the right and hollows on the left (raised ones smaller by `keyClearance`), so side B is side A turned half round and one `side-board` makes both. The **foot** is poured from below; its tapered disc centres it in the sides and its boss hollows out the foot ring. The disc starts at the foot's own edge: a wider one would be an overhang on the side boards. The foot board has no relief cuts (the sunken disc stops it folding).
  - **Three and four sides** (`sideCount`, `buildSides`): each is cast in a valley (`valley` in casting.ts), its parting faces sloping up from the axis at 30° or 45° on wedges that are part of the board. The `Footprint` is the same as for two sides, so walls and clips swap. Keys are placed along the slope (`seamLength`) and kept shallow enough to pull off it.
  - **Foot ring**: `fitFootRing` samples its curve (points are insets from the foot's edge), keeps it from widening upwards, and fits it in the foot. The result is `CastPot.recess`; a one-piece mould uses it too, except for the built-in tapered cup.
  - **Foot style** (`footStyle`): `outside` is the slab above. `inset`, the default for a new design, is a round plug (`footPlug`) as deep as the plaster is thick, at the foot's own diameter, inside the sides, which run down past it. A ridge in the sides locks into its V groove, so the sides must come off first. It is cast in round walls (`Footprint.round`): no bevel where it meets the pot, and the ridge that forms its groove is inside the walls.
  - **One-piece**: the pot stands on its slip well, rim-down on the board, and plaster covers it. `minDraft` drives the release warnings; only the built-in tapered cup is clamped to `MIN_DRAFT`.
  - **Air release** (on by default for one-piece only, which has no relief cuts by default; `airRelease`, `AIR`, `airValve` in casting.ts): a loose plug in a 45° seat, flush with the middle of the pot's foot, on the one-piece board and the foot board (not the sides: it would mark the pot). Pips on its stem grip the channel just enough to stop it floating. Plaster presses it shut; air from the cone socket under the board (`airSocketDiameter`, for a blow gun's rubber tip) lifts it. Relief cuts stop `AIR.surround` short of it so air can't escape. Left out, with a warning, when the foot is too small.
  - Cutting tools overshoot faces by `OVERCUT` so no two faces are coplanar.
- **Plaster** (`src/core/plaster.ts`): weights of plaster and water for each pour from `Project.plaster` (ratio, extra, units), rounded; totals add up the rounded figures. `boxWords` is what goes on a box.
- **Letters on the walls** (`src/core/lettering.ts`, `written` in casting.ts, `withAmounts` in mould.ts): a stroke font whose strokes have 45° undersides, laid on a `Face` that can bend round the wall. Only outside, clear of the clips. `amountsOnWalls` off gives bare walls. A `Footprint` that is `shared` (a fixed box) gets a holder in its walls and a separate `label` piece, so the walls never depend on the design. A new character needs a glyph (`canWrite`).
- **Rubber bands** (`src/core/bands.ts`): the size to recommend, from the distance round the closed sides. The stretch is a starting value, not yet tested.
- **PDF guide** (`src/io/guide.ts`, pdf-lib, fetched only when needed): pure, and works without pictures. `src/ui/guidePictures.tsx` draws those from moments of the step-by-step animation (`processPainter`, which the docs' clips use too), on white, and fits each to what is in it. `GuidePreview.tsx` shows the PDF in the app before it is downloaded. Words and pictures are our own: the site is public.
- **`useMould`** (`src/ui/useMould.ts`) runs `buildMould` in `src/workers/mould.worker.ts`. A textured pot is built coarsely (`detail`) while it changes, then in full once it settles. Arrays come back as transferables, and only the newest request is applied.
- **Free every manifold.** Wasm memory isn't garbage-collected: delete temporaries, and anything `decompose()` returns (see `pieceCount`).

- **Preview** (`MouldView.tsx`, `releaseLayout` in layout.ts): the finished pot (`finishedPiece` in `src/core/piece.ts`, made in a second worker by `usePiece`), the plaster, or the release. A part in `MouldResult.lockedParts` is red all over once it moves. The wall thickness and rim radius are view settings in fired mm; nothing in the mould may depend on them.
- **Step by step** (`processLayout` in `src/ui/process.ts`, drawn by `ProcessView.tsx`): the Assembled view's animation, a pure function of time from the mould's own meshes. Every actor stays in the list for the whole job (opacity 0 when it is gone), so geometry is made once. `Actor.cuts` are clipping planes whose cut is filled by lighting back faces (`fillCuts`), which only works if solids don't overlap: hence `castPiece` gives the liquid slip and the spare clay in the slip well (`spare`, 24 slices the rib trims off) apart from the pot. Tools, streams and the tub are `Extra`s, drawn by `Tools.tsx`; each tool's origin is the point it works with. The stream out of the mould follows its outside (`run`), and the tests check it never enters the plaster. `Follow` moves the camera without undoing the user's orbit.
- **Print beds** (`src/core/plates.ts`): `packPlates` lays every copy out on a 2 mm grid of the pieces' real outlines, turning them only about Z. The Pieces view and the 3MF share it.
- **3MF** (`src/io/threemf.ts`): a Bambu Studio project. Plates only survive if the file says it comes from Bambu Studio (`Application`) and names a printer preset it knows; Bambu Studio then fills in all other settings itself. Checked in Bambu Studio 2.9.2. Printers are in `SLICER_PRINTERS`; an H2D's `nozzle_diameter` is written once, or Bambu Studio drops the settings. Check preset names against `BambuStudio.app/Contents/Resources/profiles/BBL` when adding one.

### State

`src/state/store.ts` is a zustand store persisted to localStorage under **`mud-box-v1`** (project, theme, view, sidebar tab, Simple/Advanced, help cards, printer size, welcome snooze). The setters run the sanitizers. `history.ts` records changes to `project` only, for undo and redo (logic in `src/core/undo.ts`): a drag, or changes under 600 ms apart, is one step. The printer size (`src/core/printBed.ts`; a cube in mm, or `h2d`, whose bed isn't square: always go through `bedOf`) only warns; it never changes the mould. `changeMould` brings the keys and chamfer back when plaster that squeezed them gets thicker again. `maxEdgeChamfer` needs the mould type: a one-piece mould has no keys to clear.

### Help, modes and docs

- **Sidebar tabs** follow the order of work: Start, Form, Texture, Mould, Parts, Review. The **Profile view** (`ProfileEditor.tsx`) is an SVG in fired mm; its view box is frozen while dragging (`useDrawingView.ts`). Both curves are edited as nodes measured from the axis (`nodesOf`, `editCurve`), and a drag always starts again from the nodes it began with. `DrawBar.tsx` has the bar for what is picked and the bar of drawing aids. Its number fields take any value; `usual` only adds a list of common ones. Test drags with a modifier key by dispatching pointer events: the browser tools can't hold one.
- **Help cards.** `src/help/topics.ts` is one table (title, body, clip, docs link). Give a control its card with the `help` prop. Every new control needs a topic, and every topic a docs heading with an explicit `{#anchor}`.
- **Simple and Advanced.** Wrap an expert control in `<Adv inUse={…}>`, or give a `Section` `advanced={{ inUse }}`. `inUse` must be true whenever the value differs from its default, so nothing shapes the mould out of sight. Switching never changes the design.
- **Warnings.** Each needs an entry in `src/help/warnings.ts` and a section in `docs/troubleshooting.md` that quotes it.
- **Docs** (`docs/*.md`, VitePress) build into `dist/docs`. `docs/plan.md` is the design doc and is left out of the site.
- **Clips** (`public/help/clips`) are rendered from the real geometry: with the dev server running, open `/clips.html` (`?only=<id>` for one) and press the button. Specs are in `src/help/clipSpecs.ts`; `make.*` are steps of the step-by-step animation (`PROCESS_CLIPS`). Re-render them when the geometry they show changes.
- **Walk-throughs** (`tour.*` clips, shown with `<Clip … wide />`) are recorded from the running app by `node scripts/tour.mjs [ids]`, in a headless Chrome of its own. Record them again when the controls they use change. The README's GIFs (`docs/images`) are made from the clips with ffmpeg.
- **Credits.** `src/help/credits.ts` is what the About box shows; `docs/acknowledgements.md` and the README must name the same people.
- **New version:** bump `package.json`, `src/version.ts`, `src/help/whatsNew.ts` and `docs/changelog.md` together. `src/help/help.test.ts` checks all of the above.
- **Preview site.** Pushing the `preview` branch re-runs main's deploy, which builds that branch into `/preview/` (`.github/workflows/preview.yml` and the preview steps in `deploy.yml`). The preview build (`__PREVIEW__`) has its own localStorage key and a badge.
- **Offline:** the PWA service worker caches the app but not the docs or clips.

### Coordinates

- Cup space: millimetres, Z up, foot at z = 0, axis through the origin, parting plane y = 0.
- Cast space (one per pour): board top at y = 0, plaster poured from +y, relief cuts along z.
- Print space: Z up, bed at z = 0, centred.
- three.js scenes map (x, y, z) to (x, z, −y) via a rotated group in `Scene`.

## Domain rules (don't break these)

- **The piece always prints with its axis vertical**, so layers ring the pot and leave no steps down its sides (the user's rule). Side boards therefore stand on their rim ends (`ON_RIM`): nothing on them may step outwards towards the foot, and keys stay shallower than 45° (`MAX_KEY_SLOPE`).
- **The mould must come apart and print without supports.** The tests check: valid solids; no plaster overlap; the cavity matches the piece; key gap = clearance; the pieces don't clash and close every side but the top; the clip clearance, and that clips slide off along the rail but not sideways; walls slide off sideways and the plaster lifts off the board; the chamfer and collar; relief cuts run the full length with the set skin; no overhang past 45° (relief-cut ceilings are short bridges).
- **Export file names:** `mudbox_<piece>[_x<count>]_YYYYMMDD_HHMMSS.stl`, with no spaces or brackets (`pieceFileName`).
- **Mould release notice:** it stays visible in the sidebar.
- **Starting values** in `defaultMould()` come from `docs/plan.md` section 3. Change them only from real print and pour results.

## Repo conventions

- **`examples/` is private.** It holds third-party reference moulds and is gitignored. Never commit, quote or publish its files; the repo and site are public. Check it before designing a new feature: it shows how proven moulds do it.
- **Commit identity.** Commits use the repo-local personal identity (a GitHub noreply email), not the work account.
- **Browser testing.** Use `http://127.0.0.1:<port>`, which has separate localStorage from `localhost`, so the user's saved project isn't overwritten.
