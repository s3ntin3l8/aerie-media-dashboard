# Requests — Overseerr / Jellyseerr

AERIE integrates with **Overseerr** (or the API-compatible **Jellyseerr**) to power the Requests
view and the discover feeds: browse/search media, submit requests, and (with `approvals` write) approve/decline.

## What AERIE surfaces

- **Requests** — your own, with where each one stands, and for people with `approvals` read the inbox of
  everyone's waiting requests.
- **Discover** — trending, popular movies/TV, and the user watchlist (Overseerr → TMDB,
  cached ~1h).
- **Issues** — the number of open Overseerr issues, next to Requests in the navigation.
- **Per-user quotas** — movie/TV request quotas shown and editable in Admin → People.
- **Version** — surfaced as the service version badge.

## Setup

1. **Admin → Services → Add service** — type `Overseerr` (or `Jellyseerr`); the preset fills the
   category/icon.
2. Set **Host** to the Overseerr address.
3. Paste the **API key** (Overseerr → Settings → General → API Key), stored encrypted and sent as
   `X-Api-Key`.

Both read and **write** operations are supported when configured: member discover→confirm→submit
(`overseerrCreateRequest`) and approve/decline (`overseerrReview`) — all server-side via stored
credentials.

## The approval inbox

A decline needs a reason. Aerie keeps it (Overseerr has no field for it) and shows it to the person who
asked, without saying who decided. A request decided directly in Overseerr has no reason in Aerie.

Each waiting request shows extras when they can be read, and leaves them out otherwise:

- **Expected size in 4K** — movies: the average 4K file in Radarr. Series: the average episode of the
  Sonarr series on a 4K quality profile, times the episodes asked for. Needs at least three to compare with.
- **Free space** — the roomiest Radarr/Sonarr root folder.
- **Limit used** — the person's Overseerr quota, when they have one.

## Who a request belongs to

Aerie creates each request **as the requester's own Overseerr account** (the `X-API-User` header), so
it follows that person's own approval rights and limits: it waits for approval unless they may
auto-approve.

- The account is the one linked to the Aerie user, otherwise the one with the same e-mail address.
- A member without a matching account can't request, and is told to ask the administrator. If the
  account can't be looked up, nothing is created and they are asked to try again.
- An Aerie admin without a matching account can still request; that request is made with the bare API
  key, which Overseerr treats as its first administrator.
- A quality chosen in Aerie may be ignored for people without the **advanced request** permission
  (Seerr does this).
- Approving, declining, editing and cancelling use the API key; Aerie checks ownership itself.
- A newly added Overseerr user can take a few minutes to be recognised (the user list is cached).

## Notes

- **CSRF:** Overseerr mutations fail with *"invalid csrf token"* when **CSRF Protection** is ON and
  the API key isn't exempt. Turn CSRF Protection **off** in Overseerr → Settings → Network (the API
  key is the auth) if requests/reviews 403.
- Jellyseerr uses the same API surface; AERIE treats it as Overseerr-compatible.
- No request data shows until the API key is stored (real-data-or-empty).

## Problem reports

"Something's wrong" (title pages, ready requests and your own stream on Discover) creates an Overseerr
issue as the person's own request account (`X-API-User`). That account needs Overseerr's **Report
Issues** permission; without it Overseerr refuses and Aerie says so. People without a linked account
are told so and nothing is sent. Each person sees only their own reports and the answers, under
**Requests**. Answering and closing is done in Overseerr for now.
