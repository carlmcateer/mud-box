# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mud Box is a browser-only app (Vite + React 19 + TypeScript + three.js/R3F + zustand + Tailwind v4, with `manifold-3d` for solid geometry) that turns a pottery shape into 3D-printable PLA mould boxes. Plaster poured into the boxes makes a multi-part slip-casting mould. It is the sister app of Mud Wire (`../mud_path`), and much of its shell is copied from there. The design, stages and starting values are in `docs/plan.md`.

**Current stage: 1 of 5.** Two built-in test cups: one for a two-part mould with keys, one tapered for a one-piece mould. Each pour uses a kit of PLA pieces that come apart afterwards (board, two U-walls, two clips), exported as one STL per distinct piece. Stage 2 (import, shrinkage, undercut check) waits until a real print and pour of the stage-1 boxes has confirmed that they release and fit.

## Commands

```sh
npm run dev                            # Vite on http://localhost:5173
npm test                               # vitest run (all tests)
npx vitest run src/core/mould.test.ts  # one file
npm run typecheck                      # tsc -p .
npm run build                          # tsc + vite build → dist/
```

There is no linter. Before committing, run typecheck, the tests and the build.

## Architecture

The data flows in one direction:

**Project → Shape → Plaster parts → PLA pieces → (views | checks | STL export)**

- **`Project`** (`src/core/types.ts`): `mouldType`, `shape` (the two-part cup), `taperedCup` (the one-piece cup) and `mould` (`MouldSettings`: plaster thickness, box wall and floor, keys). Every parameter name is spelled out in full.
- **`src/core/defaults.ts`**: defaults and `normalizeProject` / `sanitizeShape` / `sanitizeMould`, which clamp every field. Anything loaded (localStorage, later files) goes through them. **When you add a field to `Project`, add its default and its clamping there.**
- **`src/geom/manifold.ts`**: `loadManifold(wasmUrl?)` loads the wasm once (the worker passes a Vite `?url`; under vitest the package finds the file itself). `toArrays` turns a manifold into indexed arrays.
- **`src/core/shape.ts`**: the two-part cup's profile (Catmull-Rom through foot, belly and rim), the one-piece cup's (`taperedProfile`: straight taper, rounded foot edge), and `minDraft`. Profiles are revolved about Z.
- **`src/core/casting.ts`**: `castingKit` makes what every pour shares, in cast space (board top at y = 0, plaster poured from +y), from a `Footprint`:
  - **Pour space**: the block with every outside edge bevelled at 45° by `edgeChamfer` (vertical corners, bottom edge, top edge), then a straight collar `sandingAllowance` high. The user sands the collar off, back to the chamfer's edge. `poured` is the part with the collar, `plaster` the finished part.
  - **Board**: plate + the piece and keys (whatever the poured plaster leaves empty) + a roof-shaped peg under each rail. **Relief cuts** are blind slots from the underside, the full length, `reliefSkin` short of every plaster face. Pegs are split so they don't stiffen the axis cut.
  - **Two U-walls** (left and right) that follow the bevels; the wedge that forms the bottom bevel belongs to the walls, so the board stays flat and can flex. In a two-part mould the bottom edge at the rim end stays square (`squareRimEdge`): that is the seam where the cup runs out, and a bevel would cut into the cavity. That makes the two walls mirror images there; in a one-piece mould they are the same piece. The walls hook over the top bevel, so **walls come off sideways, never up**: nothing on the board may block ±x. The pegs' pockets are open at the joint for this reason.
  - **T-rails and clips** (`RAIL`, `CLIP`): dovetail beads with 45° slopes pull the flanges together under load. Each clip is **two parts, printed in different orientations on purpose**: the jaw stands up (layers run round the C and resist it opening), the handle lies flat (layers run along the pull). The handle's spine goes through a tunnel in the jaw and snaps out in a recess at its foot, so pulling squeezes the jaw rather than splitting its layers. Don't merge them or turn them.
- **`src/core/mould.ts`**: `buildMouldSolids` builds manifolds (the caller must `deleteSolids`); `buildMould` turns them into a plain `MouldResult`.
  - **Two-part**: split at y = 0, flush with the rim (the rim opening is the pour hole until stage 3). Side A (+y) gets the key hollows; side B gets bumps smaller by `keyClearance`. Side B's board is thickened so its key dips keep `MIN_FLOOR_UNDER_KEY`. The axis relief cut runs out through the half-piece's rim end, which a wall covers, so those boards have genus 1.
  - **One-piece**: the tapered cup stands rim-down on the board and plaster covers it. `sanitizeTaperedCup` keeps at least `MIN_DRAFT`, so it can't be undercut. Finished plaster is returned opening up, poured plaster board-down.
  - Cutting tools overshoot faces by `OVERCUT` so no two faces are coplanar.
- **`useMould`** (`src/ui/useMould.ts`) runs `buildMould` in `src/workers/mould.worker.ts`. Arrays come back as transferables, and only the newest request is applied.
- **Free every manifold.** Wasm memory isn't garbage-collected: delete temporaries, and anything `decompose()` returns (see `pieceCount`).

### State

`src/state/store.ts` is a zustand store persisted to localStorage under **`mud-box-v1`** (project, theme, view). The setters run the sanitizers.

### Coordinates

- Cup space: millimetres, Z up, foot at z = 0, axis through the origin, parting plane y = 0.
- Print space (`boxPrint`): Z up, bed at z = 0, centred.
- three.js scenes map (x, y, z) to (x, z, −y) via a rotated group in `Scene`.

## Domain rules (don't break these)

- **The mould must come apart and print without supports.** The tests check: valid solids; no plaster overlap; the cavity matches the piece; key gap = clearance; the pieces don't clash and close every side but the top; the clip clearance, and that clips slide off along the rail but not sideways; walls slide off sideways and the plaster lifts off the board; the chamfer and collar; relief cuts run the full length with the set skin; no overhang past 45° (relief-cut ceilings are short bridges).
- **Export file names:** `mudbox_<piece>[_x<count>]_YYYYMMDD_HHMMSS.stl`, with no spaces or brackets (`pieceFileName`).
- **Mould release notice:** it stays visible in the sidebar.
- **Starting values** in `defaultMould()` come from `docs/plan.md` section 3. Change them only from real print and pour results.

## Repo conventions

- **`examples/` is private.** It holds third-party reference moulds and is gitignored. Never commit, quote or publish its files; the repo and site are public.
- **Commit identity.** Commits use the repo-local personal identity (a GitHub noreply email), not the work account.
- **Browser testing.** Use `http://127.0.0.1:<port>`, which has separate localStorage from `localhost`, so the user's saved project isn't overwritten.
