"use server";
// ============================================================
// AERIE — download mutations (server actions)
// Each one needs `downloads` write, reads the queue again and acts
// only on what it finds there (lib/media/downloadControl.ts).
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { arrQueueGrab, arrQueueRemove, arrSearch, searchCommand } from "@/lib/integrations/clients/arrQueueActions";
import { logText } from "@/lib/logText";
import { nzbgetSetPaused, qbittorrentSetPaused } from "@/lib/integrations/clients/download";
import { clearClientReads, readClients } from "@/lib/media/downloadClients";
import { FilesChanged, parseChoices, runManualImport } from "@/lib/media/manualImport";
import { NotThere } from "@/lib/media/monitoring";
import type { ImportChoice, ImportResult } from "@/lib/media/importTypes";
import { findDownload, isTarget, type FoundDownload } from "@/lib/media/downloadControl";
import { clearDownloads } from "@/lib/media/downloads";
import type { DownloadResult, DownloadTarget, RemoveMode } from "@/lib/media/downloadTypes";
import { bustTitle } from "@/lib/media/title";
import type { AppUser } from "@/lib/types";

const GONE = "That download is already gone.";
const MODES: RemoveMode[] = ["remove", "block", "block-and-search"];

/** Upstream errors carry service names and hosts: only admins get them. */
function failure(user: AppUser, e: unknown, message: string): DownloadResult {
  console.warn(`[downloads] ${message} ${logText(safeErrorText(e))}`);
  return { ok: false, message: user.role === "admin" ? `${message} ${safeErrorText(e)}` : `${message} Please try again.` };
}

/** Check the level, find the download, run `fn` on it and forget what was read before. */
async function withDownload<T extends DownloadResult>(
  target: DownloadTarget,
  fn: (found: FoundDownload, user: AppUser) => Promise<T>,
): Promise<T | DownloadResult> {
  let user: AppUser;
  try {
    user = await requireSection("downloads", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { ok: false, message: "You may not change downloads." };
    throw e;
  }
  if (!isTarget(target)) return { ok: false, message: GONE };
  let found: FoundDownload | null;
  try {
    found = await findDownload(target);
  } catch (e) {
    return failure(user, e, "The download list couldn’t be read.");
  }
  if (!found) return { ok: false, message: GONE };
  try {
    return await fn(found, user);
  } finally {
    clearDownloads();
    clearClientReads();
    bustTitleOf(found);
  }
}

function bustTitleOf({ serviceId, records }: FoundDownload): void {
  const kind = serviceId === "radarr" ? "movie" : "series";
  for (const r of records) {
    const id = serviceId === "radarr" ? r.movie?.tmdbId : r.series?.tvdbId;
    if (id) bustTitle(kind, id);
  }
}

const operation = (action: string, found: FoundDownload) => ({
  action,
  serviceId: found.serviceId,
  target: found.item.release || found.item.title,
  section: "downloads" as const,
});

export async function removeDownload({
  mode,
  deleteFromClient,
  ...target
}: DownloadTarget & { mode: RemoveMode; deleteFromClient: boolean }): Promise<DownloadResult> {
  if (!MODES.includes(mode)) return { ok: false, message: "That isn’t something that can be done." };
  return withDownload(target, async (found, user) => {
    const block = mode !== "remove";
    try {
      await runOperation(operation(block ? "Block download" : "Remove download", found), () =>
        arrQueueRemove(found.serviceId, found.records.map((r) => r.id), {
          removeFromClient: deleteFromClient === true,
          blocklist: block,
        }),
      );
    } catch (e) {
      return failure(user, e, "It couldn’t be removed.");
    }
    if (mode !== "block-and-search") return { ok: true, message: block ? "Removed and blocked." : "Removed." };

    const unsearched = "It was removed and blocked, but the search for another release couldn’t be started.";
    const command = searchCommand(found.serviceId, found.records);
    if (!command) return { ok: false, message: unsearched };
    try {
      await runOperation(operation("Search for another release", found), () => arrSearch(found.serviceId, command));
    } catch (e) {
      console.warn(`[downloads] ${unsearched} ${logText(safeErrorText(e))}`);
      return { ok: false, message: user.role === "admin" ? `${unsearched} ${safeErrorText(e)}` : unsearched };
    }
    return { ok: true, message: "Removed and blocked. Searching for another release." };
  });
}

export async function grabNow(target: DownloadTarget): Promise<DownloadResult> {
  return withDownload(target, async (found, user) => {
    if (found.item.state !== "delayed") return { ok: false, message: "It isn’t waiting to start any more." };
    try {
      await runOperation(operation("Start download", found), async () => {
        for (const r of found.records) await arrQueueGrab(found.serviceId, r.id);
      });
    } catch (e) {
      return failure(user, e, "It couldn’t be started.");
    }
    return { ok: true, message: "Starting it now." };
  });
}

export async function pauseDownload(target: DownloadTarget): Promise<DownloadResult> {
  return setPaused(target, true);
}

export async function resumeDownload(target: DownloadTarget): Promise<DownloadResult> {
  return setPaused(target, false);
}

/**
 * Only the download client can pause. Its item is looked up now, from the download id the queue
 * has (a season pack's records share one, so it is paused once).
 */
async function setPaused(target: DownloadTarget, paused: boolean): Promise<DownloadResult> {
  return withDownload(target, async (found, user) => {
    const message = paused ? "It couldn’t be paused." : "It couldn’t be resumed.";
    clearClientReads();
    const clients = await readClients();
    const item = clients.find(found.item);
    if (!item) {
      return { ok: false, message: clients.missing ? `${message} The download client didn’t answer.` : `${message} It isn’t in a download client any more.` };
    }
    if (!item.pausable) return { ok: false, message };
    const action = paused ? "Pause download" : "Resume download";
    try {
      await runOperation({ ...operation(action, found), serviceId: item.serviceId }, () =>
        item.serviceId === "nzbget" ? nzbgetSetPaused(Number(item.itemId), paused) : qbittorrentSetPaused(item.itemId, paused),
      );
    } catch (e) {
      return failure(user, e, message);
    }
    return { ok: true, message: paused ? "Paused." : "Resumed." };
  });
}

/** Import the chosen files of a stuck download. The paths come from Radarr or Sonarr, read again now. */
export async function importDownload(target: DownloadTarget, choices: ImportChoice[]): Promise<ImportResult> {
  return withDownload<ImportResult>(target, async (found, user) => {
    const { serviceId, item } = found;
    const chosen = parseChoices(serviceId, choices);
    if (!chosen) return { ok: false, message: "Choose what each file is first." };
    if (!item.importable || !item.downloadId) return { ok: false, message: "It isn’t waiting to be imported any more." };
    try {
      const commandId = await runOperation(operation("Import by hand", found), () => runManualImport(serviceId, item.downloadId!, chosen));
      return { ok: true, message: "Importing…", service: target.serviceId, commandId };
    } catch (e) {
      // These say something anyone may read.
      if (e instanceof NotThere) return { ok: false, message: e.message, changed: e instanceof FilesChanged };
      return failure(user, e, "It couldn’t be imported.");
    }
  });
}
