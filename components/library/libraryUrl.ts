// The library's search, chip, genre and order, as the page's address and the API's query say them (client-safe).
import { genreKey } from "@/lib/media/genres";
import { LIBRARY_SORTS, PAGE_SIZE, type LibrarySort } from "@/lib/media/libraryTypes";

export type LibraryView = "all" | "movie" | "series" | "missing" | "cutoff" | "collections";

export interface LibraryState {
  view: LibraryView;
  sort: LibrarySort;
  q: string;
  /** A genre's key; "" for all. */
  genre: string;
}

export const DEFAULT_SORT: LibrarySort = "added";
export const MAX_SEARCH = 200;

/** What the address says (the order: else the remembered one), without anything this person may not ask for. */
export function readState(params: URLSearchParams, write: boolean, remembered?: LibrarySort | null): LibraryState {
  const kind = params.get("kind");
  const filter = params.get("filter");
  const view: LibraryView =
    params.get("view") === "collections"
      ? "collections"
      : write && (filter === "missing" || filter === "cutoff")
        ? filter
        : kind === "movie" || kind === "series"
          ? kind
          : "all";
  const asked = LIBRARY_SORTS.find((s) => s === params.get("sort")) ?? remembered ?? DEFAULT_SORT;
  const sort = asked === "size" && !write ? DEFAULT_SORT : asked;
  return { view, sort, q: (params.get("q") ?? "").slice(0, MAX_SEARCH), genre: genreKey(params.get("genre") ?? "").slice(0, MAX_SEARCH) };
}

function viewParams({ view, q, genre }: LibraryState): URLSearchParams {
  const params = new URLSearchParams();
  if (view === "collections") params.set("view", view);
  if (view === "movie" || view === "series") params.set("kind", view);
  if (view === "missing" || view === "cutoff") params.set("filter", view);
  if (q.trim()) params.set("q", q.trim());
  if (genre) params.set("genre", genre);
  return params;
}

/** The page's address; what is as usual is left out. `bare` is the order an address without one gets here: while that
 *  isn't the default, the default is named too. */
export function pageHref(state: LibraryState, bare: LibrarySort = DEFAULT_SORT): string {
  const params = viewParams(state);
  if (state.sort !== DEFAULT_SORT || bare !== DEFAULT_SORT) params.set("sort", state.sort);
  const query = params.toString();
  return query ? `/library?${query}` : "/library";
}

export function apiUrl(state: LibraryState, page: number): string {
  // The titles behind the collections are all of them: their counts are the chips'.
  const params = viewParams(state.view === "collections" ? { ...state, view: "all", q: "", genre: "" } : state);
  params.set("sort", state.sort);
  params.set("page", String(page));
  params.set("pageSize", String(PAGE_SIZE));
  return `/api/library?${params}`;
}
