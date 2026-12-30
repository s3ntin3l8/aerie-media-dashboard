// ============================================================
// AERIE — the complete download queue (server-only)
// Radarr's and Sonarr's queues as one list with stable keys. This is
// server data with real service ids: anything sent to a person goes
// through lib/data/downloads.ts first.
// ============================================================
import "server-only";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { arrHistory, arrPoster } from "@/lib/integrations/clients/arr";
import { arrQueueAll, type ArrQueueEntry } from "@/lib/integrations/clients/arrQueueFull";
import { fmtPercent } from "@/lib/format";
import { readClients, withClient } from "@/lib/media/downloadClients";
import { asImported } from "@/lib/media/importedRecords";
import type { DownloadItem, DownloadSource, DownloadState, Downloads } from "@/lib/media/downloadTypes";

type ArrId = "sonarr" | "radarr";
const SERVICES: ArrId[] = ["sonarr", "radarr"];
const SHARE_MS = 3_000;
/** History records read for `importedToday`; a season pack is one per episode. */
const HISTORY_PAGE = 200;

// One per process: Next loads this module separately for server actions and for route handlers, and
// what an action clears is what the page's route reads.
const store = globalThis as typeof globalThis & { __aerieDownloads?: { at: number; result: Promise<Downloads> } };

/** Drop the shared result, so the next call reads the queues again. */
export function clearDownloads(): void {
  store.__aerieDownloads = undefined;
}

/** The queues of every configured service. Callers within 3 seconds share one read; don't mutate the result. */
export function getDownloads(): Promise<Downloads> {
  let shared = store.__aerieDownloads;
  if (!shared || Date.now() - shared.at >= SHARE_MS) {
    const result = readDownloads();
    shared = store.__aerieDownloads = { at: Date.now(), result };
    // A failed read is not worth sharing.
    result.catch(() => {
      if (store.__aerieDownloads?.result === result) store.__aerieDownloads = undefined;
    });
  }
  return shared.result;
}

async function readDownloads(): Promise<Downloads> {
  const configs = await getServiceConfigs();
  const clients = readClients();
  const reads = await Promise.all(
    SERVICES.map(async (id) => {
      const config = configs.find((c) => c.id === id);
      if (!config?.active || (await getServiceSecret(id)) == null) return null;
      const [queue, imported] = await Promise.all([readQueue(id), importsToday(id)]);
      const source: DownloadSource = { id, name: config.name, ok: !queue.error, ...(queue.error ? { error: queue.error } : {}) };
      return { source, items: queue.items, imported };
    }),
  );
  const configured = reads.filter((r) => r !== null);
  const index = await clients;
  return {
    items: configured.flatMap((r) => r.items).map((item) => withClient(item, index.find(item))),
    sources: configured.map((r) => r.source),
    importedToday: configured.reduce((sum, r) => sum + r.imported, 0),
  };
}

async function readQueue(id: ArrId): Promise<{ items: DownloadItem[]; error?: string }> {
  try {
    return { items: toItems(id, await arrQueueAll(id)) };
  } catch (e) {
    console.warn(`[downloads] ${e instanceof Error ? e.message : String(e)}`);
    return { items: [], error: shortReason(e) };
  }
}

/** The upstream's message carries its URL, so only one of these leaves the server. */
function shortReason(e: unknown): string {
  if (!(e instanceof IntegrationError)) return "could not be read";
  if (e.status === 401 || e.status === 403) return "sign-in was refused";
  if (e.status) return `answered with an error (${e.status})`;
  return /abort|timeout|timed out/i.test(e.message) ? "did not answer in time" : "could not be reached";
}

async function importsToday(id: ArrId): Promise<number> {
  try {
    const midnight = new Date().setHours(0, 0, 0, 0);
    const events = await arrHistory(id, HISTORY_PAGE);
    return events.filter((e) => e.event === "imported" && Date.parse(e.when) >= midnight).length;
  } catch {
    return 0;
  }
}

export function toItems(serviceId: ArrId, records: ArrQueueEntry[]): DownloadItem[] {
  const groups = new Map<string, ArrQueueEntry[]>();
  for (const r of asImported(serviceId, records)) {
    const key = `${serviceId}:${r.downloadId || `q${r.id}`}`;
    const group = groups.get(key);
    if (group) group.push(r);
    else groups.set(key, [r]);
  }
  return [...groups].map(([key, group]) => toItem(serviceId, key, group));
}

