/**
 * What the demo's Overseerr answers for looking around: what comes out soon, the genres, and a
 * genre's titles. All from ./catalog.mjs; the release days are counted from the demo's clock.
 */
import { CATALOG, titleById } from "./catalog.mjs";

const DAY = 86_400_000;

/** [title, days from now]: none of these is in the library. */
const SOON = {
  movie: [[9110, 3], [9107, 10], [9109, 24], [9104, 38]],
  tv: [[9210, 17], [9203, 31]],
};

/** TMDB's genre ids, in the order the tiles are shown, each with the title whose picture it takes. */
const GENRES = {
  movie: [
    [18, "Drama", 9105], [9648, "Mystery", 9101], [35, "Comedy", 9110], [878, "Sci-Fi", 9107], [12, "Adventure", 9106],
    [10751, "Family", 9205], [53, "Thriller", 9103], [14, "Fantasy", 9109], [10749, "Romance", 9104],
  ],
  tv: [
    [18, "Drama", 9201], [9648, "Mystery", 9202], [35, "Comedy", 9203], [878, "Sci-Fi", 9207], [16, "Animation", 9205],
    [80, "Crime", 9206], [14, "Fantasy", 9209], [10751, "Family", 9204],
  ],
};

/** So few that a genre with more titles, Drama, has a second page. */
const PAGE = 4;

const day = (ms) => new Date(ms).toISOString().slice(0, 10);

/**
 * The answer for `path` (below /api/v1/), or undefined for any other. `page` counts from 1. `result` makes a title into
 * what Overseerr sends for it, with its state.
 */
export function browseLists(path, now, page, result) {
  const feed = (results, totalPages = 1) => ({ page, totalPages, results });

  const upcoming = /^discover\/(movies|tv)\/upcoming$/.exec(path);
  if (upcoming) {
    const kind = upcoming[1] === "tv" ? "tv" : "movie";
    const dateField = kind === "tv" ? "firstAirDate" : "releaseDate";
    return feed(SOON[kind].map(([tmdbId, days]) => ({ ...result(titleById(tmdbId)), [dateField]: day(now + days * DAY) })));
  }

  const slider = /^discover\/genreslider\/(movie|tv)$/.exec(path);
  if (slider) return GENRES[slider[1]].map(([id, name, tmdbId]) => ({ id, name, backdrops: [`/demo-${tmdbId}.jpg`] }));

  const genre = /^discover\/(movies|tv)\/genre\/(\d+)$/.exec(path);
  if (genre) {
    const kind = genre[1] === "tv" ? "tv" : "movie";
    const name = GENRES[kind].find(([id]) => id === Number(genre[2]))?.[1];
    if (!name) return feed([]);
    const titles = CATALOG.filter((t) => t.type === kind && t.genres.includes(name));
    return feed(titles.slice((page - 1) * PAGE, page * PAGE).map(result), Math.ceil(titles.length / PAGE));
  }
  return undefined;
}
