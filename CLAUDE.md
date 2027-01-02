# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## What this is

**AERIE** (package name `aerie`) is a private media command-center portal for self-hosted
services (Plex, Jellyfin, Overseerr, the *arr suite, Tautulli/Jellystat, Gatus, Prometheus, Beszel).
It's a Next.js 16 App Router app (React 19, TypeScript) that sits behind Traefik and
authenticates via **any OIDC provider** (or a local admin account when OIDC is off).

Two principles drive the data path:
- **Real data only.** Panels show live upstream data, or a graceful **empty state** until that
  service's API key is stored in the DB — there is no mock fallback. (There used to be; it was
  removed. `lib/mock/data.ts` is gone; its static taxonomy lives in `lib/categories.ts`.)
- **Auth is always required.** Either real OIDC, or a local credentials account created via the
  first-run setup screen at `/login`. Both unlock real data the same way (per-service secrets).

## Commands

```bash
npm install         # also installs Husky git hooks via the "prepare" script
npm run dev         # dev server at http://localhost:3001 (runs unconfigured — panels show empty states until secrets are set)
npm run build       # production build (this is what CI gates on)
npm run start       # serve the production build
npm run lint        # eslint
npm run typecheck   # tsc --noEmit
npm run test         # vitest run
npm run test:coverage # vitest run --coverage (used in CI)
npm run db:generate # drizzle-kit generate (new migration from schema.ts changes)
npm run db:migrate  # drizzle-kit migrate
npm run db:seed     # tsx scripts/seed.ts
```

