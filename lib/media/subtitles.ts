// ============================================================
// AERIE — a title's subtitles, read from Bazarr (server-only)
// Radarr's and Sonarr's ids are found here from the TMDB or TVDB
// id; the browser never sends one.
// ============================================================
import "server-only";
import { arrGet } from "@/lib/integrations/clients/arr";
import {
  bazarrEpisodes,
  bazarrMovie,
  type BazarrLanguage,
  type BazarrTarget,
} from "@/lib/integrations/clients/bazarrSubtitles";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import type { MissingSubtitle, SubtitleItem } from "@/lib/media/subtitleTypes";
import type { TitleKind } from "@/lib/media/titleTypes";

const TIMEOUT_MS = 8_000;

export interface Missing extends MissingSubtitle {
  code2: string;
  forced: boolean;
  hi: boolean;
}

export interface FoundItem extends SubtitleItem {
  missing: Missing[];
  target: BazarrTarget;
}

export type SubtitleRead =
  | { state: "off" }
  | { state: "down"; service: "radarr" | "sonarr" | "bazarr" }
  | { state: "ok"; title: string; items: FoundItem[] };

const on = (value: boolean | string | undefined) => value === true || String(value).toLowerCase() === "true";

const languageNames = new Intl.DisplayNames(["en"], { type: "language", fallback: "code" });

function nameOf(l: BazarrLanguage): string | undefined {
  let name = l.name;
  if (!name && l.code2 && /^[a-z]{2,3}$/.test(l.code2)) name = languageNames.of(l.code2);
  if (!name) return undefined;
  return on(l.hi) ? `${name} (hearing impaired)` : on(l.forced) ? `${name} (forced)` : name;
}

export function missingOf(list: BazarrLanguage[] | undefined): Missing[] {
  const found = (list ?? []).flatMap((l) => {
    const name = nameOf(l);
    if (!name || !l.code2) return [];
    const [forced, hi] = [on(l.forced), on(l.hi)];
    return [{ key: `${l.code2}${hi ? ":hi" : forced ? ":forced" : ""}`, code2: l.code2, forced, hi, name }];
  });
  return [...new Map(found.map((m) => [m.key, m])).values()];
}

const hasOf = (list: BazarrLanguage[] | undefined): string[] =>
  [...new Set((list ?? []).flatMap((l) => nameOf(l) ?? []))].sort((a, b) => a.localeCompare(b));

async function configured(...ids: string[]): Promise<boolean> {
  const configs = await getServiceConfigs();
  const each = await Promise.all(
    ids.map(async (id) => configs.some((c) => c.id === id && c.active) && (await getServiceSecret(id)) != null),
  );
  return each.every(Boolean);
}

/** A movie's subtitles (by TMDB id), or those of one season of a series (by TVDB id). */
export async function readSubtitles(kind: TitleKind, id: number, season?: number): Promise<SubtitleRead> {
  const arr = kind === "movie" ? "radarr" : "sonarr";
  if (!(await configured("bazarr", arr))) return { state: "off" };

  let record: { id: number; title?: string } | undefined;
  try {
    const path = kind === "movie" ? `/api/v3/movie?tmdbId=${id}` : `/api/v3/series?tvdbId=${id}`;
    [record] = await arrGet<{ id: number; title?: string }[]>(arr, path, TIMEOUT_MS);
  } catch (e) {
    console.warn(`[subtitles] ${arr}: ${e instanceof Error ? e.message : String(e)}`);
    return { state: "down", service: arr };
  }
  const title = record?.title ?? "";
  if (!record) return { state: "ok", title, items: [] };

  try {
    if (kind === "movie") {
      const movie = await bazarrMovie(record.id);
      const items: FoundItem[] = movie
        ? [{ has: hasOf(movie.subtitles), missing: missingOf(movie.missing_subtitles), target: { radarrId: record.id } }]
        : [];
      return { state: "ok", title, items };
    }
    const seriesId = record.id;
    const items = (await bazarrEpisodes(seriesId))
      .filter((e) => e.season === season)
      .sort((a, b) => a.episode - b.episode)
      .map((e) => ({
        episode: e.episode,
        has: hasOf(e.subtitles),
        missing: missingOf(e.missing_subtitles),
        target: { seriesId, episodeId: e.sonarrEpisodeId },
      }));
    return { state: "ok", title, items };
  } catch (e) {
    console.warn(`[subtitles] bazarr: ${e instanceof Error ? e.message : String(e)}`);
    return { state: "down", service: "bazarr" };
  }
}
