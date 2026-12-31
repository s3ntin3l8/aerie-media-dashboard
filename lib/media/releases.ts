// ============================================================
// AERIE — search and grab releases in Radarr and Sonarr (server-only)
// A search asks every indexer live, so it runs as a job the page asks
// about. What the upstream said about a release stays here; the browser
// gets a search id and indexes. Callers check `library` write first.
// ============================================================
import "server-only";
import { randomUUID } from "node:crypto";
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, tagFor } from "@/lib/data/redact";
import { arrGet, arrSend } from "@/lib/integrations/clients/arr";
import { IntegrationError } from "@/lib/integrations/http";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { arrFor, bustMonitoring, findEpisodes, findRecord, NotThere, targetName, type ArrId } from "@/lib/media/monitoring";
import type { MonitorTarget } from "@/lib/media/monitorTypes";
import { MAX_RELEASES, type GrabResult, type Release, type ReleaseSearch } from "@/lib/media/releaseTypes";
import type { AppUser } from "@/lib/types";

const SEARCH_TIMEOUT_MS = 120_000;
/** Radarr and Sonarr fetch the torrent or NZB from the indexer before they answer. */
const GRAB_TIMEOUT_MS = 45_000;
/** How long one request waits for a running search: well under a proxy's 60 seconds. */
export const WAIT_MS = 20_000;
/** Radarr and Sonarr keep their results for 30 minutes. */
export const KEEP_MS = 25 * 60_000;
export const MAX_SEARCHES = 40;

const AGAIN = "Search again.";

/** Which episodes a release of Sonarr says it holds. */
export interface Covers {
  fullSeason?: boolean;
  episodes: number[];
}

interface Held {
  release: Release;
  guid: string;
  indexerId: number;
  covers: Covers;
}

interface Job {
  userId: string;
  target: MonitorTarget;
  /** When the search began; once it has ended, when it ended. */
  at: number;
  held?: Held[];
  error?: string;
  settled: Promise<void>;
}

// One store per process: Next loads server actions and route handlers as separate modules.
const shared = globalThis as typeof globalThis & {
  __aerieReleases?: { jobs: Map<string, Job>; running: Map<string, Promise<Held[]>> };
};
const { jobs, running } = (shared.__aerieReleases ??= { jobs: new Map(), running: new Map() });

interface ArrRelease {
  guid?: string;
  indexerId?: number;
  title?: string;
  indexer?: string;
  protocol?: string;
  ageMinutes?: number;
  size?: number;
  seeders?: number;
  quality?: { quality?: { name?: string } };
  customFormats?: { name?: string }[];
  customFormatScore?: number;
  languages?: { name?: string }[];
  rejected?: boolean;
  rejections?: (string | { reason?: string })[];
  infoHash?: string;
  downloadUrl?: string;
  magnetUrl?: string;
  infoUrl?: string;
  commentUrl?: string;
  fullSeason?: boolean;
  episodeNumbers?: number[];
  mappedEpisodeNumbers?: number[];
}

