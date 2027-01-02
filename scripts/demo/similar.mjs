/**
 * What the demo's Overseerr names as going with a title, for Harbour Lights and for the movie 9104.
 * All from ./catalog.mjs; any other title has none.
 */
import { titleById } from "./catalog.mjs";

const LIKE = {
  "tv/9201": [9208, 9202, 9108, 9103, 9209, 9207],
  "movie/9104": [9103, 9111, 9202, 9101, 9208, 9110],
};

/** The answer for `path` (below /api/v1/), or undefined for any other. */
export function similarLists(path, result) {
  const asked = /^((?:movie|tv)\/\d+)\/recommendations$/.exec(path);
  if (!asked) return undefined;
  const results = (LIKE[asked[1]] ?? []).map((id) => result(titleById(id)));
  return { page: 1, totalPages: 1, results };
}
