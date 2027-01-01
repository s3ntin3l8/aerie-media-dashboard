<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./docs/assets/aerie-logo-dark.svg">
    <img alt="AERIE" src="./docs/assets/aerie-logo-light.svg" width="300">
  </picture>
</p>

<p align="center"><em>Media Command Center — every service, one vantage point.</em></p>

<p align="center">
  <a href="https://github.com/s3ntin3l8/media-dashboard/actions/workflows/ci.yml"><img src="https://github.com/s3ntin3l8/media-dashboard/actions/workflows/ci.yml/badge.svg" alt="CI"></a>
  <a href="./LICENSE"><img src="https://img.shields.io/badge/License-AGPL--3.0-informational.svg" alt="License: AGPL-3.0"></a>
</p>

<p align="center">
  <img alt="AERIE start page (dark)" src="./docs/screenshots/discover-dark-desktop.png" width="49%">
  <img alt="AERIE start page (light)" src="./docs/screenshots/discover-light-desktop.png" width="49%">
</p>
<p align="center"><sub>Captured from the scripted demo with fictional titles; see <a href="#demo-and-screenshots">Demo and screenshots</a>.</sub></p>

A private media portal for self-hosted services (Plex, Jellyfin, Overseerr, the *arr suite,
Tautulli/Jellystat, Gatus, Prometheus, Beszel), exposed behind Traefik and authenticated via **any
OIDC provider** (or a local admin account when OIDC is off). One vantage point to reach
every service, see unified media stats, manage per-user requests, and watch uptime.

Built with **Next.js (App Router, TypeScript)**.

## Status

| Area | State |
|---|---|
| Frontend | Dark/light, ⌘K palette, keyboard nav, admin/member preview, responsive |
| Auth | Auth.js v5; any OIDC provider or local credentials; role from `groups` claim or `AERIE_ADMIN_EMAILS`; route protection |
| Persistence | SQLite + Drizzle (services, secrets, groups, visibility, users, links, prefs); migrations + seed |
| Secrets | AES-256-GCM at rest (`ENCRYPTION_KEY`) |
| Integrations | Gatus, Tautulli, Jellyfin, Audiobookshelf, Overseerr, Sonarr/Radarr, Prowlarr, Bazarr, NZBHydra2, Listenarr, NZBGet, qBittorrent, Wizarr, Agregarr, Prometheus, Beszel clients; real-data-or-empty per panel |
| Service insight | Read-only **Traefik** (route health, "behind SSO", TLS-cert expiry + discovered-router add) and **Authentik** (per-app group access) correlated by host — see `docs/services/` |
| Live data | `/api/snapshot` polled by the client; now-playing/status stay fresh, incl. a live now-playing chip in the top bar while an app is open |
| Cover art | Tautulli/Jellyfin/ABS proxy (`/api/artwork`) with placeholder fallback |
| Embedding | Real `<iframe>` + Traefik `frame-ancestors` middleware + OIDC forward-auth (`docs/EMBEDDING.md`) |
| Admin | Add/edit/remove **service page** (wired to `upsertService`/`setServiceSecret`/`deleteService`), persisted visibility matrix |
| Requests | **request dialog** (seasons and limits, checked on the server) + **approval inbox** (approve, or decline with a reason); real Overseerr search/create/review when configured |
| Deploy | Standalone Dockerfile + `docker-compose.yml` behind Traefik (`docker-compose.traefik.example.yml` is the security-reviewed internet-facing reference); `.env.example` |

## Configure for production

1. `cp .env.example .env` and fill in OIDC provider creds (or leave `OIDC_*` unset for
   local-admin mode), `AUTH_SECRET`, `ENCRYPTION_KEY`.
2. `npm run db:migrate && npm run db:seed` (or let the runtime bootstrap do it).
3. Enter each service's API key in **Admin → Services** (stored encrypted) to light up live
   data; services without a key show an empty state until configured. Per-service setup
   (credential format, what each surfaces) is documented in [`docs/services/`](docs/services/README.md).
4. Deploy with `docker compose up -d` behind Traefik; apply the embed + forward-auth
   middlewares to embeddable services (see `docs/EMBEDDING.md`). For an internet-facing
   deployment, follow [`docker-compose.traefik.example.yml`](docker-compose.traefik.example.yml)
   — the security-reviewed reference topology (proxy-network-only, HTTPS + HSTS, OIDC,
   X-Forwarded-For hygiene).

