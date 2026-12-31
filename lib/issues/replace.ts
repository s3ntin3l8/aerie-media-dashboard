// ============================================================
// AERIE — another release for a reported file (server-only)
// First the new release is grabbed, then the release of the file
// that is here is marked as failed, so it isn't chosen again. The
// old grab is looked up BEFORE the new one is made: afterwards the
// newest grab is the new release. The caller checks both levels.
// ============================================================
import "server-only";
import { runOperation } from "@/lib/admin/operations";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { bustCachePrefix } from "@/lib/integrations/clients/cache";
import { logText } from "@/lib/logText";
import { bustMonitoring, arrFor, findRecord, NotThere, targetName, type ArrId, type TitleRecord } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { grabRelease, heldRelease } from "@/lib/media/releases";
import type { GrabResult } from "@/lib/media/releaseTypes";
import { oldGrab, reportedFiles, type OldGrab, type Reported } from "@/lib/issues/replaceHistory";
import { newDownload, releaseName } from "@/lib/media/downloadFollow";
import { readHistory, sameId, type HistoryRecord } from "@/lib/media/importHistory";
import { saveLink, type BlockOutcome } from "@/lib/issues/replaceLink";
import { sameTarget } from "@/lib/issues/releaseTarget";
import { blockNotes, libraryNames } from "@/lib/issues/replaceText";
import type { AppUser } from "@/lib/types";

const TIMEOUT_MS = 8_000;

export type ReplaceResult = GrabResult | { ok: true; message: string };

interface Before {
  reported: Reported;
  old: OldGrab | { kind: "unread" };
  /** The newest history record. */
  after?: number;
}

async function lookBefore(target: MonitorTarget, record: TitleRecord): Promise<Before> {
  let reported: Reported = { episodeIds: [], fileIds: [] };
  try {
    reported = await reportedFiles(target, record.id);
    const history = await readHistory(arrFor(target), record.id);
    const after = history.reduce((n, r) => Math.max(n, r.id), 0);
    return { reported, old: oldGrab(history, target.kind === "movie", reported), after };
  } catch (e) {
    console.warn(`[reports] history not read: ${logText(e)}`);
    return { reported, old: { kind: "unread" } };
  }
}

/** Whether marking the old grab as failed could set off a search. Unread settings: it could. */
async function maySearch(service: ArrId, releaseSource: string | undefined): Promise<boolean> {
  try {
    const config = await arrGet<{ autoRedownloadFailed?: boolean; autoRedownloadFailedFromInteractiveSearch?: boolean }>(
      service,
      "/api/v3/config/downloadclient",
      TIMEOUT_MS,
    );
    if (typeof config.autoRedownloadFailed !== "boolean") return true;
    if (!config.autoRedownloadFailed) return false;
    return releaseSource !== "InteractiveSearch" || config.autoRedownloadFailedFromInteractiveSearch !== false;
  } catch (e) {
    console.warn(`[reports] download settings not read: ${logText(e)}`);
    return true;
  }
}

async function block(
  target: MonitorTarget,
  record: TitleRecord,
  { old }: Before,
  chosen: { title: string; downloadId?: string },
): Promise<{ block: BlockOutcome; mayAlsoSearch: boolean }> {
  if (old.kind !== "found") return { block: old.kind, mayAlsoSearch: false };
  // Picked again: blocking it would undo the choice. Usenet gives a new download id for the same release.
  if (chosen.title === old.title || sameId(chosen.downloadId, old.downloadId)) return { block: "same", mayAlsoSearch: false };
  const service = arrFor(target);
  const mayAlsoSearch = await maySearch(service, old.releaseSource);
  try {
    await runOperation(
      { action: "Block release", serviceId: service, target: `${targetName(target, record)}: ${old.title}`, section: "library" },
      () => arrSend(service, "POST", `/api/v3/history/failed/${old.id}`),
    );
    return { block: "blocked", mayAlsoSearch };
  } catch (e) {
    console.warn(`[reports] old release not blocked: ${logText(e)}`);
    // A timeout may still have blocked it, and then searched.
    return { block: "failed", mayAlsoSearch: false };
  }
}

/** Grab a release of the person's own search for the reported `target`, then block the old one. */
export async function replaceRelease(user: AppUser, issueId: number, target: MonitorTarget, input: unknown): Promise<ReplaceResult> {
  const { searchId, index } = (input ?? {}) as Record<string, unknown>;
  if (typeof searchId !== "string" || typeof index !== "number") return { ok: false, message: "That release can't be grabbed." };
  const held = heldRelease(user, searchId, index);
  if (!held) return { ok: false, searchAgain: true, message: "Search again." };
  if (!sameTarget(held.target, target)) return { ok: false, message: "That release is for something else than this report." };

  let record: TitleRecord;
  try {
    record = await findRecord(target);
  } catch (e) {
    if (e instanceof NotThere) return { ok: false, message: e.message };
    console.warn(`[reports] title not read: ${logText(e)}`);
    return { ok: false, message: "The release couldn't be grabbed. Please try again." };
  }
  const before = await lookBefore(target, record);

  const grabbed = await grabRelease(user, input);
  if (!grabbed.ok) return grabbed;

  // From here on the release is on its way: nothing below may say otherwise.
  const service = arrFor(target);
  const at = Date.now();
  const sought = { title: releaseName(held.title), after: before.after, at, episodeIds: before.reported.episodeIds };
  // Read before blocking, so a search set off by the block can't be taken for this grab.
  const history = await readHistory(service, record.id).catch((): HistoryRecord[] => []);
  const downloadId = newDownload(history, sought);
  const outcome = await block(target, record, before, { title: sought.title, downloadId });
  try {
    await saveLink(issueId, { ...sought, service, recordId: record.id, downloadId, ...outcome });
  } catch (e) {
    console.warn(`[reports] link not saved: ${logText(e)}`);
  }
  bustMonitoring(target, record.id);
  bustCachePrefix("replace:");

  const names = await libraryNames(user).catch(() => ({ radarr: "the library", sonarr: "the library" }));
  const notes = blockNotes(outcome.block, outcome.mayAlsoSearch, names[service]);
  return { ok: true, message: ["The new release is on its way.", ...notes].join(" ") };
}
