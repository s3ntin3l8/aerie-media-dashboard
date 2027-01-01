# Contributing

## Getting started

```bash
git clone https://github.com/s3ntin3l8/aerie-media-dashboard
cd aerie-media-dashboard
npm install          # also installs Husky pre-commit/pre-push hooks
cp .env.example .env # fill in AUTH_SECRET + ENCRYPTION_KEY at minimum
npm run dev          # dev server at http://localhost:3001
```

After using a new icon, run `npm run icons` (needs [uv](https://docs.astral.sh/uv/)) and commit `styles/fonts/icons.woff2` and `lib/icons/names.json`.

No database setup is required for development — `lib/db/bootstrap.ts` lazily migrates and seeds on first use. The dev server runs without OIDC (local-credentials mode); create the first admin on the `/login` setup screen.

## Quality gates

All four must pass before a PR can merge. CI runs them on every push and PR to `main`; the pre-push Husky hook runs them locally before `git push`.

| Gate | Command | What it checks |
|---|---|---|
| Lint | `npm run lint` | ESLint (no errors; warnings allowed) |
| Typecheck | `npm run typecheck` | `tsc --noEmit` (strict) |
| Tests | `npm run test` | Vitest unit + component tests |
| Build | `npm run build` | Next.js production build |

CI uses `npm run test:coverage` (Vitest + v8 coverage) and uploads to [Codecov](https://codecov.io). Two Codecov gates enforce:
- **project**: overall coverage must not drop more than 1%.
- **patch**: lines you changed must be covered.

Every PR that touches `app/**`, `components/**`, or `lib/**` must ship with tests for the new/changed lines. Write tests that assert behavior, not coverage-padding renders. See the "Testing" section below.

## Secret scanning

CI runs [detect-secrets](https://github.com/Yelp/detect-secrets) in strict mode against `.secrets.baseline` (`tests/` is excluded: fake fixtures only). To catch a hit before CI does, install it once — `pip install detect-secrets==1.5.0` (the version CI pins) — and the pre-commit hook scans your staged files with the same baseline. Without it installed the hook just prints a notice and CI stays the gate.

For a false positive (a type name, a demo key), put `// pragma: allowlist secret` (`#` in YAML) on that line rather than baselining it: baselined entries are tracked by line number, so unrelated edits would keep rewriting the baseline.

## Workflow

```
feature branch → quality gates → commit → push → PR → squash merge to main
```

- **Never commit straight to `main`** — open a PR for every change.
- Use **Conventional Commit** prefixes in all commit messages — Release Please derives the `CHANGELOG.md` and version bumps from them:
  - `fix(scope): …` — patch bump
  - `feat(scope): …` — minor bump
  - `chore(scope):`, `test(scope):`, `docs(scope):`, `refactor(scope):` — no bump

## Testing

Tests live in `tests/unit/` (Vitest, Node environment) and `tests/components/` (Vitest, jsdom). The vitest config defines two projects: `server` (Node) for unit tests and `browser` (jsdom) for component tests.

Key patterns:
- Server-only modules (`lib/db`, `lib/integrations`, `lib/env`, `lib/session`) import `"server-only"`, which jsdom cannot resolve. Component tests that transitively pull these in must `vi.mock` them — grep the existing `tests/components/*.test.tsx` files for the pattern.
- Integration client tests mock `@/lib/integrations/http` (the `fetchJson` function) — see `tests/unit/clientsMocks.ts`.
- In-process auth caches (`lib/integrations/tokenCache`) persist across tests keyed by base URL — use distinct base URLs per test or call `clearCache()` in `beforeEach`.
- Use `vi.hoisted()` when a `vi.mock` factory needs to reference a `vi.fn()` declared in the same file.

Run coverage locally and inspect which changed lines are uncovered before pushing:

```bash
npm run test:coverage   # generates coverage/coverage-summary.json and coverage/lcov.info
```

## Screenshots

Images are never taken by hand. `make screenshots` (README set and the web app manifest copies) and
`make screenshots-landing OUT=<dir>` (landing-page stills and loop) render the scenes in `visual/scenes.json`
against an isolated throwaway instance in the pinned [visual-kit](https://github.com/s3ntin3l8/visual-kit)
image; see "Demo and screenshots" in the README. If you add or change a view or an upstream client, extend
`scripts/demo/upstream.mjs` so its panel is populated in the demo; `tests/unit/demo-upstream.test.ts`
runs the real clients against the fake and fails when the two drift apart.
Demo titles and people live in `scripts/demo/catalog.mjs`, the same invented ones as in `docs/mockups/`. A new title
needs a drawn cover in `scripts/demo/artwork.mjs`; the test fails without one.

**Look at every UI change before calling it done.** Run `make visual-check ROUTES=<the routes you touched>`
(Docker; routes are scene names or paths from `visual/scenes.json`): it renders the merge base and your working
tree and writes `visual/.out/check/report/` (`index.html` side by side, `summary.md`). Read the changed shots and
the deltas (axe, console errors, overflow, unnamed controls): a diff is intended, a regression, or flake (then fix
the demo or mask it, never raise the threshold). The PR description gets a **Visual check** section: routes, what
changed and why, axe delta. A new route or state needs a scene in `visual/scenes.json`. After changing the demo or a
scene, run `make visual-check REPEAT=2`: it must report no determinism failure. The same check runs on UI PRs in
CI (advisory) and posts a comment with the changed shots; there are no committed baselines, so review a PR's
visual change in that comment, not in the Files tab. **Every PR or issue that can change code carries a
`visual-expect` marker** (below), naming the scenes it should move, or `none`. A PR's CI check renders only those
scenes plus the `smoke-routes` of `.github/workflows/visual.yml`. It renders everything when there is no marker (PR
body, else the closing issue), when a name is not a `check`-tagged scene of `visual/scenes.json`, or when the PR
changes the render harness, or comes from a fork. Pushes to `main` always render everything. The check, and so
the marker, only applies to pull requests touching the `paths:` of that workflow.
A weekly job refreshes the README and manifest screenshots in
one pull request (`bot/refresh-visuals`); to run it now, comment `/refresh-screenshots` on any pull request, at the
very start of the comment (write access needed). A bump of the visual-kit image renders both sides of the check with the
new browser and fonts, so its PR shows no change by construction: a shift it causes appears in that refresh PR. Put
`<!-- visual-expect: scene-a, scene-b -->` (scene names from `visual/scenes.json`) in the PR description or the issue
it closes: the CI comment then sorts changed scenes into expected, unexpected and expected-but-unchanged, and an
unexpected change needs a reason or a fix. Every push to `main` renders that commit as the base and caches it, so a
PR whose merge base is cached renders only its own side. That run also checks the commit against its parent: a changed scene that the merged PR neither showed in its visual check nor declared in `visual-expect` is drift, flagged by a red `drift` check on the commit and a comment on the PR. Every report from a branch in this repository is published on its GitHub Pages site (`pr-<n>/`, `main/`), and the PR comment shows the changed shots with a link to it. `make demo` is what visual-kit starts: keep its `DEMO_READY` line and the session
file it writes for `$DEMO_STORAGE_STATE` working when you change `scripts/demo/instance.mjs`.

## Architecture notes

See [`CLAUDE.md`](CLAUDE.md) for the full architecture reference (data flow, auth model, persistence, integrations layer, deployment). Highlights:

- **Real-data-or-empty** — panels show live upstream data or a graceful empty state; no mock fallback.
- **Auth always required** — OIDC or local credentials; no anonymous access except `/login`, `/api/auth`, `/api/health`, and brand assets.
- **`lib/env.ts`** is the single server-only env source. Never read `process.env` directly in client components.
- **Server actions** in `app/(portal)/admin/actions.ts` are all `requireAdmin()`-guarded. Keep it that way.
- **Secrets** (service API keys) are AES-256-GCM encrypted at rest via `lib/crypto.ts`; they never reach the client.
- **Member snapshot scrubbing** (`lib/data/scrub.ts`) uses an allowlist — new `Snapshot`/`Service` fields are hidden by default. Add them deliberately.

## Migrations

Edit `lib/db/schema.ts`, then:

```bash
npm run db:generate   # drizzle-kit generate → new SQL migration in drizzle/
npm run db:migrate    # apply locally
```

The app self-bootstraps on first start (`lib/db/bootstrap.ts` → `ensureDb()`), so migrations run automatically in production too.
