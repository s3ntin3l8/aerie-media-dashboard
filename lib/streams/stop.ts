// ============================================================
// AERIE — stopping a stream: what the page and the action share (client-safe)
// ============================================================
import type { NowPlaying } from "@/lib/types";

export const STOP_MESSAGE = "The server needs a short break.";
export const MAX_STOP_MESSAGE = 200;

/**
 * What the page showed of a stream. The browser sends it along only so the server
 * can tell that the key still means the same playback: it is compared, never passed on.
 */
export interface ShownStream {
  user: string;
  title: string;
  ep?: string;
  season?: number;
  episode?: number;
}

export const shownOf = ({ user, title, ep, season, episode }: NowPlaying): ShownStream => ({ user, title, ep, season, episode });

export function sameAsShown(stream: NowPlaying, shown: ShownStream): boolean {
  const now = shownOf(stream);
  return (["user", "title", "ep", "season", "episode"] as const).every((k) => now[k] === shown[k]);
}

export interface StopResult {
  ok: boolean;
  message: string;
}
