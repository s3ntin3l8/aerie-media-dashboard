// ============================================================
// AERIE — what a search adds to Overseerr's results (server-only)
// Episode counts, the library's quality and how far a download is.
// All of it is extra: a slow or failing Radarr or Sonarr leaves it
// out and never delays or fails the answer. Only a resolution and a
// percentage leave here, never a release, client or indexer.
// ============================================================
import "server-only";
import { arrMovieIndexes, sonarrSeasonQuality } from "@/lib/integrations/clients";
import { getServiceConfigs } from "@/lib/integrations/registry";
import { withEpisodeCounts } from "@/lib/data/episodes";
import { getDownloads } from "@/lib/media/downloads";
import type { DownloadItem } from "@/lib/media/downloadTypes";
import type { DiscoverItem } from "@/lib/types";

export const EXTRA_WAIT_MS = 1_500;

function within<T>(work: Promise<T>, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), EXTRA_WAIT_MS);
    work
      .catch(() => fallback)
      .then((value) => {
        clearTimeout(timer);
        resolve(value);
      });
  });
}

/** "2160p Blu-ray" → "4K"; undefined when no resolution is named. */
function resolution(label: string | undefined): string | undefined {
  const lines = Number(/(\d{3,4})p/.exec(label ?? "")?.[1]);
  if (!lines) return undefined;
  return lines >= 2000 ? "4K" : `${lines}p`;
}

/** Quality by title id. A series has one only when all its seasons share it. */
async function qualities(items: DiscoverItem[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const here = items.filter((i) => i.state === "available");
  if (here.length === 0) return out;
  const on = new Set((await getServiceConfigs()).filter((c) => c.active).map((c) => c.id));
  const movies = on.has("radarr") ? here.filter((i) => i.kind === "movie") : [];
  const series = on.has("sonarr") ? here.filter((i) => i.kind === "series" && i.arrId != null) : [];
  // Each answer is kept as it comes, so one slow series doesn't cost the others theirs.
  const reads = series.map(async (item) => {
    const found = (await sonarrSeasonQuality(item.arrId!)).map((s) => resolution(s.label));
    if (found[0] && found.every((q) => q === found[0])) out.set(`series:${item.id}`, found[0]);
  });
  if (movies.length > 0) {
    reads.push(
      arrMovieIndexes().then(({ fileIndex }) => {
        for (const item of movies) {
          const q = resolution(fileIndex.get(Number(item.id))?.label);
          if (q) out.set(`movie:${item.id}`, q);
        }
      }),
    );
  }
  await within(Promise.allSettled(reads), []);
  return out;
}

/** Downloads that are moving or about to; a stuck one has no honest percentage. */
const MOVING = new Set<DownloadItem["state"]>(["downloading", "queued", "delayed", "paused", "importing"]);

function progressOf(item: DiscoverItem, downloads: DownloadItem[]): number | undefined {
  // Movie and series ids can collide, so the service must match too.
  const service = item.kind === "movie" ? "radarr" : "sonarr";
  const mine = downloads.filter((d) => d.serviceId === service && d.tmdbId === Number(item.id) && MOVING.has(d.state));
  const size = mine.reduce((sum, d) => sum + d.sizeBytes, 0);
  if (!size) return undefined;
  const left = mine.reduce((sum, d) => sum + d.leftBytes, 0);
  return Math.round(((size - left) / size) * 100) || undefined;
}

const COMING = new Set<DiscoverItem["state"]>(["approved", "processing"]);
const REQUEST_STATES = new Set<DiscoverItem["state"]>(["pending", "approved", "processing", "declined", "failed"]);

/**
 * `requests` and `library`: what the person may read. Without `requests` nothing says a title was asked
 * for; without `library` the answer doesn't say in which quality it is here.
 */
export async function searchAnswers(found: DiscoverItem[], { requests, library }: { requests: boolean; library: boolean }): Promise<DiscoverItem[]> {
  const items = requests ? found : found.map((i) => (REQUEST_STATES.has(i.state) ? { ...i, state: null } : i));
  const [counted, quality, downloads] = await Promise.all([
    within<DiscoverItem[]>(withEpisodeCounts(items), items),
    library ? qualities(items).catch(() => new Map<string, string>()) : new Map<string, string>(),
    items.some((i) => COMING.has(i.state))
      ? within(getDownloads().then((d) => d.items), [] as DownloadItem[])
      : Promise.resolve([] as DownloadItem[]),
  ]);
  return counted.map((item) => {
    const q = quality.get(`${item.kind}:${item.id}`);
    const progress = COMING.has(item.state) ? progressOf(item, downloads) : undefined;
    return { ...item, ...(q ? { quality: q } : {}), ...(progress ? { progress } : {}) };
  });
}
