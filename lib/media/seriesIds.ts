// ============================================================
// AERIE — a series' TVDB id, for the link to its page (server-only)
// Sonarr's records answer for the whole list at once; a series it
// doesn't hold is asked of Overseerr, once per title, and the answer
// (also "there is none") is kept. A list is polled every few seconds,
// so it never costs an upstream call per row per poll, and it never
// waits longer than `waitMs`: what comes later is there next time.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import { cached } from "@/lib/integrations/clients/cache";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { serviceClient } from "@/lib/integrations/serviceClient";
import { IntegrationError } from "@/lib/integrations/http";
import type { MediaKind } from "@/lib/types";

const SONARR_TTL = 10 * 60_000;
const FOUND_TTL = 24 * 3_600_000;
const NONE_TTL = 3_600_000;
const FAILED_TTL = 60_000;
const CONCURRENCY = 4;
const MAX_KEPT = 2000;

interface Index {
  byTmdb: Map<number, number>;
  /** null: two series of that name, so the name says nothing. */
  byTitle: Map<string, number | null>;
}

const plain = (title: string) => title.replace(/\s*\(\d{4}\)\s*$/, "").trim().toLowerCase();

async function on(id: "sonarr" | "overseerr"): Promise<boolean> {
  const configs = await getServiceConfigs();
  return configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null;
}

function sonarrIndex(): Promise<Index> {
  return cached("title:seriesids:sonarr", SONARR_TTL, async () => {
    const list = await arrGet<{ tvdbId?: number; tmdbId?: number; title?: string }[]>("sonarr", "/api/v3/series", 10_000);
    const index: Index = { byTmdb: new Map(), byTitle: new Map() };
    for (const s of list) {
      if (!s.tvdbId) continue;
      if (s.tmdbId) index.byTmdb.set(s.tmdbId, s.tvdbId);
      if (s.title) {
        const name = plain(s.title);
        index.byTitle.set(name, index.byTitle.has(name) ? null : s.tvdbId);
      }
    }
    return index;
  });
}

async function readIndex(): Promise<Index | null> {
  try {
    return await sonarrIndex();
  } catch {
    return null;
  }
}

// ── Overseerr, one series at a time ─────────────────────────

const answers = new Map<number, { until: number; tvdbId: number | null }>();
const inflight = new Map<number, Promise<void>>();
const queue: (() => Promise<void>)[] = [];
let active = 0;

function pump(): void {
  while (active < CONCURRENCY && queue.length > 0) {
    active++;
    void queue.shift()!().finally(() => {
      active--;
      pump();
    });
  }
}

function keep(tmdbId: number, tvdbId: number | null, ttl: number): void {
  if (answers.size >= MAX_KEPT && !answers.has(tmdbId)) answers.delete(answers.keys().next().value!);
  answers.set(tmdbId, { until: Date.now() + ttl, tvdbId });
}

async function ask(tmdbId: number): Promise<void> {
  try {
    const { baseUrl, apiKey, json } = await serviceClient("overseerr");
    const tv = await json<{ externalIds?: { tvdbId?: number }; mediaInfo?: { tvdbId?: number } }>(`${baseUrl}/api/v1/tv/${tmdbId}`, {
      service: "overseerr",
      headers: { "X-Api-Key": apiKey },
      timeoutMs: 8_000,
    });
    const tvdbId = tv.externalIds?.tvdbId || tv.mediaInfo?.tvdbId || null;
    keep(tmdbId, tvdbId, tvdbId ? FOUND_TTL : NONE_TTL);
  } catch (e) {
    keep(tmdbId, null, e instanceof IntegrationError && e.status === 404 ? NONE_TTL : FAILED_TTL);
  }
}

function lookUp(tmdbId: number): Promise<void> {
  let running = inflight.get(tmdbId);
  if (!running) {
    running = new Promise<void>((resolve) => {
      queue.push(() => ask(tmdbId).finally(() => {
        inflight.delete(tmdbId);
        resolve();
      }));
    });
    inflight.set(tmdbId, running);
    pump();
  }
  return running;
}

/** Tests only. */
export function clearSeriesIds(): void {
  answers.clear();
  inflight.clear();
  queue.length = 0;
  active = 0;
}

// ── For lists ───────────────────────────────────────────────

/** What a row knows of a series; null for anything that isn't one. */
export type SeriesKey = { tmdbId?: number; title?: string } | null;

async function resolve(keys: SeriesKey[]): Promise<(number | undefined)[]> {
  // A series' page needs Sonarr: without it there is nothing to link to, whatever Overseerr knows.
  if (keys.every((k) => !k) || !(await on("sonarr").catch(() => false))) return keys.map(() => undefined);
  const index = await readIndex();
  const fromIndex = (k: NonNullable<SeriesKey>) =>
    (k.tmdbId ? index?.byTmdb.get(k.tmdbId) : undefined) ?? (k.tmdbId || !k.title ? undefined : (index?.byTitle.get(plain(k.title)) ?? undefined));

  const unknown = [
    ...new Set(
      keys.flatMap((k) => (k?.tmdbId && !fromIndex(k) && !((answers.get(k.tmdbId)?.until ?? 0) > Date.now()) ? [k.tmdbId] : [])),
    ),
  ];
  if (unknown.length > 0 && (await on("overseerr").catch(() => false))) await Promise.all(unknown.map(lookUp));
  return keys.map((k) => (k ? (fromIndex(k) ?? (k.tmdbId ? (answers.get(k.tmdbId)?.tvdbId ?? undefined) : undefined)) : undefined));
}

/** The same rows with `tvdbId` where one could be found. Never throws. */
export async function withSeriesIds<T extends { tvdbId?: number }>(items: T[], keyOf: (item: T) => SeriesKey, waitMs = 1_500): Promise<T[]> {
  const keys = items.map((item) => (item.tvdbId ? null : keyOf(item)));
  let timer: ReturnType<typeof setTimeout> | undefined;
  const late = new Promise<null>((done) => {
    timer = setTimeout(() => done(null), waitMs);
  });
  const ids = await Promise.race([resolve(keys).catch(() => null), late]);
  clearTimeout(timer);
  if (!ids) return items;
  return items.map((item, i) => (ids[i] ? { ...item, tvdbId: ids[i] } : item));
}

/** A title from Overseerr: its id is the TMDB id. */
export const discoverSeries = (item: { id: string; kind: MediaKind }): SeriesKey =>
  item.kind === "series" ? { tmdbId: Number(item.id) } : null;

/** A row that carries its TMDB id beside its kind. */
export const tmdbSeries = (item: { tmdbId?: number; kind: MediaKind }): SeriesKey =>
  item.kind === "series" && item.tmdbId ? { tmdbId: item.tmdbId } : null;

/** A row a media server names only by the show's title. */
export const namedSeries = (item: { title: string; kind: MediaKind }): SeriesKey =>
  item.kind === "series" ? { title: item.title } : null;
