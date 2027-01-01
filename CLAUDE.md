# Plot: working guide for Claude

Built with the `gis-enterprise` skill at **Level 2** (team tool). Use `/gis-enterprise` for structural work and `/cleandesigns` for anything visual. The product is called Plot; storage keys, the backup marker and the Vercel project keep their old names so nobody loses data.

## Read first

`README.md`. On the original machine there are also local, untracked notes: `project.md`, `DESIGN.md`, `CHANGELOG.md` and `docs/`.

## Commands

```powershell
npm run dev        # local Convex server and site, no accounts needed
npm test           # unit, server and schema tests
npm run test:e2e   # builds, then runs the browser journeys
npm run build      # types, then bundle
```

## Layout

- `src/config` → `src/core` (pure: no React, DOM, clock or network) → `src/data` (network and device storage) → `src/state` → `src/components` → `src/views` (listed in `src/app/views.tsx`).
- `convex/` is the server: `schema.ts`, `sync.ts` (head, pull, push), `account.ts` (recovery codes, deletion), `auth.ts`, `connect.ts` (adds Google or Apple to an existing account), `profile.ts` (name, photos, background), `lib/core.ts` (who is signed in, limits). It may import `src/core` only. `convex/_generated` is committed.
- `src/sw.js` keeps the site's files for offline use. `vite.config.ts` fills it in. `src/data/cache.ts` keeps the plans.
- `tests/unit/boundaries.test.ts` enforces these boundaries.

## Look

- All tokens and shared classes are in `src/styles/theme.css`. Use them, never raw colours or one-off sizes.
- Glass (`glass`, `glass-ink`, `glass-smoke`) is only for things that float, never for a list or a form.
- `accent` is for actions and the current choice. `hot` only means time is pressing. Area colours always appear beside a name.
- Pictures behind text go through `src/components/Artwork.tsx`, which darkens each by its own `dim`. `--brand` is for the logo only.
- Put `on-pigment` or `on-art` on coloured or artwork backgrounds so the controls inside stay readable.

## Rules

- Words people see never name the technology, a field or a raw error. Errors written for people are `PlainError`; anything else goes through `plainly` or `inWords` (`src/core/util/words.ts`).
- Imports and restores never delete. Show changes before saving, and never drop an edit without telling the person.
- `when` is the start day and `due` is the deadline. Nothing moves `due` automatically.
- Event times are wall time plus a zone. Never store them as instants.
- Every record goes through `checkChange` on the server. A new field needs its shape in `src/core/model/types.ts` and a test.
- Every query is limited to the signed-in owner's id, from `requireUser` and never from the arguments.
- An edit must be safe on the device the moment it is made (`noteEdits`). Nothing may depend on a save finishing later.
- Google and Apple keys are declared in `convex/convex.config.ts` only when they exist, so the site also deploys without them. Each appears only after a deploy.
- Photo limits live in `src/core/model/photos.ts` and the server enforces them. Deleting a photo or an account also deletes its files.
- Touch screens get controls at least 44 px high (`pointer-coarse:`) and 16 px text in fields.
- No secrets in `VITE_*` or the repository. Local work cannot reach the real database.
- Deploying, and changing anything in the production Vercel or Convex project, are the owner's decisions. A push to `main` deploys both.
