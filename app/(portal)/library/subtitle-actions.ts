"use server";
// ============================================================
// AERIE — get a missing subtitle
// Needs `library` write. The browser names a title and a language;
// the ids and the language's flags come from what Radarr/Sonarr and
// Bazarr say right now. The search runs on after this has answered:
// /api/media/subtitles tells how it went.
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { IntegrationError } from "@/lib/integrations/http";
import { claimSearch, dropSearch, runSearch } from "@/lib/media/subtitleSearches";
import { readSubtitles } from "@/lib/media/subtitles";
import type { SubtitleRequest } from "@/lib/media/subtitleTypes";
import { logText } from "@/lib/logText";

export type SubtitleResult = { ok: true } | { ok: false; message: string };

const UNAVAILABLE: SubtitleResult = { ok: false, message: "Subtitles can’t be fetched right now." };

const isId = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;

function valid(r: SubtitleRequest): boolean {
  if (!r || (r.kind !== "movie" && r.kind !== "series") || !isId(r.id) || typeof r.language !== "string") return false;
  return r.kind === "movie" ? r.season === undefined && r.episode === undefined : isId(r.season) && isId(r.episode);
}

export async function getSubtitles(request: SubtitleRequest): Promise<SubtitleResult> {
  try {
    await requireSection("library", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { ok: false, message: "You may not get subtitles." };
    throw e;
  }
  if (!valid(request)) return UNAVAILABLE;
  const { kind, id, season, episode, language } = request;
  const wanted = { kind, id, season, episode, language };

  const entry = claimSearch(wanted);
  if (!entry) return { ok: true };

  let started = false;
  try {
    const read = await readSubtitles(kind, id, season);
    if (read.state !== "ok") return UNAVAILABLE;
    const item = read.items.find((i) => i.episode === episode);
    const missing = item?.missing.find((m) => m.key === language);
    if (!item || !missing) return { ok: false, message: "That subtitle isn’t missing any more." };
    entry.name = missing.name;

    const code = episode === undefined ? "" : ` S${season}E${episode}`;
    let begun!: () => void;
    const begins = new Promise<void>((resolve) => (begun = resolve));
    const search = runOperation(
      { action: "Get subtitles", serviceId: "bazarr", target: `${read.title}${code}: ${missing.name}`, section: "library" },
      () => {
        begun();
        return runSearch(wanted, item, missing);
      },
    );
    const finished = search.then(
      (state) => {
        entry.state = state;
      },
      (e) => {
        entry.state = e instanceof IntegrationError && e.status === 409 ? "unsaved" : "failed";
        entry.reason = safeErrorText(e);
        console.warn(`[subtitles] search failed: ${logText(entry.reason)}`);
      },
    ).finally(() => {
      entry.endedAt = Date.now();
    });
    // Return once the operation is under way (it has checked who is asking), not when it ends.
    await Promise.race([begins, finished]);
    started = true;
    return { ok: true };
  } finally {
    if (!started) dropSearch(wanted);
  }
}
