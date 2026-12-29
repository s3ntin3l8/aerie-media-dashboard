/**
 * The demo's Bazarr (lib/integrations/clients/bazarrSubtitles.ts). Every movie and episode has
 * English and French; German is missing for movies and for every second episode. A movie's id is
 * its TMDB id and a series' too (as in ./library.mjs). A search finds German at once, so a tap in
 * the demo ends well; nothing depends on the clock.
 */
import { PARTIAL, titleById } from "./catalog.mjs";

const EPISODES_PER_SEASON = 10;
const SEASONS = { 9201: 3, [PARTIAL.tmdbId]: 1 };

const lang = (code2, name) => ({ code2, name, forced: false, hi: false });
const ENGLISH = lang("en", "English");
const FRENCH = lang("fr", "French");
const GERMAN = lang("de", "German");

export function createBazarr() {
  /** What a search has fetched: "movie:9104", "episode:9201:302". */
  const fetched = new Set();

  const languages = (key, lacks) => {
    const german = !lacks || fetched.has(key);
    return { subtitles: german ? [ENGLISH, FRENCH, GERMAN] : [ENGLISH, FRENCH], missing_subtitles: german ? [] : [GERMAN] };
  };

  const movie = (id) => ({ radarrId: id, title: titleById(id).title, ...languages(`movie:${id}`, true) });

  const episodes = (seriesId) =>
    Array.from({ length: (SEASONS[seriesId] ?? 1) * EPISODES_PER_SEASON }, (_, i) => {
      const season = Math.floor(i / EPISODES_PER_SEASON) + 1;
      const episode = (i % EPISODES_PER_SEASON) + 1;
      const id = season * 100 + episode;
      return {
        sonarrSeriesId: seriesId,
        sonarrEpisodeId: id,
        season,
        episode,
        ...languages(`episode:${seriesId}:${id}`, episode % 2 === 0),
      };
    });

  return {
    /** `{ status, body }` for a request under /bazarr, undefined when Bazarr has no such address. */
    handle(method, path, q) {
      const ok = (body) => ({ status: 200, body });
      if (method === "PATCH") {
        if (path === "api/movies/subtitles") fetched.add(`movie:${q.get("radarrid")}`);
        else if (path === "api/episodes/subtitles") fetched.add(`episode:${q.get("seriesid")}:${q.get("episodeid")}`);
        else return undefined;
        return { status: 204 };
      }
      if (path === "api/movies") {
        const t = titleById(q.get("radarrid[]"));
        return ok({ data: t?.type === "movie" ? [movie(t.tmdbId)] : [], total: t ? 1 : 0 });
      }
      if (path === "api/episodes") {
        const t = titleById(q.get("seriesid[]"));
        const one = Number(q.get("episodeid[]"));
        const all = t?.type === "tv" ? episodes(t.tmdbId) : [];
        return ok({ data: one ? all.filter((e) => e.sonarrEpisodeId === one) : all });
      }
      if (path === "api/system/jobs") return ok({ data: [] });
      if (path === "api/system/status") return ok({ data: { bazarr_version: "1.5.6" } });
      if (path === "api/episodes/wanted") return ok({ data: [], total: 14 });
      if (path === "api/movies/wanted") {
        const found = [...fetched].filter((key) => key.startsWith("movie:")).length;
        return ok({ data: [], total: Math.max(0, 3 - found) });
      }
      return undefined;
    },
  };
}
