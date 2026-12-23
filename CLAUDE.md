# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

Mud Box is a browser-only app (Vite + React 19 + TypeScript + three.js/R3F + zustand + Tailwind v4, with `manifold-3d` for solid geometry) that turns a pottery shape into 3D-printable PLA mould boxes. Plaster poured into the boxes makes a multi-part slip-casting mould. It is the sister app of Mud Wire (`../mud_path`), and much of its shell is copied from there. The design, stages and starting values are in `docs/plan.md`.

**Current stage: 1 of 5.** A built-in test cup, split into a 2-part mould with plain boxes and keys, exported as one STL per box. Stage 2 (import, shrinkage, undercut check) waits until a real print and pour of the stage-1 boxes has confirmed that they release and fit.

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

**Project → Shape → Mould parts → Boxes → (views | checks | STL export)**

- **`Project`** (`src/core/types.ts`): `shape` (the test cup's `TestCupParams`) and `mould` (`MouldSettings`: plaster thickness, box wall and floor, keys). Every parameter name is spelled out in full.
- **`src/core/defaults.ts`**: defaults and `normalizeProject` / `sanitizeShape` / `sanitizeMould`, which clamp every field. Anything loaded (localStorage, later files) goes through them. **When you add a field to `Project`, add its default and its clamping there.**
- **`src/geom/manifold.ts`**: `loadManifold(wasmUrl?)` loads the wasm once (the worker passes a Vite `?url`; under vitest the package finds the file itself). `toArrays` turns a manifold into indexed arrays.
- **`src/core/shape.ts`**: the cup profile (Catmull-Rom through foot, belly and rim) revolved about Z.
- **`src/core/mould.ts`**: `buildMouldSolids` builds manifolds (the caller must `deleteSolids`). `buildMould` turns them into a plain `MouldResult` for the worker.
  - The plaster block surrounds the piece by `plasterThickness` beside it and below the foot, flush with the rim. The rim opening is the pour hole until stage 3.
  - The split is at y = 0. Side A (+y) gets the key hollows; side B (−y) gets bumps on the same centres, smaller by `keyClearance` all round. Keys are spherical caps (`keyRadius` at the face, `keyDepth` deep).
  - **Box = shell − plaster part.** The shell is the part's bounds plus walls and a floor at the parting face, open on the far side. So the box's cavity is exactly the plaster part, and the half-piece and key features come for free.
  - Side B's floor is thickened uniformly (not padded) so its key dips keep `MIN_FLOOR_UNDER_KEY` under them and the box still sits flat on the bed.
  - Cutting tools overshoot faces by `OVERCUT` so no two faces are coplanar.
  - `boxPrint` is the box rotated floor-down, centred, standing on z = 0: the export geometry.
- **`useMould`** (`src/ui/useMould.ts`) runs `buildMould` in `src/workers/mould.worker.ts`. Arrays come back as transferables, and only the newest request is applied.
- **Free every manifold.** Wasm memory isn't garbage-collected: delete temporaries, and anything `decompose()` returns (see `pieceCount`).

### State

`src/state/store.ts` is a zustand store persisted to localStorage under **`mud-box-v1`** (project, theme, view). The setters run the sanitizers.

### Coordinates

- Cup space: millimetres, Z up, foot at z = 0, axis through the origin, parting plane y = 0.
- Print space (`boxPrint`): Z up, bed at z = 0, centred.
- three.js scenes map (x, y, z) to (x, z, −y) via a rotated group in `Scene`.

## Domain rules (don't break these)

- **Every box must release and print without supports.** The tests check one valid solid of genus 0 per part, no plaster overlap, the cavity matches the piece, key gap = clearance, wall and floor thickness, and no overhang past 45° on the printed box.
- **Export file names:** `mudbox_<part>_YYYYMMDD_HHMMSS.stl`, with no spaces or brackets (`boxFileName`).
- **Mould release notice:** it stays visible in the sidebar.
- **Starting values** in `defaultMould()` come from `docs/plan.md` section 3. Change them only from real print and pour results.

## Repo conventions

- **Commit identity.** Commits use the repo-local personal identity (a GitHub noreply email), not the work account.
- **Browser testing.** Use `http://127.0.0.1:<port>`, which has separate localStorage from `localhost`, so the user's saved project isn't overwritten.