/** Text from upstream, without addresses, keys, or any of `secrets`. */
function scrub(text: string, secrets: (string | undefined)[] = []): string {
  let out = text;
  for (const secret of secrets) if (secret && secret.length >= 8) out = out.split(secret).join("[redacted]");
  return safeErrorText(out.replace(/magnet:[^\s"'<>]+/gi, "[url]"));
}

/** Why an upstream call failed, safe to log and to show an admin. */
function reason(e: unknown, secrets: string[] = []): string {
  if (!(e instanceof IntegrationError)) return scrub(e instanceof Error ? e.message : String(e), secrets);
  if (e.detail) return scrub(e.detail, secrets);
  if (e.status) return `${e.service} answered HTTP ${e.status}.`;
  if (/abort/i.test(e.message)) return `${e.service} took too long to answer.`;
  // A parse error quotes the answer, which is full of download addresses.
  if (/JSON/.test(e.message)) return `${e.service} sent an answer that couldn't be read.`;
  return scrub(e.message, secrets);
}

/** The reason for an admin, plain words for everyone else. */
const words = (user: AppUser, fallback: string, why: string) =>
  user.role === "admin" ? `${fallback} ${why}` : `${fallback} Please try again.`;

const names = (list: { name?: string }[] | undefined, secrets: (string | undefined)[]) =>
  (list ?? []).flatMap((x) => (x.name ? [scrub(x.name, secrets)] : []));

/** The only place a release is turned into what the browser gets: field by field, never spread. */
function hold(list: ArrRelease[]): Held[] {
  return list
    .filter((r): r is ArrRelease & { guid: string; indexerId: number } => !!r.guid && typeof r.indexerId === "number")
    .slice(0, MAX_RELEASES)
    .map((r, index) => {
      const secrets = [r.guid, r.infoHash, r.downloadUrl, r.magnetUrl, r.infoUrl, r.commentUrl];
      const rejections = (r.rejections ?? []).flatMap((x) => {
        const text = typeof x === "string" ? x : x.reason;
        return text ? [scrub(text, secrets)] : [];
      });
      return {
        guid: r.guid,
        indexerId: r.indexerId,
        covers: {
          ...(typeof r.fullSeason === "boolean" ? { fullSeason: r.fullSeason } : {}),
          episodes: (r.mappedEpisodeNumbers?.length ? r.mappedEpisodeNumbers : (r.episodeNumbers ?? [])).filter((n) => Number.isInteger(n)),
        },
        release: {
          index,
          title: scrub(r.title ?? "Untitled release", secrets),
          indexer: scrub(r.indexer ?? "Unknown indexer", secrets),
          protocol: r.protocol === "torrent" || r.protocol === "usenet" ? r.protocol : "unknown",
          ageMinutes: Math.max(0, Math.round(r.ageMinutes ?? 0)),
          size: r.size ?? 0,
          ...(r.protocol === "torrent" && typeof r.seeders === "number" ? { seeders: r.seeders } : {}),
          quality: scrub(r.quality?.quality?.name ?? "Unknown", secrets),
          customFormats: names(r.customFormats, secrets),
          customFormatScore: r.customFormatScore ?? 0,
          languages: names(r.languages, secrets),
          rejected: r.rejected === true || rejections.length > 0,
          rejections,
        },
      };
    });
}

/** One upstream search for everyone who asks for the same thing while it runs. */
function ask(service: ArrId, query: string): Promise<Held[]> {
  const key = `${service}:${query}`;
  let run = running.get(key);
  if (!run) {
    run = arrGet<ArrRelease[]>(service, `/api/v3/release?${query}`, SEARCH_TIMEOUT_MS)
      .then((list) => hold(list ?? []))
      .catch((e: unknown) => {
        const why = reason(e);
        console.warn(`[releases] search: ${logText(why)}`);
        throw new Error(why);
      })
      .finally(() => running.delete(key));
    running.set(key, run);
  }
  return run;
}

const ended = (job: Job) => job.held !== undefined || job.error !== undefined;
const expired = (job: Job) => ended(job) && Date.now() - job.at > KEEP_MS;

/** Drop what is too old, then until there is room for one more: the oldest finished search, else the oldest. */
function makeRoom(): void {
  for (const [id, job] of jobs) if (expired(job)) jobs.delete(id);
  const oldest = [...jobs].sort(([, a], [, b]) => Number(!ended(a)) - Number(!ended(b)));
  for (const [id] of oldest) {
    if (jobs.size < MAX_SEARCHES) break;
    jobs.delete(id);
  }
}

/** The person's own search, still kept. */
function jobOf(user: AppUser, searchId: string): Job | undefined {
  const job = jobs.get(searchId);
  return job && job.userId === user.id && !expired(job) ? job : undefined;
}

/**
 * Start searching for a movie, a season or (with one episode number) an episode, and wait a
 * while for the answer. Throws NotThere when the title is no longer what the browser showed.
 */
export async function searchReleases(user: AppUser, target: MonitorTarget): Promise<ReleaseSearch> {
  if (target.kind === "series" && (target.season === undefined || (target.episodes && target.episodes.length !== 1))) {
    return { status: "failed", message: "Choose one season or one episode to search." };
  }
  const service = arrFor(target);
  let query: string;
  try {
    const record = await findRecord(target);
    if (target.kind === "movie") query = `movieId=${record.id}`;
    else if (target.episodes) query = `episodeId=${(await findEpisodes(record.id, target.season!, target.episodes))[0]}`;
    else query = `seriesId=${record.id}&seasonNumber=${target.season}`;
  } catch (e) {
    if (e instanceof NotThere) throw e;
    const why = reason(e);
    console.warn(`[releases] search: ${logText(why)}`);
    return { status: "failed", message: words(user, "The search couldn't be started.", why) };
  }

  makeRoom();
  const searchId = randomUUID();
  const job: Job = { userId: user.id, target, at: Date.now(), settled: Promise.resolve() };
  job.settled = ask(service, query).then(
    (held) => {
      job.held = held;
      job.at = Date.now();
    },
    (e: Error) => {
      job.error = e.message;
      job.at = Date.now();
    },
  );
  jobs.set(searchId, job);
  return readReleaseSearch(user, searchId);
}

/** How a search is going; waits up to WAIT_MS for one that is still running. */
export async function readReleaseSearch(user: AppUser, searchId: string): Promise<ReleaseSearch> {
  const job = jobOf(user, searchId);
  if (!job) return { status: "expired", message: AGAIN };
  let timer: NodeJS.Timeout | undefined;
  await Promise.race([job.settled, new Promise<void>((resolve) => (timer = setTimeout(resolve, WAIT_MS)))]);
  clearTimeout(timer);
  if (job.error !== undefined) return { status: "failed", message: words(user, "The search failed.", job.error) };
  if (!job.held) return { status: "searching", searchId };
  const service = arrFor(job.target);
  const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));
  return { status: "done", searchId, service: tagFor(service, hidden), releases: job.held.map((h) => h.release) };
}

/** A grab that failed, already without anything secret: this is what the operations log keeps. */
export class GrabFailed extends Error {
  constructor(
    message: string,
    public status?: number,
  ) {
    super(message);
  }
}

/** The one write of a grab. Throws GrabFailed. */
async function sendGrab(service: ArrId, held: Held): Promise<void> {
  try {
    await arrSend(service, "POST", "/api/v3/release", { guid: held.guid, indexerId: held.indexerId }, GRAB_TIMEOUT_MS);
  } catch (e) {
    throw new GrabFailed(reason(e, [held.guid]), e instanceof IntegrationError ? e.status : undefined);
  }
}

/**
 * A release of the person's own search, for replacing a file with it; undefined once it is gone.
 * `send` grabs it (call it inside runOperation()), `forget` drops a search Radarr or Sonarr no longer has.
 */
export function releaseToReplace(user: AppUser, searchId: string, index: number) {
  const job = jobOf(user, searchId);
  const held = job?.held?.[index];
  if (!job || !held) return undefined;
  return {
    target: job.target,
    release: held.release,
    covers: held.covers,
    send: () => sendGrab(arrFor(job.target), held),
    forget: () => void jobs.delete(searchId),
  };
}

/** What a search of the person's own is looking for; undefined once it is gone. */
export const searchTarget = (user: AppUser, searchId: string): MonitorTarget | undefined => jobOf(user, searchId)?.target;

/** Whether a release search of the person's own is still kept. */
export const searchKept = (user: AppUser, searchId: string) => jobOf(user, searchId)?.held !== undefined;

/** What a release of the person's own search is for and is called; undefined once it is gone. */
export function heldRelease(user: AppUser, searchId: string, index: number): { target: MonitorTarget; title: string } | undefined {
  const job = jobOf(user, searchId);
  const held = job?.held?.[index];
  return job && held ? { target: job.target, title: held.release.title } : undefined;
}

/** Hand one release of a search to the download client. Never throws for what a person can act on. */
export async function grabRelease(user: AppUser, input: unknown): Promise<GrabResult> {
  const { searchId, index, force } = (input ?? {}) as Record<string, unknown>;
  const invalid: GrabResult = { ok: false, message: "That release can't be grabbed." };
  if (typeof searchId !== "string" || typeof index !== "number" || !Number.isInteger(index)) return invalid;
  const job = jobOf(user, searchId);
  if (!job?.held) return { ok: false, searchAgain: true, message: AGAIN };
  const held = job.held[index];
  if (!held) return invalid;
  if (held.release.rejected && force !== true) return { ok: false, rejected: true, message: "This release was rejected." };

  const service = arrFor(job.target);
  let recordId: number | undefined;
  try {
    const record = await findRecord(job.target);
    recordId = record.id;
    await runOperation(
      {
        action: "Grab release",
        serviceId: service,
        target: `${targetName(job.target, record)}: ${held.release.title}`,
        section: "library",
      },
      () => sendGrab(service, held),
    );
    return { ok: true };
  } catch (e) {
    if (e instanceof NotThere) return { ok: false, message: e.message };
    // The *arr no longer has it.
    if (e instanceof GrabFailed && e.status === 404) {
      jobs.delete(searchId);
      return { ok: false, searchAgain: true, message: AGAIN };
    }
    const why = e instanceof GrabFailed ? e.message : reason(e, [held.guid]);
    console.warn(`[releases] grab: ${logText(why)}`);
    return { ok: false, message: words(user, "The release couldn't be grabbed.", why) };
  } finally {
    // Also after a failure: a timed-out write may still have happened.
    if (recordId !== undefined) bustMonitoring(job.target, recordId);
  }
}
