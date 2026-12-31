# Download clients — NZBGet & qBittorrent

AERIE shows download-client activity (queue + transfer stats) in the Download Client widget. Both
clients authenticate with a **`username:password` credential pair** packed into the single secret
field (split on the first `:`), matching the convention used elsewhere (e.g. Beszel's
`email:password`). Enter it as `username:password` in **Admin → Services** — the field hints the
format.

| Service | Surfaces | Secret |
|---|---|---|
| **NZBGet** | global rate / remaining / paused; queue (Usenet) | `username:password` — **optional** (auth can be disabled) |
| **qBittorrent** | global transfer stats (dl/up speed, counts); torrent list | `username:password` — **required** |

## NZBGet

- Auth is **optional** — NZBGet can run with control access disabled. If so, leave the secret blank;
  AERIE still reads it (gated on the service being **active**, not on a stored secret). With auth on,
  store `username:password` (sent as HTTP Basic).
- Status (`nzbgetStatus`) is read whenever NZBGet is configured so the widget can show client stats
  even when it isn't the active queue source.

## qBittorrent

- Store `controluser:controlpass` (qBittorrent → Options → Web UI). **Required** — AERIE logs in
  (`/api/v2/auth/login`) to get a session cookie, then reads transfer info and the torrent list.
- The torrent list only fires when qBittorrent is the active **queue source**; global stats fire
  whenever it's configured.

## Pause and resume

The **Downloads** page matches Radarr's and Sonarr's downloads to these clients (the torrent hash,
or NZBGet's `drone` parameter, else the NZBID). A matched download shows its speed and can be paused
and resumed by anyone with `downloads` write; qBittorrent 4 and 5 both work. A client that doesn't
answer within 2 seconds is left alone for 30, and the queue stays complete without speed and pause.

A matched download's progress and time left also come from the client, here and on the title page:
Radarr and Sonarr refresh theirs only about once a minute. Without the client's answer, theirs show.

## Queue source

Sonarr/Radarr/Listenarr ("arr"), NZBGet, and qBittorrent all surface queue progress, but only one
fills the Download Queue panel at a time — chosen by the `queueSource` deployment setting (auto-falls
back to whichever is configured). The *arr companions are documented in
[`arr-suite.md`](arr-suite.md).

## Notes

- A malformed pair (no `:`) is caught by inline validation on the service’s page before you can test.
- Credentials are encrypted at rest (AES-256-GCM) and never sent to the browser.

## Slower downloads while someone watches

**Admin → Services → Download speed** (off by default). While a Plex (Tautulli) or Jellyfin
stream over the internet has run for a minute, Aerie turns on qBittorrent's alternative speed
limits (set them in qBittorrent under Options → Speed) and sets NZBGet's limit to the value you
enter, in KB per second. Both are removed 5 minutes after the last such stream; NZBGet gets its
previous limit back. If the streams can't be read for 15 minutes, the limits are removed too.

A limit you change by hand while Aerie has it on stays as you set it, and Aerie leaves that
client alone until nobody has watched from outside for 5 minutes. A stricter limit that is
already there is never raised. Audiobookshelf listeners don't count, as it doesn't say where they
are. The job runs with the background check, so `AERIE_PUSH_OFF=1` switches this off too.