`make demo` boots an isolated, seeded instance (fake upstream, throwaway admin; `DEMO_NOW` fixes its clock); `make screenshots`, `make screenshots-landing OUT=<dir>`, `make screenshots-audit AUDIT=<slug>` and `make visual-check ROUTES=<routes>` render it through [visual-kit](https://github.com/s3ntin3l8/visual-kit) (Docker; scenes in `visual/scenes.json`). **Look at every UI change before calling it done**: run `make visual-check ROUTES=<the routes you touched>`, read the changed shots and the deltas (axe, console errors, overflow), and give the PR a **Visual check** section; after changing the demo or a scene, `make visual-check REPEAT=2` must report no determinism failure. Every PR or issue that can change code carries a `<!-- visual-expect: scene-a, scene-b -->` marker (`check`-tagged scene names from `visual/scenes.json`), or `<!-- visual-expect: none -->` when no screen should move: CI then renders only those scenes plus the smoke set. Without a marker the PR renders everything. This applies only to PRs touching the `paths:` of `.github/workflows/visual.yml`; others don't run the check. Details: CONTRIBUTING.md "Screenshots".

After using a new icon, run `npm run icons` and commit the small icon font (`styles/fonts/icons.woff2`, `lib/icons/names.json`).

The quality gates are `lint`, `typecheck`, `test:coverage`, and `build`. Match those before considering work done. CI runs `test:coverage` (which generates `coverage/coverage-summary.json` for Codecov upload and threshold enforcement); pre-push runs plain `test` (faster, no instrumentation).

**Test coverage is a PR gate, not optional.** Codecov enforces both `project` (overall must
not drop >1%) and `patch` (the lines you changed must be covered) status checks — see
`codecov.yml`. Every PR that touches `app/**`, `components/**`, or `lib/**` must ship with
tests that cover the new/changed lines, or the `codecov/patch` check fails. Write **meaningful**
tests that assert the behavior or contract you changed (e.g. "this view uses the wide width
tier", "this action calls the client then refreshes"), not coverage-padding that renders code
without asserting anything. If you add or change a view, add/extend a render test in
`tests/components/`; for server logic, a unit test in `tests/unit/`. Before pushing, you can
check which changed lines are uncovered with `npm run test:coverage` and inspecting
`coverage/lcov.info` (or the per-file summary in the run output). jsdom can't resolve
`import "server-only"`, so component tests that transitively pull in a server action/`lib/db`
must `vi.mock` that module (grep existing `tests/components/*.test.tsx` for the pattern).

Migrations normally don't need to be run by hand: `lib/db/bootstrap.ts` lazily applies them,
applies the optional config file, then seeds the minimal structural defaults (visibility groups)
on first DB use (`ensureDb()`), so a fresh deployment self-bootstraps.
Only run `db:generate` when you change `lib/db/schema.ts`.

## Quality gates (enforced, not optional)

- **CI** (`.github/workflows/`): calls org reusable workflows from `s3ntin3l8/.github`:
  - `ci.yml` → `ci-node` (lint, typecheck, test with coverage, Codecov upload, build) + `File length` (the filelength ratchet) + `docker-publish` (edge image push to GHCR on main)
  - `codeql.yml` → CodeQL security scan (weekly + on push/PR to main)
  - `release-please.yml` → Release Please (changelog + versioning on push to main, or a manual `workflow_dispatch` run) + `docker-publish` of the versioned image (`:X.Y.Z`, `:X.Y`, `:latest`) when a release is cut
  - `ghcr-cleanup.yml` → GHCR untagged image cleanup (weekly)
  - `actions-cache-prune.yml` → keeps the Actions cache under 10 GB (weekly, on PR close, and manual dry run)
- **pre-commit** (Husky + lint-staged): `eslint --fix` on staged `*.{ts,tsx,js,mjs}`, then `scripts/detect-secrets-staged.sh` (detect-secrets over the staged files; skips with a notice if `detect-secrets` isn't installed — CI's strict step is the hard gate).
- **pre-push** (Husky): the full `npm run typecheck && npm run lint && npm run test && npm run build`.
  A push will be rejected locally if any of these fail.

## Standard working mode

The default delivery flow for any code change is: **work on a feature branch → run the gates
(`lint`, `typecheck`, `test`, `build`) → commit → push → open a PR.** Never commit straight to
`main`. Once a change is implemented and the gates are green, proceed to branch/commit/push/PR
without waiting to be asked each time. Commit messages and PR bodies follow the footer
conventions in this repo's Claude Code session guidance (co-author trailer on commits, the
"Generated with Claude Code" line on PR bodies). Use Conventional Commit prefixes
(`fix(scope):`, `feat(scope):`, `test(scope):`, …) — Release Please derives the changelog and
version bumps from them.

## Architecture

### Real-data-or-empty (most important concept)

Almost every server-side data source has the same shape: try the real upstream, return an
**empty result** on any failure or missing config (no mock fallback). Two gates matter:

- **`authConfigured`** (`lib/env.ts`) — true only when the OIDC issuer + client id + secret are
  all set. Drives auth mode: real OIDC vs. local credentials (see Auth & session).
- **Per-service stored secret** — a service only makes a live network call once an API key is
  stored (encrypted) in the DB. No secret → that panel renders a graceful empty state. The
  server never touches the network for unconfigured services.

`lib/env.ts` is the single, typed, **server-only** source of env config. Missing values
degrade gracefully rather than throwing. Nothing in `env` is exposed to the client. Generic
OIDC config lives here too (`oidcProviderId/Name/Icon`, `oidcScopes`, `oidcGroupsClaim`,
`adminEmails`), with the legacy `AUTH_AUTHENTIK_*` names read as a fallback.

### Auth & session

- `auth.ts` — Auth.js v5 config. When `authConfigured`, a **provider-agnostic OIDC** provider is
  registered (`id`/`name`/`scopes`/groups-claim all from env). Otherwise a **Credentials**
  provider authenticates local accounts (password verified via `lib/auth/password.ts`, loaded by
  lazy import so DB code is only loaded at sign-in). Role = membership in `AERIE_ADMIN_GROUP`
  **or** email in `AERIE_ADMIN_EMAILS` → `admin`, else `user`. JWT strategy; role/groups are
  threaded through the `jwt` (from `profile` for OIDC, `user` for credentials) and `session`
  callbacks. The `groups` scope is non-default and may need an IdP scope mapping (see `docs/AUTH.md`).
- `app/login/` — `page.tsx` resolves the auth **mode** server-side (`oidc` | `credentials` |
  `setup`, the last when no local admin exists yet) and renders `components/views/Login.tsx`.
  `actions.ts` has `signInWithPassword` and `createInitialAdmin` (the latter guarded: only when
  `!authConfigured` and no admin exists), plus `signInToDemo`, the one-click sign-in of a demo branch preview
  (preview-only, gated by `lib/auth/demoPreview.ts`). Registry helpers: `getUserByEmail`, `localAdminExists`,
  `createLocalAdmin`.
- `proxy.ts` — route protection (Next.js proxy, formerly middleware; runs on Node.js). Auth is **always** required: redirects
  unauthenticated requests to `/login` (except `/login` + `/api/auth`) and blocks non-admins from
  `/admin` (defence in depth; also re-checked in the page).
- `lib/session.ts` — `getSessionUser()` is the server-side entry point. Always reads the real
  session (OIDC or credentials), best-effort **mirrors** the user into the `users` table, and
  falls back to a guest only if (defensively) no session exists.

**Service visibility** is applied on the server: `getServiceAccess(user)`
(`lib/auth/serviceAccess.ts`) is the check, and `scrubForMember()` drops hidden services and any
trace of them (`lib/data/redact.ts`). Anything new that sends a service's id, host or artwork to a
non-admin has to go through these; neutral tags are in `lib/sourceAlias.ts`.

**Preview as a member**: every `GET` whose answer depends on the person uses `viewerFor(request, user)`
(`lib/auth/previewViewer.ts`; `tests/unit/preview-routes.test.ts` checks it), and the browser builds its address with
`useViewerUrl()`. Nothing that changes data looks at `?as=friend`. Switching draws the page anew (`MobileShell`); what a
module keeps beyond its page is dropped in `components/portal/forgetRead.ts`.

### Data flow: server snapshot → client polling

1. `lib/data/snapshot.ts` — `getSnapshot()` is the **data facade**. It aggregates every
   upstream into one `Snapshot` object. Each section is wrapped in `safe()` and returns an
   **empty array** on failure/missing config, so one dead upstream only degrades its own panel
   (which renders an empty state). Live calls only fire for services that have a stored secret.
2. `app/(portal)/layout.tsx` — server component; fetches `getSessionUser()` + `getSnapshot()`
   in parallel and seeds the client `DataProvider`. `dynamic = "force-dynamic"` (never
   prerendered).
3. `components/portal/DataProvider.tsx` — client; seeded with the server snapshot, then polls
   `/api/snapshot` adaptively — every 3s while a stream is active, 12s when idle (pauses when
   tab hidden). Read it with `useSnapshot((s) => …)`, which redraws only when what it picks changed;
   `useData()` is the whole of it and redraws on every difference. Parts are shared between answers
   (`lib/data/share.ts`): never change one in place, and don't take a new answer for a new object. `useRefresh()`
   forces an immediate refetch after a mutation.
4. `app/api/snapshot/route.ts` — re-runs `getSnapshot()` for the polling feed. Its `ETag` names the finished answer
   for one person, so an unchanged one is a 304; a value that differs on every read (a timestamp) would defeat that.

When adding a new data source: add a client in `lib/integrations/clients.ts`, wire it into
`getSnapshot()` behind a `has(serviceId)` secret check (returning an empty result — never a mock —
when unconfigured), and surface it on the `Snapshot` type. Only data that a page reads belongs there: every open
tab polls it, so what one page needs gets a route of its own.

### Integrations layer (`lib/integrations/`)

- `http.ts` — `fetchJson()`: every upstream call goes through this bounded-timeout (5s),
  `cache: "no-store"` fetch that throws a typed `IntegrationError`. Use it for all upstream
  HTTP so the facade can degrade per-panel.
- `clients.ts` — one normalizing function per upstream (Gatus, Tautulli, Plex (library/butler
  maintenance actions), Jellyfin, Audiobookshelf,
  Overseerr, Sonarr/Radarr (the *arr data client — `arrGet` is typed to these two; Lidarr/Readarr/
  Whisparr ship as launcher presets in `servicePresets.ts` but have no live-data client), Bazarr,
  Listenarr, NZBGet, qBittorrent, Prometheus, Beszel, Loki, plus the read-only **Traefik** and **Authentik** insight clients).
  They **throw** on missing config/errors; the facade catches. Lidarr, Readarr, Whisparr, Prowlarr,
  NZBHydra2, LazyLibrarian, Wizarr and Agregarr have only the connection test and hourly version check (`clients/version.ts`), which also hears a refused key.
  **Read-only service insight (Traefik/Authentik).** `traefikRoutes()` and `authentikApps()` don't
  drive a panel — they correlate to existing services **by host** and ride on each `Service` as
  `route` / `authentik` (with `traefikDiscovered` on the
  `Snapshot`), surfaced read-only in System/Admin. Per-service setup for **every**
  integration is documented under `docs/services/` (see its `README.md` index).
  **Traefik has two interchangeable sources for `traefikRoutes()`** (like the metrics source below):
  the per-instance scrape of each raw Traefik (`/api/http/routers` + `/api/http/services` +
  `/metrics`), **or** the [traefik-dashboard-aggregator](https://github.com/s3ntin3l8/traefik-dashboard-aggregator)
  — one upstream merging every node, read from its `/api/snapshot` (via `traefikRoutesFromAggregator()`).
  Every active service with a `traefik` **or** `traefik-aggregator` logo is a candidate, and each is
  **auto-detected per-source** by probing `/api/snapshot` (`traefikIsAggregator()`, cached 60s): a
  valid merged snapshot → aggregator path, otherwise → raw scrape. The logo is *cosmetic* (it picks a
  dashboard-icon; there is no `traefik-aggregator` icon, so an aggregator usually carries the plain
  `traefik` logo) and never decides the source kind. Both paths emit the same `TraefikRoute[]`, so
  correlation downstream is identical; raw instances and aggregators can coexist. Node health
  (`traefikInstances()` → `Snapshot.traefikInstances`) comes only from sources that probe as
  aggregators. See `docs/services/traefik-aggregator.md`.
  **Prometheus and Beszel are interchangeable sources for `Snapshot.metrics`** (System's server
  figures): `getSnapshot()` resolves an active source from the `metricsSource` deployment setting and
  calls only that one. Beszel's hub is PocketBase, so `beszelMetrics()` authenticates as a **superuser**
  (`/api/collections/_superusers/auth-with-password`) — the stored `apiKey` secret holds `email:password`
  (split on the first `:`), and the JWT is cached in-process per baseUrl (re-auth on 401). `beszelMetrics`
  reads `system_stats` live (uncached; only the token is cached) and converts GiB→bytes and the `b`
  bytes/s network field (not the legacy `ns`/`nr` MiB/s) into the shared `NodeMetrics` shape. Deployment
  settings `metricsSource` + `beszelSystem` (and the existing `prometheusInstance`) persist the UI choices.
- `keyRefusals.ts` — which services answer their stored key with 401 (in memory, the rule is at its top),
  fed by `serviceClient()` and qBittorrent's sign-in, shown to admins as `Service.keyRefused`. Call
  `forgetKeyRefusal()` from any action that saves a service; mark a call to an address that needs no key `keyless`.
- `registry.ts` — bridges DB config ↔ runtime. `getServiceConfigs()`, `getServiceCredentials()`,
  `getServiceSecret()` (decrypts), `isConfigured()`, visibility/groups/members helpers, plus the
  local-account helpers (`getUserByEmail`, `localAdminExists`, `createLocalAdmin`). Readers
  return empty results when the DB is unavailable.

### Persistence (`lib/db/`, Drizzle + libSQL/SQLite)

- `schema.ts` — stores **config only** (services, encrypted secrets, groups, visibility matrix,
  mirrored users, account links, prefs) plus `action_log`, the newest 1000 operations that
  changed another service (written by `runOperation()` in `lib/admin/operations.ts`; wrap new
  such actions in it). Runtime health/stats are read live and **never** stored. Default DB is `file:./data/aerie.db` (gitignored).
- `client.ts` — Drizzle client + `schema` re-export. `bootstrap.ts` — lazy migrate, then apply
  the optional config file, then seed (`ensureDb()`, cached per process). `seed.ts` — seeds only
  the minimal structural defaults (visibility groups, from `defaults.ts`); services and users
  come from the YAML config and the Admin UI, not a mock seed.
- Migrations live in `drizzle/` (generated SQL + meta). Edit `schema.ts`, then `db:generate`.

### Declarative config file (`lib/config/`, optional)

A third config source beside the seeded defaults and the Admin UI: a YAML file (default
`./config/aerie.yaml`, overridable via `AERIE_CONFIG_FILE`) can declare services, visibility
and secrets so a deployment is provisioned without clicking through the UI. `services.ts`
loads + validates it (zod) and resolves `${ENV_VAR}` secret references from `process.env`;
`apply.ts` reconciles it into the DB at bootstrap. It's **gap-fill only** — every insert uses
`onConflictDoNothing`, so existing rows (seeded defaults or UI edits) always win and the apply is
idempotent across reboots. A missing/malformed file degrades gracefully (logs a warning, never
throws). See `config/aerie.example.yaml`.

### Secrets (`lib/crypto.ts`)

Service API keys are encrypted at rest with **AES-256-GCM** keyed by `ENCRYPTION_KEY`
(32-byte hex/base64, or any string stretched via sha256). The key is **required**: `key()` in
`lib/crypto.ts` throws if `ENCRYPTION_KEY` is unset — there is no insecure fallback, so a
misconfigured deployment fails closed rather than encrypting with a weak default.
`encrypt()`/`decrypt()` produce/consume `{iv, authTag, ciphertext}` stored in `service_secrets`.

### Frontend (`app/`, `components/`, `styles/`)

- Route group `app/(portal)/` is the authenticated shell. Pages are thin: each `page.tsx` just
  renders a view from `components/views/` (Discover at `/`, Launcher, Requests, System, Admin, Login).
  Admin has one page and one view (`components/views/admin/*View.tsx`) per part; every page under
  `app/(portal)/admin/` calls `guardAdminPage()` itself.
  Each service has a page, `/admin/services/{id}` (and `new`): `components/views/admin/service/`, form values in
  `lib/admin/serviceForm.ts`, and the text about its connection only in `lib/admin/connection.ts`.
  Plex's page has a second tab, Maintenance (`AdminPlex.tsx`, `?tab=`), once it has a key.
  Real UI logic lives in the views, their folders under `components/` and `components/primitives.tsx`.
- `app/(portal)/library/page.tsx` — the library grid (`components/views/Library.tsx`, parts in `components/library/`),
  fed by `GET /api/library`.
- `app/(portal)/library/numbers/page.tsx` — "Library in numbers" (`components/views/LibraryNumbers.tsx`), counted from
  the library index by `lib/media/libraryNumbers.ts`; "Space" has a route of its own, each part with its own levels.
- Film series (`lib/media/collections.ts`, movies only): the library's `?view=collections` and `/library/collection/{tmdbId}`,
  fed by `/api/library/collections`. One counts with two movies and one of them here; link to its page only then.
- `app/(portal)/library/{movie,series}/[id]` — a title's page (`components/views/TitlePage.tsx`, parts in
  `components/title/`; later features fill `slots.tsx` and read `useTitlePage()`). Link to it with `TitleLink`;
  a series' TVDB id comes from `withSeriesIds()` (`lib/media/seriesIds.ts`).
- `app/(portal)/library/space/page.tsx` — "Free up space" (`components/views/Space.tsx`, `library` write); a tab is
  one line in `components/space/tabs.ts` and one component. Its disks come from `lib/data/spaceDisks.ts`.
- With which accounts a person watches (Admin, People): `lib/admin/watchAccounts.ts` reads and writes `account_links`, by the
  rules of `lib/data/streamOwners.ts` (a link by hand, else Plex by e-mail, never a name; one account, one person).
- On which servers a person can watch, and with which account: `watchServers(user)` (`lib/media/watchAccounts.ts`). Whatever
  shows somebody's own history or titles to watch starts there; only `known` is an account, `unknown` is a failed read.
- "Leaving soon" (`lib/media/leaving.ts`, `components/leaving/`): `library` write marks, `library` read sees it on Discover and the title page, `requests` write also keeps a title ("Please keep"); a kept title needs one more confirmation to remove (`lib/media/protection.ts`).
- A link from a page into an app is an `AppLink` or `useOpenApp()` (`components/portal/`), so the app has a Back
  (`lib/embed/origin.ts`); switching apps calls `forgetOrigin()`. `TitleLink` does the same for a title page's Back.
- `app/(portal)/s/[service]/page.tsx` — embed/launch view for a service (real `<iframe>` via
  Traefik `frame-ancestors` + Authentik forward-auth; see `docs/EMBEDDING.md`).
- Client state: `components/portal/PortalProvider.tsx` (`usePortal()`) holds theme, the admin
  "preview as member" role toggle, the ⌘K command palette, and keyboard nav (`g` then `h/l/r/d/s/a`).
  The shell is one tree for desktop and phone (`components/mobile/MobileShell.tsx`); sections and the
  levels they need live in `lib/nav.ts`, and a new section page calls `guardPage()` (`lib/auth/pageGuard.ts`). `DataProvider` holds live data. Keyboard shortcuts are suppressed while a modal
  is open (`modalOpen`).
- Mutations are **server actions**: `app/(portal)/admin/actions.ts` (`setServiceSecret`,
  `setVisibility`, `upsertService`, `deleteService` — all `requireAdmin()`-guarded, call
  `revalidatePath`) and `app/(portal)/actions.ts` (`signOutAction`). After a mutation, call
  `useRefresh()` client-side to pull a fresh snapshot.
- Background check: `instrumentation.ts` starts `lib/background/` (every 60 s, one process only). A job is
  `{name, run(signal)}`, listed in `lib/background/jobs.ts`, keeps what it reported in `jobState(name, signal)` and
  sends through its `once()` (record first, then send). Request messages:
  `requests.ts` with `requestNews/` (compare, recipients, texts, new episodes). Followed series: `lib/follows/`
  (the button is `components/title/FollowButton.tsx`, the list `/following`).
- Dismissed problems (`lib/dismissals.ts`): per person, in `preferences.dismissedProblems`, remembered by `Problem.key`, so a
  key must stay the same while the problem lasts. `useSystemProblems()` leaves them out of `problems` (`all` is the real
  state); the job `dismissals` forgets one that is over. Change the list only through `lib/data/dismissals.ts`.
- Web push: `notify({ userIds, kind, title, body, url })` in `lib/notifications/send.ts` (it re-checks
  levels; `url` is a path inside Aerie). Devices are managed on `/notifications`; `public/sw.js` shows and
  opens them. `AERIE_PUSH_OFF=1` (set by the demo) sends nothing.
- Without a connection: `public/sw.js` stores only build assets, icons and `public/offline.html` (never `/api/*`,
  pages or RSC; nothing in `next dev`). The last known state is one localStorage entry (`lib/offline/store.ts`,
  repeated in `offline.html`, whose inline script is allowed by hash in `lib/offline/offlinePage.ts`). Anything
  personal you keep in the browser needs an `aerie.` key, so sign-out deletes it. A button that changes something
  and has none of the classes in `lib/offline/guard.ts` needs `data-changes` (inputs and selects that save always do).
- `app/api/artwork/route.ts` — server-side cover-art proxy; resolves upstream image URLs with
  stored credentials (never exposed to the client) and streams bytes back. Used by `PosterTile`.
- Styling is a **CSS token system** in `styles/` (`colors_and_type.css`, `components.css`,
  `fonts.css`), ported verbatim from the design. Components reuse these tokens/classes rather
  than ad-hoc styles — preserve dimensions/colors/tokens when porting from the design.
- A button whose action is running is a `BusyButton` (`components/BusyButton.tsx`, or `Btn busy`), not `disabled`
  with another label: it keeps focus and label, and `styles/components.css` draws the spinner.
- Motion: durations and curves are tokens (`--dur-*`, `--ease-*`), keyframes live only in `styles/motion.css`. While
  something loads, put `Skeleton` shapes in a `Loading` (`components/Skeleton.tsx`); `usePresence()` keeps something
  in the page while it leaves. A dialog needs nothing: `ModalShell` and `useDialogFocus()` call `useOverlay()`, which gives the focus
  back and shows a picture of the dialog leaving (`styles/overlays.css`), also when its caller just stops rendering it.
  Tests run with reduced motion; `withMotion()` (`tests/motion.ts`) turns motion on.
  Within a page: a bar whose choice slides holds a `SlideMark`; a list whose rows can leave takes the ref of `useListMotion()`;
  a part that opens sits in `Unfold`; a progress fill moves with `transform`; hover and the page fade are in `styles/hover.css`
  and `usePageFade()`.
- The pressed look lives only in `styles/press.css`. A new `cursor: pointer` needs one there
  (`tests/unit/press-rules.test.ts` fails otherwise); a button, link or summary has the tint already.

### Domain types

`lib/types.ts` is the shared domain vocabulary (`Service`, `NowPlaying`, `MediaRequest`,
`User`, `Category`, `ServiceStatus`, etc.). Reuse these; the data facade conforms to them.

## Conventions

- **`import "server-only"`** sits at the top of every server-only module (`env`, `crypto`,
  `session`, the whole `lib/integrations` and `lib/db` layers, the data facade). Keep this when
  adding server modules; never import them into client components.
- Import alias is `@/*` → repo root (e.g. `@/lib/env`, `@/components/views/Discover`).
- The locked design defaults (dark theme, command layout, stripe tiles,
  heartbeat status viz) are intentional — the design-time "Tweaks" panel was dropped.
  The `drizzle/` dir is eslint-ignored.
- `react-hooks/set-state-in-effect` is intentionally a **warning**, not an error, for idiomatic
  mount-time effects (localStorage restore, interval ticks). Don't fight it.

## Deployment

Standalone `Dockerfile` + `docker-compose.yml` behind Traefik. CI pushes `:edge` images to `ghcr.io/s3ntin3l8/aerie` on every main push; cutting a release (`release-please.yml`) pushes `:X.Y.Z`, `:X.Y` and `:latest`. Production setup:
`cp .env.example .env` (OIDC creds **or** leave them blank for the first-run local-admin setup;
`AUTH_SECRET`, `ENCRYPTION_KEY`) → `db:migrate` (or rely on runtime bootstrap) → sign in (OIDC or
create the local admin at `/login`) → add services and enter each API key in **Admin → Services**
to light up live data → `docker compose up -d`. Auth details are in `docs/AUTH.md`; embedding/
forward-auth middleware in `docs/EMBEDDING.md`.

### Testing changes against the live deployment (this host)

Deployment runs the **published edge image** from GHCR, not a local build: every push to `main`
triggers CI's `docker-publish` job, which builds and pushes `ghcr.io/s3ntin3l8/aerie:edge`. The
local (gitignored) `docker-compose.override.yml` pins `image: ghcr.io/s3ntin3l8/aerie:edge`, so
deploying a merged change is just pulling the fresh image once CI is green:

```bash
docker compose pull      # fetch the latest :edge image CI built from main
docker compose up -d     # recreate the container on the new image
```

To test **working-tree** changes *before* merging, uncomment `build: .` in the override (it takes
precedence over `image:`) and build locally instead: `docker compose build && docker compose up -d`.

Then open **https://media.example.com/** to verify (the running container is `dashboard-aerie-1`).
The portal is behind **Authentik SSO**, so the agent can't drive the authenticated UI headlessly —
sign in in the browser first, then Chrome MCP can interact. The LAN dev server on `:3939`
hot-reloads the working tree but its OIDC callback isn't registered, which is why a Docker image
(pulled edge or a local build) is the way to test auth'd pages.

## File size

No tracked source file (tests included) may exceed 1200 code lines (blank and comment-only lines excluded). The shared [`filelength`](https://github.com/s3ntin3l8/filelength) tool enforces it as a ratchet in the `File length` CI job: a file already over the limit is recorded in `.filelength-baseline.json` at its current size and may only shrink, and a baseline entry is never raised. New code goes in a sibling file instead of growing a large one. The check is CI-only (no Husky hook): `filelength` is a Go binary the workflow downloads. `drizzle/` is excluded (`.filelength.json`).
