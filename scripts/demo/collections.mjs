/**
 * The demo's film series: what its Radarr lists as collections, and what its Seerr says of one.
 * All movies are from ./catalog.mjs; which of them are here follows from their state there.
 */
import { titleById } from "./catalog.mjs";

/** `id` is the collection's (fake) TMDB id. */
const COLLECTIONS = [
  { id: 8801, title: "The Quay Mysteries", overview: "A harbour pilot, a lit street and a ferry that should not exist: three cases along one strait.", movies: [9108, 9101, 9103] },
  { id: 8802, title: "The Tidewater Maps", overview: "Surveyors and heirs follow coastlines that will not stay put.", movies: [9102, 9106] },
  { id: 8803, title: "Night Lines", overview: "Signals, sleeper trams and a diner that never closes.", movies: [9111, 9104, 9110] },
  { id: 8804, title: "Harvest Years", overview: "One farm, one workshop and the seasons between them.", movies: [9105, 9109] },
];

/** What a Radarr movie record says of its series, or undefined. */
export function collectionOf(tmdbId) {
  const found = COLLECTIONS.find((c) => c.movies.includes(tmdbId));
  return found && { title: found.title, tmdbId: found.id };
}

/** Radarr's GET /api/v3/collection. */
export function radarrCollections() {
  return COLLECTIONS.map((c) => ({
    id: c.id,
    tmdbId: c.id,
    title: c.title,
    overview: c.overview,
    images: [],
    movies: c.movies.map((id) => {
      const t = titleById(id);
      return { tmdbId: t.tmdbId, title: t.title, year: t.year, images: [{ coverType: "poster", url: `/MediaCover/${id}/poster.jpg` }] };
    }),
  }));
}

/** Seerr's collection/{id} (below /api/v1/); undefined for any other path. `result` makes a title into a part. */
export function seerrCollection(path, result) {
  const id = Number(/^collection\/(\d+)$/.exec(path)?.[1]);
  const found = COLLECTIONS.find((c) => c.id === id);
  return found && { id, name: found.title, overview: found.overview, parts: found.movies.map((m) => result(titleById(m))) };
}