### Host metrics: Prometheus or Beszel

The **System** page (`/system`) renders host metric cards (CPU, memory, network, disk, load,
uptime, filesystems). Two interchangeable sources can fill them:

- **Prometheus** — `apiKey` optional (only for bearer auth); a node/instance picker scopes the query.
- **Beszel** — its hub is PocketBase, so it needs credentials. Set the `beszel` service's **API key to
  `email:password`** (packed; split on the first `:`) for a Beszel **superuser** — that reads every
  monitored system without per-system sharing, matching the Homepage widget convention. Create one with
  `docker exec beszel /beszel superuser upsert you@example.com 'your-password'`. A system picker chooses
  which host to display.

When **both** are configured, a **Prometheus ⇄ Beszel toggle** appears in the section header (default
Prometheus). The active source and selected system/instance persist as deployment settings
(`metricsSource`, `beszelSystem`, `prometheusInstance`).

## Develop

```bash
npm install
npm run dev      # http://localhost:3001
npm run build    # production build + typecheck + lint
npm run start    # serve the production build
```

## Demo and screenshots

`make screenshots` regenerates the images in `docs/screenshots/` (and the copies the web app manifest
lists in `public/pwa/screenshots/`) from a fully scripted, throwaway demo, rendered in the pinned
[visual-kit](https://github.com/s3ntin3l8/visual-kit) image (Docker). Aerie shows live upstream data or an
empty state, with no mock fallback, so the demo boots a fake upstream (`scripts/demo/upstream.mjs`) that
stands in for Tautulli, Overseerr, Sonarr, Radarr, Gatus, Prometheus and NZBGet and serves a fictional
catalogue (`scripts/demo/catalog.mjs`) with generated poster art. A scratch SQLite database is provisioned
from a generated `aerie.yaml`, `next dev` runs against both on dedicated loopback ports, a throwaway admin is
created through the first-run setup form, and everything is torn down afterwards. The scenes, viewports and
what each waits for are in `visual/scenes.json` and `visual/hooks.mjs`.

| Command                              | What it does                                                                                            |
| ------------------------------------ | ------------------------------------------------------------------------------------------------------- |
| `make demo`                          | The demo instance, left running, with the admin already created. Prints `DEMO_READY url=<url>` once it is up and its request titles are loaded; the throwaway login is in a private file in the scratch dir. |
| `make screenshots`                   | README images: `docs/screenshots/<scene>-<light\|dark>-<desktop\|mobile>.png`, plus the manifest copies. |
| `make screenshots-landing OUT=…`     | 3200x2000 and 1170x2532 dark stills plus the live-dashboard loop (webm/mp4/poster) for a project page.   |
| `make screenshots-audit AUDIT=…`     | Audit evidence (phone, tablet, desktop, dark and light, with axe) into `docs/audit/assets/`.             |
| `make visual-check ROUTES=/streams`  | Before/after of the routes a change touches against the merge base; `REPEAT=2` also checks the head is deterministic. |

`DEMO_NOW` (an ISO instant, set to the scenes' `clock` by `visual/scenes.json`) fixes the clock: the Next
server (`scripts/demo/freeze-time.mjs`; its greeting is server-rendered) and the fake upstream both start at
it, so "Good morning" and every age, queue and uptime read the same on any day. The upstream stays frozen for
the stills and runs from `DEMO_NOW` for the loop (`POST /__clock/<mode>`, driven from `visual/host-hooks.sh`).

One-time setup for the browser the demo signs in with: `npx playwright install chromium`. On a slow or heavily
loaded host, raise `DEMO_HEALTH_TIMEOUT_MS` (default `90000`), the time each readiness probe may take. It also
bounds the request-title warm-up, so the worst-case startup is about `2 x DEMO_HEALTH_TIMEOUT_MS + 3 minutes`;
if you raise it above `300000`, raise `startTimeoutSec` in `visual/scenes.json` to match.
`DEMO_WEB_PORT` (default `3930`) and `DEMO_UPSTREAM_PORT` (default `3931`) move the ports.

### Preview mode

`PORT=4000 node scripts/demo/instance.mjs --preview` runs the same demo as a branch preview; `.crs/dock.json`
offers it to [Mullion](https://github.com/s3ntin3l8/mullion-session-manager) as the **Demo** control. It differs
from `make demo` in these ways:

- The web server listens on `127.0.0.1:$PORT` (without `PORT` it stops) and the fake upstream takes a free port.
  Each port has its own Next build directory (`.next/demo-<port>`, deleted on stop), so several previews run side
  by side, also in one checkout.
- It has a second account, **friend** (`friend@aerie.invalid`): a member who is not an admin and counts as the
  group `friends` (the `fallbackGroup` setting), so you see what a friend really gets. "Preview as member" on the
  admin account only changes the display.
- The login page has **Continue as admin** and **Continue as friend** buttons above the form: one click
  signs in. Both throwaway logins are also printed below the `DEMO_READY` line.
- It can be opened through a proxy under another host name: the dev server's origin checks
  (`allowedDevOrigins`, server actions) accept any dotted host name. This applies to `next dev` in preview mode
  only, never to a build.
- The embedded apps (Sonarr, Radarr) frame the fake upstream on `127.0.0.1`, so their frames stay empty when the
  browser is on another machine.

The worktree needs its dependencies (`npm ci`) and the browser above.

`make demo` follows the audit skill's demo contract (one foreground command, scratch everything, loopback only,
no manual login, a ready line, clean teardown on SIGINT/SIGTERM). The demo writes the signed-in session to
`.demo/storage-state.json` (gitignored; `$DEMO_STORAGE_STATE` moves it) and removes it on stop;
`visual/host-hooks.sh` hands it to the capture. The dashboard icons load from `cdn.jsdelivr.net` (the app's
own choice); `visual/hooks.mjs` answers that host with neutral tiles, so the capture needs no internet.

**Isolation is enforced, not assumed** (`scripts/demo/env.mjs`, tested in
`tests/unit/demo-env.test.ts`): the demo process gets a clean environment with nothing inherited
except `PATH`/locale, all state lives in one temp directory that is deleted afterwards, Next.js is
told to skip its `.env*` files (so a real `.env` is never read), both ports must be free, and the
guard refuses to start if any database, path, secret or service URL points outside the scratch
directory or off loopback.

## Layout

```
app/
  (portal)/            authenticated shell (rail + ⌘K palette)
    page.tsx           Discover, the start page (dashboard/ holds the admins' widget dashboard)
    system/            what needs attention, services and server
    s/[service]/       embed / launch service view
    requests/  status/  admin/     (status/ holds the simple status)
  login/               OIDC handoff or local-admin sign-in
components/
  primitives.tsx       Icon, Btn, Pill, Heartbeat, Sparkline, PosterTile, …
  panels.tsx           NowPlaying, ServiceTiles, CentralServices, Status, …
  portal/              PortalProvider (theme/role/palette), Rail, CommandPalette
  views/               Discover, Home (the dashboard), Launcher, Requests, System, Admin, Login, shared
lib/
  types.ts             domain types
  categories.ts        static service category taxonomy
styles/                colors_and_type.css · components.css · motion.css · fonts.css + fonts
```

## Contributing / quality gates

Four gates must pass before merging: `lint`, `typecheck`, `test`, and `build`. CI runs them on every push and PR to `main`; the pre-push Husky hook runs them locally.

```bash
npm install               # installs hooks via the prepare script
npm run lint
npm run typecheck
npm run test
npm run build
```

See [`CONTRIBUTING.md`](CONTRIBUTING.md) for the full workflow, testing patterns, and migration guide.

## Security

Report vulnerabilities privately — see [`SECURITY.md`](SECURITY.md).

## Operations

Backup/restore, `ENCRYPTION_KEY` rotation, deployment update, health check, and full env-var reference: [`docs/OPERATIONS.md`](docs/OPERATIONS.md).

## License

Copyright (C) 2026 Björn Hansen

This program is free software: you can redistribute it and/or modify it under
the terms of the GNU Affero General Public License as published by the Free
Software Foundation, either version 3 of the License, or (at your option) any
later version. See [LICENSE](LICENSE).
