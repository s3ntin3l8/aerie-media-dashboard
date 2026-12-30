// ============================================================
// AERIE — following one download Aerie started (server-only)
// Which download a grab became, and how it is going, worked out
// from the queue and the history and matched by download id. Used
// by problem reports; a service that can't be read changes nothing.
// ============================================================
import "server-only";
import { safeErrorText } from "@/lib/admin/operations";
import type { ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { IMPORTED, sameId, type HistoryRecord } from "@/lib/media/importHistory";

/** A grab takes a while to show in the queue; after this, one that is nowhere is gone. */
export const GONE_AFTER_MS = 10 * 60_000;

/** "Not a Custom Format upgrade for existing…", "Not an upgrade for existing…". */
export const NOT_BETTER = /\bnot an? (?:custom format |quality revision |quality )?upgrade\b/i;

/** A release name from the history, as the search results showed it. */
export const releaseName = (title: string | undefined) => safeErrorText((title ?? "").replace(/magnet:[^\s"'<>]+/gi, "[url]"));

/** The download id of the grab just made: a grab of that name, newer than everything seen before it. */
export function newDownload(history: HistoryRecord[], link: { title: string; after?: number; at: number; episodeIds: number[] }): string | undefined {
  const fresh = history.filter(
    (r) =>
      r.eventType === "grabbed" &&
      r.downloadId &&
      (link.after === undefined ? Date.parse(r.date ?? "") >= link.at - 60_000 : r.id > link.after) &&
      (link.episodeIds.length === 0 || link.episodeIds.includes(r.episodeId ?? -1)) &&
      releaseName(r.sourceTitle) === link.title,
  );
  // The first one is ours; a later one of the same name is a search Radarr or Sonarr made itself.
  return fresh.sort((a, b) => a.id - b.id)[0]?.downloadId;
}

export interface Followed {
  state: "coming" | "replaced" | "failed" | "refused";
  /** The queue record of a refused download. */
  queueId?: number;
}

const messagesOf = (r: ArrQueueEntry) => (r.statusMessages ?? []).flatMap((m) => m.messages ?? []);
const failedRecord = (r: ArrQueueEntry) => r.status === "failed" || r.trackedDownloadState === "failed" || r.trackedDownloadState === "failedPending";

/** null: nothing new can be said. `queue` and `history` are null when they couldn't be read. */
export function stateOfDownload(
  link: { at: number; episodeIds: number[] },
  downloadId: string,
  queue: ArrQueueEntry[] | null,
  history: HistoryRecord[] | null,
  now: number,
): Followed | null {
  const about = (episodeId: number | undefined) => link.episodeIds.length === 0 || link.episodeIds.includes(episodeId ?? -1);
  const mine = (queue ?? []).filter((r) => sameId(r.downloadId, downloadId) && about(r.episodeId ?? r.episode?.id));
  const events = (history ?? []).filter((r) => sameId(r.downloadId, downloadId) && about(r.episodeId));
  const imported = events.filter((r) => IMPORTED.includes(r.eventType ?? ""));

  // Records stay while a seeding torrent is kept: those already imported are done.
  const waiting = mine.filter((r) => r.trackedDownloadState !== "imported" && !imported.some((i) => i.episodeId === (r.episodeId ?? r.episode?.id)));
  const refused = waiting.find((r) => messagesOf(r).some((m) => NOT_BETTER.test(m)));
  if (refused) return { state: "refused", queueId: refused.id };
  if (waiting.some(failedRecord)) return { state: "failed" };
  if (waiting.length > 0) return { state: "coming" };
  if (imported.length > 0) return { state: "replaced" };
  if (events.some((r) => r.eventType === "downloadFailed" || r.eventType === "downloadIgnored")) return { state: "failed" };
  if (!queue || !history) return null;
  return { state: now - link.at > GONE_AFTER_MS ? "failed" : "coming" };
}
