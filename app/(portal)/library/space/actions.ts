"use server";
// ============================================================
// AERIE — remove titles nobody watches. Needs `library` write.
// The browser names titles by TMDB or TVDB id; each one is judged
// again from fresh reads right before it is removed.
// ============================================================
import { safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { keptKey } from "@/lib/media/keptTitles";
import { NotThere } from "@/lib/media/monitoring";
import { recycleBin } from "@/lib/media/recycleBin";
import { removeFromArr, Unsure } from "@/lib/media/removeTitle";
import { assess, type Verdict } from "@/lib/media/unwatched";
import {
  MAX_REMOVE,
  NO_SUGGESTIONS_TEXT,
  UNCHECKED_TEXT,
  type RemovalOutcome,
  type RemoveUnwatchedInput,
  type RemoveUnwatchedResult,
} from "@/lib/media/unwatchedTypes";
import type { AppUser } from "@/lib/types";

const SKIPPED: Record<Verdict, string> = {
  gone: "It is no longer in the library.",
  "no-files": "It has no files any more.",
  running: "The series hasn’t ended.",
  unknown: "It isn’t known when it was last watched.",
  watched: "It has been watched in the last 12 months.",
  new: "It has files that arrived in the last 12 months.",
  "files-unread": "Its files couldn’t be checked.",
  playing: "It is playing.",
  downloading: "It is downloading.",
  requested: "It has been asked for.",
  reported: "A problem with it has been reported.",
  protected: "It is protected.",
  replacing: "Its file is being replaced.",
};

const BIN_CHANGED = "The recycle bin setting has changed since you confirmed, so nothing more is removed.";

/** A copy with only the fields of a request, or null. */
function parse(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { titles, exclude, bins } = input as Record<string, unknown>;
  if (!Array.isArray(titles) || titles.length === 0 || titles.length > MAX_REMOVE || !bins || typeof bins !== "object") return null;
  const found = new Map<string, RemoveUnwatchedInput["titles"][number]>();
  for (const t of titles) {
    const { kind, externalId } = (t ?? {}) as Record<string, unknown>;
    if ((kind !== "movie" && kind !== "series") || !Number.isSafeInteger(externalId) || (externalId as number) <= 0) return null;
    found.set(keptKey(kind, externalId as number), { kind, externalId: externalId as number });
  }
  return { titles: [...found.values()], exclude: exclude === true, bins: bins as RemoveUnwatchedInput["bins"] };
}

/** Why this title may not be removed now, or null when it may. */
async function refusal({ kind, externalId }: RemoveUnwatchedInput["titles"][number]): Promise<string | null> {
  const { history, unchecked, titles, refused } = await assess([kind], { fresh: true, only: externalId, now: Date.now() });
  if (titles.some((t) => t.externalId === externalId)) return null;
  if (!history.known) return NO_SUGGESTIONS_TEXT[history.why];
  const verdict = refused.get(keptKey(kind, externalId));
  if (verdict) return SKIPPED[verdict];
  return unchecked.length ? UNCHECKED_TEXT[unchecked[0]] : SKIPPED.gone;
}

function failure(user: AppUser, e: unknown): Pick<RemovalOutcome, "status" | "message"> {
  if (e instanceof Unsure) return { status: "unsure", message: e.message };
  if (e instanceof NotThere) return { status: "skipped", message: e.message };
  const reason = safeErrorText(e instanceof IntegrationError && e.detail ? e.detail : e);
  console.warn(`[unwatched] remove: ${logText(safeErrorText(e))}`);
  return { status: "failed", message: user.role === "admin" ? `That couldn’t be removed. ${reason}` : "That couldn’t be removed." };
}

export async function removeUnwatched(input: RemoveUnwatchedInput): Promise<RemoveUnwatchedResult> {
  let user: AppUser;
  try {
    user = await requireSection("library", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { ok: false, message: "You may not change the library." };
    throw e;
  }
  const request = parse(input);
  if (!request) return { ok: false, message: "That can't be removed." };

  const results: RemovalOutcome[] = [];
  let stopped = false;
  // One after another: each is judged against what the one before left.
  for (const title of request.titles) {
    const skip = (message: string) => results.push({ ...title, status: "skipped", message });
    if (stopped) {
      skip(BIN_CHANGED);
      continue;
    }
    try {
      const why = await refusal(title);
      if (why) {
        skip(why);
        continue;
      }
      // Without a bin, or without knowing, only when that is what the dialog said.
      const bin = await recycleBin(title.kind === "movie" ? "radarr" : "sonarr");
      if (bin !== true && request.bins[title.kind] !== bin) {
        stopped = true;
        skip(BIN_CHANGED);
        continue;
      }
      const warning = await removeFromArr({ ...title, deleteFiles: true, exclude: request.exclude });
      results.push({ ...title, status: "removed", ...(warning ? { message: warning } : {}) });
    } catch (e) {
      results.push({ ...title, ...failure(user, e) });
    }
  }
  return { ok: true, results, ...(stopped ? { stopped } : {}) };
}
