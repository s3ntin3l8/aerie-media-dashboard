"use server";
// ============================================================
// AERIE — stop a stream
// Needs `streams` read and `system` write. The browser names a stream
// by Aerie's own key; the streams are read again and only the one that
// is still the same person and title is stopped.
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { getServiceAccess } from "@/lib/auth/serviceAccess";
import { hiddenServices, type Hidden } from "@/lib/data/redact";
import { jellyfinLiveStreams, tautulliLiveStreams, type LiveStream } from "@/lib/integrations/clients/streamStop";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { MAX_STOP_MESSAGE, sameAsShown, type ShownStream, type StopResult } from "@/lib/streams/stop";

/** What can end a stream, by the start of its stream keys. `media` is what the person is watching on. */
const SOURCES = [
  { service: "tautulli", media: "plex", prefix: "tt-", read: tautulliLiveStreams },
  { service: "jellyfin", media: "jellyfin", prefix: "jf-", read: jellyfinLiveStreams },
];

const ENDED: StopResult = { ok: false, message: "This stream has already ended." };
const CHANGED: StopResult = { ok: false, message: "Something else is playing there now, so nothing was stopped." };
const UNSTOPPABLE: StopResult = { ok: false, message: "This stream can't be stopped." };
const UNAVAILABLE: StopResult = { ok: false, message: "Streams can't be stopped right now." };

/**
 * The upstream's own words, unless they would name a service this person may not see.
 * Which media server it is decides that, not the tool that reports on it.
 */
function failure(e: unknown, media: string, hidden: Hidden): StopResult {
  const text = safeErrorText(e);
  console.warn(`[streams] stop failed: ${logText(text)}`);
  if (media === "plex" && /plex pass/i.test(text)) {
    return { ok: false, message: `${hidden.has(media) ? "The media server needs a paid pass" : "Plex needs a Plex Pass"} to stop a stream.` };
  }
  const said = text.replace(/^\[[\w-]+\] /, "");
  const plain = hidden.has(media) || hidden.mentions(said);
  return { ok: false, message: plain ? "The stream could not be stopped. Please try again." : `The stream could not be stopped: ${said}` };
}

export async function stopStream(id: string, shown: ShownStream, message: string): Promise<StopResult> {
  let user;
  try {
    await requireSection("streams", "read");
    user = await requireSection("system", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { ok: false, message: "You may not stop streams." };
    throw e;
  }
  if (typeof id !== "string" || !shown || typeof message !== "string") return ENDED;

  const source = SOURCES.find((s) => id.startsWith(s.prefix));
  if (!source) return ENDED;
  if ((await getServiceSecret(source.service)) == null) return UNAVAILABLE;
  const hidden = hiddenServices(await getServiceConfigs(), await getServiceAccess(user));

  let live: LiveStream | undefined;
  try {
    live = (await source.read()).find((l) => l.stream.id === id);
  } catch (e) {
    return failure(e, source.media, hidden);
  }
  if (!live) return ENDED;
  if (!live.stream.canStop) return UNSTOPPABLE;
  const { stream, stop } = live;
  if (!sameAsShown(stream, shown)) return CHANGED;

  const episode = [stream.season != null ? `S${stream.season}` : "", stream.episode != null ? `E${stream.episode}` : ""].join("");
  const target = [`${stream.user.split("@")[0]}: ${stream.title}`, episode || stream.ep].filter(Boolean).join(" ");
  try {
    await runOperation({ action: "Stop stream", serviceId: source.service, target, section: "system" }, () =>
      stop(message.trim().slice(0, MAX_STOP_MESSAGE)),
    );
  } catch (e) {
    return failure(e, source.media, hidden);
  }
  return { ok: true, message: "The stream was stopped." };
}
