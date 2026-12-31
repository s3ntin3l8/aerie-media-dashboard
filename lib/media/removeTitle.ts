// ============================================================
// AERIE — remove a title from Radarr or Sonarr (server-only)
// The most destructive thing Aerie does. The browser names a title
// by its TMDB or TVDB id and two yes/no choices; record id, path and
// size are read here, and the record is checked to be that title.
// Callers check `library` write first.
// ============================================================
import "server-only";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { bustCache, bustCachePrefix } from "@/lib/integrations/clients/cache";
import { PERSON_REQUESTS_KEY } from "@/lib/integrations/clients/overseerr-requests";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { serviceClient } from "@/lib/integrations/serviceClient";
import { logText } from "@/lib/logText";
import { arrFor, bustMonitoring, findRecord, NotThere, queuedFor } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { putBack, takeLeaving } from "@/lib/media/leaving";
import { endProtection, protectionOf } from "@/lib/media/protection";
import { recycleBin } from "@/lib/media/recycleBin";
import { dropRemovedRequests, keepRemovedRequests, type MediaEntry } from "@/lib/media/removedRequests";
import type { RemoveRequest } from "@/lib/media/removeTypes";
import { forgetRequestStates } from "@/lib/media/requestStatus";

const TIMEOUT_MS = 8_000;
/** Deleting many files takes the service a while. */
const DELETE_TIMEOUT_MS = 60_000;

const positive = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;

/** The delete may or may not have happened. Like NotThere, the message is for anyone. */
export class Unsure extends NotThere {}

/** Someone protects it, and that wasn't confirmed. */
export class Protected extends NotThere {}

/** A copy with only the fields of a request, or null. Anything but `true` means "no". */
export function parseRemoval(value: unknown): RemoveRequest | null {
  if (!value || typeof value !== "object") return null;
  const { kind, externalId, deleteFiles, exclude, confirmKept } = value as Record<string, unknown>;
  if ((kind !== "movie" && kind !== "series") || !positive(externalId)) return null;
  return {
    kind,
    externalId,
    deleteFiles: deleteFiles === true,
    exclude: exclude === true,
    ...(typeof confirmKept === "string" ? { confirmKept } : {}),
  };
}

const targetOf = ({ kind, externalId }: Pick<RemoveRequest, "kind" | "externalId">): MonitorTarget =>
  kind === "movie" ? { kind: "movie", tmdbId: externalId } : { kind: "series", tvdbId: externalId };

interface ArrRecord {
  tmdbId?: number;
  tvdbId?: number;
  path?: string;
  sizeOnDisk?: number;
  statistics?: { sizeOnDisk?: number };
}

/** The record of this title as it is now. Throws NotThere when there is none. */
async function readRecord(target: MonitorTarget) {
  const { id, title } = await findRecord(target);
  const service = arrFor(target);
  const path = `/api/v3/${target.kind === "movie" ? "movie" : "series"}/${id}`;
  // Gone since it was found: a 404, or an answer without a body.
  const record = await arrGet<ArrRecord | undefined>(service, path, TIMEOUT_MS).catch((e) => {
    if (e instanceof IntegrationError && e.status === 404) return undefined;
    throw e;
  });
  const same = record && (target.kind === "movie" ? record.tmdbId === target.tmdbId : record.tvdbId === target.tvdbId);
  if (!same) throw new NotThere("This title is no longer in the library.");
  return {
    id,
    title,
    tmdbId: target.kind === "movie" ? target.tmdbId : positive(record.tmdbId) ? record.tmdbId : undefined,
    path: record.path,
    sizeBytes: record.sizeOnDisk ?? record.statistics?.sizeOnDisk ?? 0,
  };
}

/** What the dialog needs. Real paths: the route decides what to show. */
export async function removeFacts(kind: RemoveRequest["kind"], externalId: number) {
  const target = targetOf({ kind, externalId });
  const record = await readRecord(target);
  const [bin, queued, kept] = await Promise.all([recycleBin(arrFor(target)), queuedFor(target), protectionOf(kind, externalId)]);
  return {
    ...(kept ? { kept: { name: kept.name, until: kept.until.toISOString(), token: kept.token } } : {}),
    folder: record.path,
    sizeBytes: record.sizeBytes,
    recycleBin: bin,
    downloading: queued ? queued.size > 0 : null,
  };
}

/** false when the title is gone, true when it is still there, null when that can't be read. */
async function stillThere(target: MonitorTarget): Promise<boolean | null> {
  try {
    await findRecord(target);
    return true;
  } catch (e) {
    return e instanceof NotThere ? false : null;
  }
}

/** Send the delete. A failed call is checked against what is really there now. */
async function send(target: MonitorTarget, path: string, deleteFiles: boolean): Promise<string | undefined> {
  try {
    await arrSend(arrFor(target), "DELETE", path, undefined, DELETE_TIMEOUT_MS);
    return undefined;
  } catch (e) {
    const there = await stillThere(target);
    const answered = e instanceof IntegrationError && e.status !== undefined;
    if (there === false) {
      console.warn(`[remove] delete reported a failure, but the title is gone: ${logText(safeErrorText(e))}`);
      return deleteFiles
        ? "It was removed, but there was no clean answer. Files may still be being deleted, or some may be left."
        : undefined;
    }
    // An answer with a reason, and the title is still there: the reason stands.
    if (answered && there) throw e;
    throw new Unsure(
      there
        ? "There was no answer in time. The title is still listed, but the removal may still be running."
        : "There was no answer, and it can’t be checked right now whether the title was removed.",
    );
  }
}

