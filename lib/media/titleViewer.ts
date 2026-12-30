// ============================================================
// AERIE — a title as one person may get it (server-only)
// Without `library` write: no path, release name, record id,
// history or other people's requests, and no service is named.
// A hidden service is never named to anyone who can't see it.
// ============================================================
import "server-only";
import { atLeast } from "@/lib/auth/sections";
import { resolveOverseerrUserId } from "@/lib/auth/overseerrAccount";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { hiddenServices, neutralArtwork, tagFor } from "@/lib/data/redact";
import { redactItem } from "@/lib/data/downloads";
import type { FullTitle, TitleRequestRecord } from "@/lib/media/title";
import type { TitleDetail, TitleDownload, TitleFile, TitleLibrary, TitleRequest } from "@/lib/media/titleTypes";
import type { AppUser } from "@/lib/types";

/** The newest request that wasn't declined, else the newest; a normal one before a 4K one. */
function pick(requests: TitleRequestRecord[]): TitleRequestRecord | undefined {
  const rank = (r: TitleRequestRecord) => (r.status === "declined" ? 2 : 0) + (r.is4k ? 1 : 0);
  return [...requests].sort((a, b) => rank(a) - rank(b) || (b.createdAt ?? "").localeCompare(a.createdAt ?? ""))[0];
}

async function requestFor(requests: TitleRequestRecord[], user: AppUser, all: boolean): Promise<TitleRequest | null> {
  if (requests.length === 0) return null;
  const account = await resolveOverseerrUserId(user);
  // A failed lookup could leave an e-mail match standing in for a link to someone else.
  const mine = account.failed ? undefined : account.id;
  const chosen = pick(all ? requests : requests.filter((r) => r.userId === mine));
  if (!chosen) return null;
  return { status: chosen.status, requestedBy: chosen.name, requestedAt: chosen.createdAt, own: chosen.userId === mine };
}

export async function titleForViewer(full: FullTitle, user: AppUser): Promise<TitleDetail> {
  const admin = user.role === "admin";
  const manages = atLeast(user.levels, "library", "write");
  const [configs, sees] = await Promise.all([getServiceConfigs(), getServiceAccess(user)]);
  const hidden = hiddenServices(configs, sees);
  const { serviceId: arr, download, requests, history, slug, failed, plexUrl, jellyfinItemId, library, ...facts } = full;

  let shownDownload: TitleDownload | undefined;
  if (download) {
    const readsDownloads = atLeast(user.levels, "downloads", "read");
    // The same key the person gets from /api/downloads.
    const item = admin ? download : redactItem(download, hidden);
    shownDownload = {
      ...(readsDownloads ? { key: item.key } : {}),
      state: item.state,
      pct: item.pct,
      etaSec: item.etaSec,
      quality: item.quality,
      sizeBytes: item.sizeBytes,
    };
  }

  let shownLibrary: TitleLibrary | null = null;
  if (library) {
    const { id, path, file, ...rest } = library;
    const { release, sizeBytes, score, ...plainFile }: TitleFile = file ?? { audioLanguages: [], subtitles: [] };
    shownLibrary = {
      ...rest,
      // Sizes on disk are part of what only `library` write reads.
      ...(manages ? {} : { sizeBytes: 0, ...(rest.seasons ? { seasons: rest.seasons.map((s) => ({ ...s, sizeBytes: 0 })) } : {}) }),
      file: file ? { ...plainFile, ...(manages ? { ...(release ? { release } : {}), sizeBytes, score } : {}) } : null,
      ...(manages ? { id, ...(hidden.mentions(path) ? {} : { path }) } : {}),
      ...(shownDownload ? { download: shownDownload } : {}),
    };
  }

  const names = manages ? failed.filter((id) => !hidden.has(id)).map((id) => configs.find((c) => c.id === id)?.name ?? id) : [];
  const folder = full.kind === "movie" ? "movie" : "series";

  const detail: TitleDetail = {
    ...facts,
    serviceId: tagFor(arr, hidden) as TitleDetail["serviceId"],
    library: shownLibrary,
    request: await requestFor(requests, user, manages),
    history: manages
      ? history.map(({ indexer, ...event }) => ({ ...event, ...(indexer && !hidden.mentions(indexer) ? { indexer } : {}) }))
      : [],
    unavailable: names,
    incomplete: failed.length > 0,
    links: {
      ...(plexUrl && !hidden.has("plex") ? { plexUrl } : {}),
      ...(jellyfinItemId && !hidden.has("jellyfin") ? { jellyfinItemId } : {}),
      ...(manages && slug && !hidden.has(arr) ? { arrDeepPath: `/${folder}/${slug}` } : {}),
    },
  };
  return admin ? detail : neutralArtwork(detail);
}
