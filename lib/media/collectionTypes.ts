// ============================================================
// AERIE — film series, as the browser gets them (client-safe)
// Served by /api/library/collections. No path, quality profile
// or service name is in here.
// ============================================================
import type { DiscoverState } from "@/lib/types";

export interface CollectionSummary {
  /** The collection's TMDB id. */
  id: number;
  name: string;
  total: number;
  here: number;
  /** At most three, those that are here first. */
  posters: { art?: string; here: boolean }[];
}

export interface CollectionList {
  /** false without Radarr: then there is nothing to show, and no chip. */
  configured: boolean;
  /** All collections that count, whatever was searched for. */
  total: number;
  items: CollectionSummary[];
}

export interface CollectionMovie {
  tmdbId: number;
  title: string;
  year?: number;
  art?: string;
  here: boolean;
  /** e.g. "2160p"; only for a movie that is here. */
  resolution?: string;
  /** Only for a missing movie Seerr answered for: null is "not asked for". */
  state?: DiscoverState | null;
}

export interface CollectionDetail {
  id: number;
  name: string;
  overview?: string;
  total: number;
  here: number;
  /** By year. */
  movies: CollectionMovie[];
}
