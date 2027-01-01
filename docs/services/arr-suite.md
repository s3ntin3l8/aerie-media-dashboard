# The *arr suite & automation companions

The "automation" category covers the *arr media managers and their companions. They share a common
shape: an **API key** (most send it as the `X-Api-Key` header), data in AERIE that is read-only unless noted below, and a
graceful empty state until the key is stored in **Admin → Services**.

| Service | What the stored key is used for |
|---|---|
| **Sonarr / Radarr** | the Downloads page (queue and imports), upcoming titles, the library and title pages, disk space, health warnings |
| **Bazarr** | a title's subtitles, and searching for a missing one; version |
| **Listenarr** | health warnings on System; version |
| **Prowlarr, NZBHydra2, Lidarr, Readarr, Whisparr** | connection test and version only |
| **Agregarr, Wizarr** | connection check only; their version is read without the key |
| **LazyLibrarian** | connection test and version only |

Aerie shows no figures from the apps in the last three rows. They are launched from Aerie and their up/down status
comes from Gatus, both without a key. With a key stored, Aerie asks for the version once an hour. That
check (for Agregarr and Wizarr a small extra read) also tells whether the key still works: a refused one shows as "Refuses its key" in **Admin → Services** within the
hour. LazyLibrarian is the exception, as it answers a wrong key like a right one.

## Setup (common)

1. **Admin → Services → Add service** — type the app name; the preset fills category/icon/logo.
2. Set **Host** to the service address (use **internal URL** for a LAN address so server-side API
   calls bypass the public proxy — see [`../EMBEDDING.md`](../EMBEDDING.md)).
3. Paste the **API key**. For the *arr apps it's **Settings → General → Security → API Key**.

## Per-app notes

- **Listenarr** has its **own** `/api/v1` (not the shared *arr API).
- **Download progress** and pause come from NZBGet and qBittorrent, matched to Sonarr's and Radarr's queue. See
  [`download-clients.md`](download-clients.md).
- A dead or unconfigured app only blanks its own part of a page.
- **Bazarr is also written to.** A title's page lists its subtitles (people with `library` read), and
  people with `library` write can use "Get subtitles", which asks Bazarr to search for one missing
  language (`PATCH /api/{movies,episodes}/subtitles`, recorded in the action log). Radarr or Sonarr
  must be configured too: they give Aerie the ids.
