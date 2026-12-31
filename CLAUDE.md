# Nicki's Planner: working guide for Claude

Built with the `gis-enterprise` skill at **Level 2** (team tool). Use `/gis-enterprise` for structural work.

## Read first

`README.md`. On the original machine there are also local, untracked notes: `project.md`, `DESIGN.md`, `CHANGELOG.md` and `docs/`.

## Commands

```powershell
npm run dev        # local database, no accounts needed
npm test           # unit, server and schema tests
npm run test:e2e   # builds, then runs the browser journeys
npm run build      # types, then bundle
```

## Layout

- `src/config` → `src/core` (pure: no React, DOM, clock or network) → `src/data` (network and device storage) → `src/state` → `src/components` → `src/views` (listed in `src/app/views.tsx`).
- `server/app.ts` is the whole API. Files in `api/` only re-export `server/main.ts`. `server/local.ts` is for this computer and must never be imported by them.
- `db/schema.sql` holds the tables and the two functions that read and write them.
- `tests/unit/boundaries.test.ts` enforces these boundaries.

## Look

- All tokens and shared classes are in `src/styles/theme.css`. Use them, never raw colours or one-off sizes.
- Glass (`glass`, `glass-ink`, `glass-smoke`) is only for things that float, never for a list or a form.
- `accent` is for actions and the current choice. `hot` only means time is pressing. Area colours always appear beside a name.
- Put `on-pigment` or `on-art` on coloured or artwork backgrounds so the controls inside stay readable.

## Rules

- Imports and restores never delete. Show changes before saving, and never drop an edit without telling the person.
- `when` is the start day and `due` is the deadline. Nothing moves `due` automatically.
- Event times are wall time plus a zone. Never store them as instants.
- Every record goes through `checkChange` on the server. A new field needs its shape in `src/core/model/types.ts` and a test.
- Every query is limited to the signed-in owner's id, taken from the session and never from the request.
- No secrets in `VITE_*` or the repository. Local work cannot reach the real database.
- Creating databases, choosing regions, running the migration and deploying are the owner's decisions.
