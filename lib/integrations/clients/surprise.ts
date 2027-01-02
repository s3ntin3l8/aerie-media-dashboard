// ============================================================
// AERIE — the upstream reads of "Surprise me" (server-only)
// Any Tautulli command, and Jellyfin's items and accounts. What
// is made of the answers is in lib/media/surpriseSources.ts.
// ============================================================
import "server-only";
import { serviceClient } from "../serviceClient";

export async function tautulliCommand<T>(cmd: string, params: Record<string, string | number> = {}): Promise<T> {
  const { apiKey, json } = await serviceClient("tautulli");
  const query = new URLSearchParams({ apikey: apiKey, cmd, ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])) });
  const reply = await json<{ response: { result?: string; data?: T } }>(`/api/v2?${query}`, { timeoutMs: 10_000 });
  if (reply.response?.result === "error" || reply.response?.data == null) throw new Error(`tautulli ${cmd} failed`);
  return reply.response.data;
}

export interface JellyfinLibraryItem {
  Id: string;
  Name?: string;
  ProductionYear?: number;
  RunTimeTicks?: number;
  Overview?: string;
  Genres?: string[];
  SeriesId?: string;
  /** "Movie", "Episode", "Series" */
  Type?: string;
  SeriesName?: string;
  /** of an episode: its season and number */
  ParentIndexNumber?: number;
  IndexNumber?: number;
  ProviderIds?: { Tmdb?: string };
  UserData?: { Played?: boolean; PlayedPercentage?: number; PlaybackPositionTicks?: number; LastPlayedDate?: string };
}

export async function jellyfinGet<T>(path: string): Promise<T> {
  const { apiKey, json } = await serviceClient("jellyfin");
  return json<T>(path, { headers: { Authorization: `MediaBrowser Token="${apiKey}"` }, timeoutMs: 10_000 });
}

export function jellyfinItems(params: Record<string, string | number>): Promise<{ Items?: JellyfinLibraryItem[]; TotalRecordCount?: number }> {
  return jellyfinGet(`/Items?${new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]))}`);
}

export interface JellyfinUser {
  Id: string;
  Name?: string;
  /** `IsDisabled`: switched off, so nobody can sign in with it. */
  Policy?: { IsDisabled?: boolean };
}

export const jellyfinUsers = () => jellyfinGet<JellyfinUser[]>("/Users");
