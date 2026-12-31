# Plex — maintenance actions (admin-only)

Plex is otherwise **monitor-only** in AERIE (panel data comes via Tautulli — see
[media-servers.md](media-servers.md)). The **Maintenance** tab of Plex's page
(`/admin/services/plex`) is the one place that talks to Plex's own API to *trigger* work: library scans, metadata refresh, analyze,
trash/bundle/database housekeeping, and the scheduled **butler** tasks (including intro/credit
marker generation where the server has Plex Pass).

The page has two tabs, **Maintenance** and **Settings** (`?tab=maintenance`, `?tab=settings`), once a
Plex token is stored; without one it shows the settings only. The page and every action are
admin-guarded. It applies to the service with the id `plex`.

## The token must be the server **owner's** `X-Plex-Token`

Maintenance actions are owner-only — a managed/home/shared token returns **401**. Store the owner
token as the Plex **API key** in **Admin → Services → Plex** (encrypted at rest, AES-256-GCM,
never sent to the browser). To obtain it:

- In Plex Web, open any item → **⋯ → Get Info → View XML**, and copy the `X-Plex-Token=…` value
  from the URL, **or**
- read the `PlexOnlineToken` attribute from the server's `Preferences.xml`
  (Linux: `…/Plex Media Server/Preferences.xml`).

See Plex's article *"Finding an authentication token / X-Plex-Token"* for the canonical steps.

## What the tab does

- **Libraries** — per library, its kind and last scan (or "Scanning now"): **Scan**
  (`GET /library/sections/{id}/refresh`), **Refresh details** (`…?force=1`), **Analyze**
  (`PUT …/analyze`), **Empty trash** (`PUT …/emptyTrash`). On a phone the last three are in a menu.
- **Clean up** — **Clean bundles** (`PUT /library/clean/bundles?async=1`), **Optimize the database**
  (`PUT /library/optimize?async=1`), **Empty all trash** (each library in turn).
- **Asks first** — only the two that empty trash: titles whose files Plex can’t find at that moment,
  for example because a disk is offline, are removed from Plex.
- **Plex does these by itself** — listed live from `GET /butler`, with how often Plex runs each;
  **Run now** posts `POST /butler/{name}`. Intro/credit detection, deep analysis and loudness tasks
  **require Plex Pass** and only appear when the server supports them — AERIE never hardcodes task names.

Actions are **fire-and-forget**: Plex returns `200` with an empty body and works asynchronously, so
Aerie reports "started" (not "done"). While a library is being scanned, the tab re-reads every 10 s.

> Tip: set the Plex **internal URL** to a LAN address (e.g. `http://host:32400`) so these calls
> bypass the public proxy — see [`../EMBEDDING.md`](../EMBEDDING.md).
