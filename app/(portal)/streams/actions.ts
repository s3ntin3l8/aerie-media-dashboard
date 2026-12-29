"use server";
// ============================================================
// AERIE — stop a stream
// Needs `streams` read and `system` write. The browser names a stream
// by Aerie's own key; the streams are read again and only the one that
// is still the same person and title is stopped.
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { getServiceAccess, type ServiceCheck } from "@/lib/auth/serviceAccess";
import { hiddenServices, idFor } from "@/lib/data/redact";
import { jellyfinLiveStreams, tautulliLiveStreams, type LiveStream } from "@/lib/integrations/clients/streamStop";
import { getServiceConfigs, getServiceSecret } from "@/lib/integrations/registry";
import { logText } from "@/lib/logText";
import { MAX_STOP_MESSAGE, sameAsShown, type ShownStream, type StopResult } from "@/lib/streams/stop";

/** The services that can end a stream, by the start of their stream keys. */
const SOURCES = [
  { service: "tautulli", prefix: "tt", read: tautulliLiveStreams },
  { service: "jellyfin", prefix: "jf", read: jellyfinLiveStreams },
];

const ENDED: StopResult = { ok: false, message: "This stream has already ended." };
const CHANGED: StopResult = { ok: false, message: "Something else is playing there now, so nothing was stopped." };

/** The source a key belongs to, and whether this person may know it. A hidden one has a neutral tag in its keys. */
async function sourceOf(id: string, sees: ServiceCheck) {
  const configs = await getServiceConfigs();
  const hidden = hiddenServices(configs, sees);
  // A key starts with "tt-" or "jf-"; redactStream() renames it only for a hidden source (lib/data/scrub.ts).
  const source = SOURCES.find((s) => id.startsWith(idFor(`${s.prefix}-`, hidden)));
  return source && { ...source, hidden: hidden.has(source.service) };
}

/** Admins and visible services get the upstream's own words; a hidden one only plain ones. */
function failure(e: unknown, hidden: boolean): StopResult {
  const text = safeErrorText(e);
  console.warn(`[streams] stop failed: ${logText(text)}`);
  if (/plex pass/i.test(text)) {
    return { ok: false, message: `${hidden ? "The media server needs a paid pass" : "Plex needs a Plex Pass"} to stop a stream.` };
  }
  return { ok: false, message: hidden ? "The stream could not be stopped. Please try again." : `The stream could not be stopped: ${text}` };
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

  const source = await sourceOf(id, await getServiceAccess(user));
  if (!source) return ENDED;
  if ((await getServiceSecret(source.service)) == null) return ENDED;

  let live: LiveStream | undefined;
  try {
    const key = id.slice(id.indexOf("-") + 1);
    live = (await source.read()).find((l) => l.stream.id === `${source.prefix}-${key}`);
  } catch (e) {
    return failure(e, source.hidden);
  }
  if (!live?.stream.canStop) return ENDED;
  const { stream, stop } = live;
  if (!sameAsShown(stream, shown)) return CHANGED;

  const episode = [stream.season != null ? `S${stream.season}` : "", stream.episode != null ? `E${stream.episode}` : ""].join("");
  const target = [`${stream.user.split("@")[0]}: ${stream.title}`, episode || stream.ep].filter(Boolean).join(" ");
  try {
    await runOperation({ action: "Stop stream", serviceId: source.service, target, section: "system" }, () =>
      stop(message.trim().slice(0, MAX_STOP_MESSAGE)),
    );
  } catch (e) {
    return failure(e, source.hidden);
  }
  return { ok: true, message: "The stream was stopped." };
}