/** One item for the records of one download. Size, progress and time come from one of them. */
function toItem(serviceId: ArrId, key: string, group: ArrQueueEntry[]): DownloadItem {
  const states = group.map(stateOf);
  const worst = ["attention", "importing"].map((s) => states.indexOf(s as DownloadState)).find((i) => i >= 0) ?? 0;
  const lead = group[worst];
  const state = states[worst];
  const media = lead.movie ?? lead.series;
  const size = lead.size ?? 0;
  const left = Math.min(size, Math.max(0, lead.sizeleft ?? size));
  const done = Date.parse(lead.estimatedCompletionTime ?? "");
  return {
    key,
    serviceId,
    queueIds: group.map((r) => r.id),
    downloadId: lead.downloadId || undefined,
    title: media?.title || lead.title || "Unknown",
    ...(serviceId === "sonarr" ? { seasons: seasonsOf(group) } : {}),
    subtitle: serviceId === "radarr" ? lead.movie?.year?.toString() : episodeLabel(group),
    release: lead.title ?? "",
    tmdbId: media?.tmdbId || undefined,
    tvdbId: lead.series?.tvdbId || undefined,
    art: media ? arrPoster(serviceId, media) : undefined,
    quality: lead.quality?.quality?.name,
    clientName: lead.downloadClient || undefined,
    indexer: lead.indexer || undefined,
    protocol: lead.protocol || undefined,
    pct: fmtPercent(size - left, size),
    sizeBytes: size,
    leftBytes: left,
    etaSec: Number.isNaN(done) ? undefined : Math.max(0, Math.round((done - Date.now()) / 1000)),
    state,
    problem: state === "attention" ? problemOf(lead) : undefined,
    ...(group.some((r, i) => states[i] === "attention" && stalledOrFailed(r)) ? { retryable: true } : {}),
    ...(lead.downloadId && group.some((r, i) => states[i] === "attention" && AWAITS_IMPORT.includes(r.trackedDownloadState ?? "")) ? { importable: true } : {}),
  };
}

const ATTENTION_STATES = ["importBlocked", "failed", "failedPending", "ignored"];
const AWAITS_IMPORT = ["importBlocked", "importPending"];
const IMPORTING_STATES = ["importPending", "importing", "imported"];
/** Queue `status` values that mean the download has not started. */
const DELAYED = ["delay", "fallback", "downloadClientUnavailable"];
/** Queue `status` values that are stuck even when the tracked state says nothing. */
const STUCK = ["failed", "warning"];

function stateOf(r: ArrQueueEntry): DownloadState {
  const tracked = r.trackedDownloadState ?? "";
  const flagged = r.trackedDownloadStatus === "warning" || r.trackedDownloadStatus === "error";
  // An imported record can keep its old warning.
  if (tracked !== "imported" && (flagged || ATTENTION_STATES.includes(tracked) || STUCK.includes(r.status ?? ""))) return "attention";
  // Finished in the client and not imported yet.
  if (IMPORTING_STATES.includes(tracked) || r.status === "completed") return "importing";
  if (DELAYED.includes(r.status ?? "")) return "delayed";
  if (r.status === "paused") return "paused";
  if (r.status === "queued") return "queued";
  return "downloading";
}

/** Stuck while fetching, or failed: another release can help. One that is only waiting to be added can't. */
function stalledOrFailed(r: ArrQueueEntry): boolean {
  const tracked = r.trackedDownloadState ?? "";
  if (tracked === "failed" || tracked === "failedPending" || r.status === "failed") return true;
  return r.status !== "completed" && !IMPORTING_STATES.includes(tracked) && !ATTENTION_STATES.includes(tracked);
}

/** The first status message; a title alone is usually just the file's name. Links are cut out. */
function problemOf(r: ArrQueueEntry): string | undefined {
  const messages = r.statusMessages ?? [];
  const text = messages.flatMap((m) => m.messages ?? []).find(Boolean) || messages.find((m) => m.title)?.title || r.errorMessage;
  return text?.replace(/\b(?:https?:\/\/|magnet:)\S+/gi, "…") || undefined;
}

const pad = (n: number) => String(n).padStart(2, "0");

function seasonsOf(group: ArrQueueEntry[]): number[] {
  return [...new Set(group.map((r) => r.episode?.seasonNumber ?? r.seasonNumber).filter((n) => n != null))];
}

function episodeLabel(group: ArrQueueEntry[]): string | undefined {
  const seasons = seasonsOf(group);
  if (group.length === 1) {
    const { seasonNumber, episodeNumber } = group[0].episode ?? {};
    if (seasonNumber != null && episodeNumber != null) return `S${pad(seasonNumber)}E${pad(episodeNumber)}`;
    return seasons.length ? `Season ${seasons[0]}` : undefined;
  }
  const where = seasons.length === 1 ? `Season ${seasons[0]}` : seasons.length ? `${seasons.length} seasons` : undefined;
  const count = `${group.length} episodes`;
  return where ? `${where}, ${count}` : count;
}
