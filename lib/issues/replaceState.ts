// ============================================================
// AERIE — how a report's new download is going (server-only)
// Worked out from the queue and the history when the inbox is read,
// matched by download id. Only an import of that very download is
// "replaced", and a service that can't be read changes nothing.
// ============================================================
import "server-only";
import { atLeast } from "@/lib/auth/sections";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, tagFor } from "@/lib/data/redact";
import { arrQueueAll, type ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { importHref } from "@/lib/media/importTypes";
import type { ArrId } from "@/lib/media/monitoring";
import { newDownload } from "@/lib/issues/replaceHistory";
import { IMPORTED, readHistory, sameId, type HistoryRecord } from "@/lib/media/importHistory";
import { patchLink, readLinks, type ReplaceLink } from "@/lib/issues/replaceLink";
import { blockNotes, libraryNames } from "@/lib/issues/replaceText";
import type { Replacement, ReplacementState } from "@/lib/issues/types";
import type { AppUser } from "@/lib/types";

/** Longer than the inbox's poll (15 s), so not every poll reads the queue again. */
const TTL = 20_000;
/** A grab takes a while to show in the queue; after this, one that is nowhere is gone. */
export const GONE_AFTER_MS = 10 * 60_000;

/** "Not a Custom Format upgrade for existing…", "Not an upgrade for existing…". */
const NOT_BETTER = /\bnot an? (?:custom format |quality revision |quality )?upgrade\b/i;

const messagesOf = (r: ArrQueueEntry) => (r.statusMessages ?? []).flatMap((m) => m.messages ?? []);
const failedRecord = (r: ArrQueueEntry) => r.status === "failed" || r.trackedDownloadState === "failed" || r.trackedDownloadState === "failedPending";

interface Seen {
  state: ReplacementState;
  /** The queue record of a refused download. */
  queueId?: number;
}

/** null: nothing new can be said. `queue` and `history` are null when they couldn't be read. */
export function stateOfDownload(
  link: Pick<ReplaceLink, "at" | "episodeIds">,
  downloadId: string,
  queue: ArrQueueEntry[] | null,
  history: HistoryRecord[] | null,
  now: number,
): Seen | null {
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

const read = <T,>(key: string, load: () => Promise<T>): Promise<T | null> =>
  cached(key, TTL, load).catch((e) => {
    console.warn(`[reports] download not read: ${logText(e)}`);
    return null;
  });

async function look(issueId: number, link: ReplaceLink): Promise<Seen> {
  // Once replaced, it stays so.
  if (link.state === "replaced") return { state: "replaced" };
  const [queue, history] = await Promise.all([
    read(`replace:queue:${link.service}`, () => arrQueueAll(link.service)),
    read(`replace:history:${link.service}:${link.recordId}`, () => readHistory(link.service, link.recordId)),
  ]);
  const downloadId = link.downloadId ?? newDownload(history ?? [], link);
  const seen = downloadId ? stateOfDownload(link, downloadId, queue, history, Date.now()) : null;
  if (downloadId !== link.downloadId || (seen && seen.state !== link.state)) {
    await patchLink(issueId, link.at, { downloadId, ...(seen ? { state: seen.state } : {}) });
  }
  return seen ?? { state: link.state ?? "coming" };
}

/** By report number, for the open reports among `issueIds` that wait for a download. */
export async function replacements(user: AppUser, issueIds: number[]): Promise<Map<number, Replacement>> {
  const out = new Map<number, Replacement>();
  const links = await readLinks();
  const wanted = issueIds.flatMap((id) => (links.has(id) ? [[id, links.get(id)!] as const] : []));
  if (wanted.length === 0) return out;
  const names = await libraryNames(user);
  const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
  const tag = (service: ArrId) => tagFor(service, hidden);
  await Promise.all(
    wanted.map(async ([id, link]) => {
      const { state, queueId } = await look(id, link);
      out.set(id, {
        state,
        notes: blockNotes(link.block, link.mayAlsoSearch, names[link.service]),
        ...(queueId !== undefined && atLeast(user.levels, "downloads", "write") ? { importHref: importHref(tag(link.service), queueId) } : {}),
      });
    }),
  );
  return out;
}
