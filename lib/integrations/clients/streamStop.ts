// ============================================================
// AERIE — stop a playing stream (server-only)
// Tautulli (`terminate_session`, needs a Plex Pass) and Jellyfin.
// Each read is fresh and hands back, with every stream, the call
// that ends exactly that session.
// ============================================================
import "server-only";
import { IntegrationError } from "../http";
import { serviceClient } from "../serviceClient";
import { jellyfinNowPlaying } from "./jellyfin";
import { mapTautulliSession, type TautulliSession } from "./tautulli";
import type { NowPlaying } from "@/lib/types";

export interface LiveStream {
  stream: NowPlaying;
  stop: (message: string) => Promise<void>;
}

interface TautulliAnswer {
  response?: { result?: string; message?: string | null };
}

async function tautulliStop(sessionId: string, message: string): Promise<void> {
  const { baseUrl, apiKey, raw } = await serviceClient("tautulli");
  const query = new URLSearchParams({
    apikey: apiKey,
    cmd: "terminate_session",
    // Not `session_key`: later playbacks reuse it.
    session_id: sessionId,
    // Plex shows its own text for an empty one.
    ...(message ? { message } : {}),
  });
  const res = await raw(`${baseUrl}/api/v2?${query}`);
  // The reason comes in the body, whatever the status.
  const answer = (await res.json().catch(() => null)) as TautulliAnswer | null;
  if (!res.ok || answer?.response?.result !== "success") {
    throw new IntegrationError("tautulli", answer?.response?.message || `HTTP ${res.status}`, res.status);
  }
}

export async function tautulliLiveStreams(): Promise<LiveStream[]> {
  const { baseUrl, apiKey, json } = await serviceClient("tautulli");
  const data = await json<{ response?: { data?: { sessions?: TautulliSession[] } } }>(`${baseUrl}/api/v2?apikey=${apiKey}&cmd=get_activity`);
  const sessions = data?.response?.data?.sessions;
  if (!sessions) throw new IntegrationError("tautulli", "the current streams could not be read");
  // Without a `session_id`, mapTautulliSession() leaves `canStop` off and `stop` is never called.
  return sessions.map((session) => ({ stream: mapTautulliSession(session), stop: (message) => tautulliStop(session.session_id ?? "", message) }));
}

async function jellyfinStop(sessionId: string, message: string): Promise<void> {
  const { baseUrl, apiKey, json } = await serviceClient("jellyfin");
  const url = `${baseUrl}/Sessions/${encodeURIComponent(sessionId)}`;
  const headers = { Authorization: `MediaBrowser Token="${apiKey}"` };
  if (message) {
    // A player that can't show a message is stopped all the same.
    await json(`${url}/Message`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: { Header: "Playback stopped", Text: message, TimeoutMs: 10_000 },
    }).catch(() => {});
  }
  await json(`${url}/Playing/Stop`, { method: "POST", headers });
}

export async function jellyfinLiveStreams(): Promise<LiveStream[]> {
  const streams = await jellyfinNowPlaying();
  return streams.map((stream) => ({ stream, stop: (message) => jellyfinStop(stream.id.slice("jf-".length), message) }));
}
