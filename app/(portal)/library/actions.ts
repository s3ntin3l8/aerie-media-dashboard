"use server";
// ============================================================
// AERIE — monitoring, searches, adding and removing from a title's page
// Needs `library` write. The browser names a title by its TMDB or
// TVDB id, a season and episode numbers; the records are read fresh.
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, tagFor } from "@/lib/data/redact";
import { arrSend } from "@/lib/integrations/clients/arr";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { addToArr, parseAdd } from "@/lib/media/addTitle";
import type { AddRequest } from "@/lib/media/addTypes";
import { bulkChange } from "@/lib/media/bulk";
import type { BulkRequest, BulkResult } from "@/lib/media/bulkTypes";
import {
  arrFor,
  bustMonitoring,
  findEpisodes,
  findRecord,
  NotThere,
  parseTarget,
  queuedFor,
  rememberSearch,
  sendMonitored,
  targetName,
  type TitleRecord,
} from "@/lib/media/monitoring";
import type { ChangeResult, MonitorTarget, SearchStarted } from "@/lib/media/monitorTypes";
import { grabRelease as grab } from "@/lib/media/releases";
import { parseRemoval, removeFromArr } from "@/lib/media/removeTitle";
import type { RemoveRequest, RemoveResult } from "@/lib/media/removeTypes";
import type { GrabInput, GrabResult } from "@/lib/media/releaseTypes";
import type { ReplacementResult, StartReplacementInput } from "@/lib/media/replacementTypes";
import { allowUpgrades, retryImport } from "@/lib/media/replacements/person";
import { restoreOld } from "@/lib/media/replacements/restore";
import { beginReplacement } from "@/lib/media/replacements/start";
import type { AppUser } from "@/lib/types";

const REFUSED = { ok: false as const, message: "You may not change the library." };
const INVALID = { ok: false as const, message: "That can't be changed." };

async function librarian(): Promise<AppUser | null> {
  try {
    return await requireSection("library", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

/** The reason for an admin, plain words for everyone else. */
function failure(user: AppUser, e: unknown, fallback: string): { ok: false; message: string } {
  if (e instanceof NotThere) return { ok: false, message: e.message };
  const reason = safeErrorText(e instanceof IntegrationError && e.detail ? e.detail : e);
  console.warn(`[library] ${fallback} ${logText(safeErrorText(e))}`);
  return { ok: false, message: user.role === "admin" ? `${fallback} ${reason}` : `${fallback} Please try again.` };
}

export async function setMonitored(target: MonitorTarget, monitored: boolean): Promise<ChangeResult> {
  const user = await librarian();
  if (!user) return REFUSED;
  const parsed = parseTarget(target);
  if (!parsed || typeof monitored !== "boolean") return INVALID;
  let record: TitleRecord | undefined;
  try {
    record = await findRecord(parsed);
    const op = {
      action: monitored ? "Start monitoring" : "Stop monitoring",
      serviceId: arrFor(parsed),
      target: targetName(parsed, record),
      section: "library" as const,
    };
    await sendMonitored(parsed, record, monitored, (send) => runOperation(op, send));
    return { ok: true };
  } catch (e) {
    return failure(user, e, "That couldn't be changed.");
  } finally {
    // Also after a failure: a timed-out write may still have happened.
    bustMonitoring(parsed, record?.id);
  }
}

async function commandFor(target: MonitorTarget, record: TitleRecord): Promise<{ name: string } & Record<string, unknown>> {
  if (target.kind === "movie") return { name: "MoviesSearch", movieIds: [record.id] };
  if (target.episodes) return { name: "EpisodeSearch", episodeIds: await findEpisodes(record.id, target.season!, target.episodes) };
  if (target.season !== undefined) return { name: "SeasonSearch", seriesId: record.id, seasonNumber: target.season };
  return { name: "SeriesSearch", seriesId: record.id };
}

export async function startSearch(target: MonitorTarget): Promise<SearchStarted> {
  const user = await librarian();
  if (!user) return REFUSED;
  const parsed = parseTarget(target);
  if (!parsed) return INVALID;
  const service = arrFor(parsed);
  try {
    const record = await findRecord(parsed);
    const command = await commandFor(parsed, record);
    const before = await queuedFor(parsed);
    const started = await runOperation(
      { action: "Search", serviceId: service, target: targetName(parsed, record), section: "library" },
      () => arrSend<{ id?: number } | undefined>(service, "POST", "/api/v3/command", command),
    );
    if (!started?.id) throw new Error(`${service} didn't say which search it started`);
    rememberSearch(service, started.id, { name: command.name, target: parsed, before });
    bustMonitoring(parsed, record.id);
    const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
    return { ok: true, service: tagFor(service, hidden), commandId: started.id };
  } catch (e) {
    return failure(user, e, "The search couldn't be started.");
  }
}

/** Add a title that isn't there to Radarr or Sonarr. */
export async function addTitle(request: AddRequest): Promise<ChangeResult> {
  const user = await librarian();
  if (!user) return REFUSED;
  const parsed = parseAdd(request);
  if (!parsed) return INVALID;
  try {
    await addToArr(parsed);
    return { ok: true };
  } catch (e) {
    return failure(user, e, "That couldn't be added.");
  }
}

/** Grab one release of a search (see /api/media/releases). */
export async function grabRelease(input: GrabInput): Promise<GrabResult> {
  const user = await librarian();
  return user ? grab(user, input) : REFUSED;
}

/** Replace the file of a title with a release of a search, and follow it to the end. */
export async function startReplacement(input: StartReplacementInput): Promise<ReplacementResult> {
  const user = await librarian();
  return user ? beginReplacement(user, input) : REFUSED;
}

export async function retryReplacementImport(id: number): Promise<ReplacementResult> {
  const user = await librarian();
  return user ? retryImport(user, id) : REFUSED;
}

export async function allowReplacementUpgrades(id: number): Promise<ReplacementResult> {
  const user = await librarian();
  return user ? allowUpgrades(user, id) : REFUSED;
}

/** Bring back the files a replacement put into the recycle bin. Takes only its id. */
export async function restoreReplaced(id: number): Promise<ReplacementResult> {
  const user = await librarian();
  return user ? restoreOld(user, id) : REFUSED;
}

/** Remove a title from Radarr or Sonarr; its files only when asked for. */
export async function removeTitle(request: RemoveRequest): Promise<RemoveResult> {
  const user = await librarian();
  if (!user) return REFUSED;
  const parsed = parseRemoval(request);
  if (!parsed) return INVALID;
  try {
    const warning = await removeFromArr(parsed);
    return { ok: true, ...(warning ? { warning } : {}) };
  } catch (e) {
    return failure(user, e, "That couldn't be removed.");
  }
}

/** Change several titles of the library at once. */
export async function bulkUpdate(request: BulkRequest): Promise<BulkResult> {
  const user = await librarian();
  return user ? bulkChange(user, request) : REFUSED;
}