/**
 * Delete Overseerr's entry, so the title can be asked for again. Its requests go with it, so they
 * are kept for "Earlier" first. Returns false when that failed.
 */
async function forgetInOverseerr(kind: RemoveRequest["kind"], tmdbId: number | undefined, externalId: number, title: string): Promise<boolean> {
  try {
    const configs = await getServiceConfigs();
    if (!configs.some((c) => c.id === "overseerr" && c.active) || (await getServiceSecret("overseerr")) == null) return true;
    if (!tmdbId) return false;
    const { baseUrl, apiKey, json } = await serviceClient("overseerr");
    const opts = { service: "overseerr", headers: { "X-Api-Key": apiKey }, timeoutMs: TIMEOUT_MS };
    const entryUrl = `${baseUrl}/api/v1/${kind === "movie" ? "movie" : "tv"}/${tmdbId}`;
    let found: MediaEntry;
    try {
      found = await json(entryUrl, opts);
    } catch (e) {
      if (e instanceof IntegrationError && e.status === 404) return true;
      throw e;
    }
    const media = found.mediaInfo?.id;
    if (!positive(media)) return true;
    // Never delete the entry of another show: the TMDB id came from Sonarr.
    const tvdbId = found.mediaInfo?.tvdbId || found.externalIds?.tvdbId;
    if (kind === "series" && tvdbId && tvdbId !== externalId) return false;
    const kept = await keepRemovedRequests(kind, tmdbId, title, found);
    try {
      await runOperation(
        { action: "Clear media entry", serviceId: "overseerr", target: `TMDB ${tmdbId}`, section: "library" },
        () => json(`${baseUrl}/api/v1/media/${media}`, { ...opts, method: "DELETE" }),
      );
    } catch (e) {
      // Overseerr also answers 404 when deleting failed, so look whether the entry is still there.
      const gone =
        e instanceof IntegrationError &&
        e.status === 404 &&
        (await json<MediaEntry>(entryUrl, opts).then(
          (now) => !positive(now.mediaInfo?.id),
          () => false,
        ));
      if (!gone) {
        // Still in Overseerr, so they must not be listed a second time.
        await dropRemovedRequests(kept);
        throw e;
      }
    }
    // The cached lists still hold the deleted requests.
    bustCache("overseerr:requests");
    bustCachePrefix(PERSON_REQUESTS_KEY);
    return true;
  } catch (e) {
    console.warn(`[remove] overseerr: ${logText(safeErrorText(e))}`);
    return false;
  }
}

const NOT_CLEARED = "It was removed, but the request system still lists it, so it may not be possible to request it again.";

/**
 * Remove it. Throws NotThere (a message for anyone) or the upstream's error.
 * Returns a warning when it is gone but something else went wrong.
 */
export async function removeFromArr({ kind, externalId, deleteFiles, exclude, confirmKept }: RemoveRequest): Promise<string | undefined> {
  const target = targetOf({ kind, externalId });
  const service = arrFor(target);
  let recordId: number | undefined;
  let warning: string | undefined;
  let removed = false;
  // Off "Leaving soon" first, so that nobody can ask to keep it while it is being deleted. A
  // request made before that is read just after, and stops the removal.
  const marking = await takeLeaving({ kind, externalId });
  try {
    const protection = await protectionOf(kind, externalId);
    if (protection && protection.token !== confirmKept) {
      throw new Protected("Someone has asked to keep this title. Open the removal again to see who, and confirm it.");
    }
    const record = await readRecord(target);
    recordId = record.id;
    const exclusion = kind === "movie" ? "addImportExclusion" : "addImportListExclusion";
    const path = `/api/v3/${kind === "movie" ? "movie" : "series"}/${record.id}?deleteFiles=${deleteFiles}&${exclusion}=${exclude}`;
    warning = await runOperation(
      { action: deleteFiles ? "Remove and delete files" : "Remove, keep files", serviceId: service, target: record.title, section: "library" },
      () => send(target, path, deleteFiles),
    );
    removed = true;
    if (protection) await endProtection(protection);
    if (deleteFiles && !(await forgetInOverseerr(kind, record.tmdbId, externalId, record.title))) {
      warning = [warning, NOT_CLEARED].filter(Boolean).join(" ");
    }
    return warning;
  } finally {
    // Not removed (or not known to be): it stays on the list.
    if (!removed && marking) await putBack(marking).catch((e) => console.warn(`[remove] not marked again: ${logText(e)}`));
    // Also after a failure: the delete may still have happened.
    bustMonitoring(target, recordId);
    bustCache(`add:usage:${service}`);
    if (service === "sonarr") bustCache("title:seriesids:sonarr");
    forgetRequestStates();
  }
}
