"use server";
// ============================================================
// AERIE — remove titles nobody watches. Needs `library` write.
// The browser names titles by TMDB or TVDB id; each one is judged
// again right before it is removed (the long reads are fresh, and
// shared by the batch). Marking a
// title as leaving soon judges it the same way; the change is
// Aerie's own and is recorded like one.
// ============================================================
import { runOperation, safeErrorText } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { IntegrationError } from "@/lib/integrations/http";
import { logText } from "@/lib/logText";
import { keptKey } from "@/lib/media/keptTitles";
import { addLeaving, markedRows, putBack, takeLeaving } from "@/lib/media/leaving";
import { sameTitle, type MarkOutcome, type MarkResult, type UnmarkResult } from "@/lib/media/leavingTypes";
import { NotThere } from "@/lib/media/monitoring";
import { recycleBin } from "@/lib/media/recycleBin";
import { removeFromArr, Unsure } from "@/lib/media/removeTitle";
import { assess, assessAgain, readShared, type Shared, type Verdict } from "@/lib/media/unwatched";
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

type Ref = RemoveUnwatchedInput["titles"][number];

/** Only the fields of up to MAX_REMOVE titles, each once; null for anything else. */
function parseRefs(titles: unknown): Ref[] | null {
  if (!Array.isArray(titles) || titles.length === 0 || titles.length > MAX_REMOVE) return null;
  const found = new Map<string, Ref>();
  for (const t of titles) {
    const { kind, externalId } = (t ?? {}) as Record<string, unknown>;
    if ((kind !== "movie" && kind !== "series") || !Number.isSafeInteger(externalId) || (externalId as number) <= 0) return null;
    found.set(keptKey(kind, externalId as number), { kind, externalId: externalId as number });
  }
  return [...found.values()];
}

/** A copy with only the fields of a request, or null. */
function parse(input: unknown) {
  if (!input || typeof input !== "object") return null;
  const { titles, exclude, bins } = input as Record<string, unknown>;
  const refs = parseRefs(titles);
  if (!refs || !bins || typeof bins !== "object") return null;
  return { titles: refs, exclude: exclude === true, bins: bins as RemoveUnwatchedInput["bins"] };
}

/** Why this title isn't suggested now, or its name when it is. `shared`: what a batch has read already. */
async function judged({ kind, externalId }: Ref, shared?: Shared): Promise<{ why: string } | { title: string }> {
  const { history, unchecked, titles, refused } = shared
    ? await assessAgain(shared, kind, externalId, Date.now())
    : await assess([kind], { fresh: true, only: externalId, now: Date.now() });
  const found = titles.find((t) => t.externalId === externalId);
  if (found) return { title: found.title };
  if (!history.known) return { why: NO_SUGGESTIONS_TEXT[history.why] };
  const verdict = refused.get(keptKey(kind, externalId));
  if (verdict) return { why: SKIPPED[verdict] };
  return { why: unchecked.length ? UNCHECKED_TEXT[unchecked[0]] : SKIPPED.gone };
}

function failure(user: AppUser, e: unknown): Pick<RemovalOutcome, "status" | "message"> {
  if (e instanceof Unsure) return { status: "unsure", message: e.message };
  if (e instanceof NotThere) return { status: "skipped", message: e.message };
  const reason = safeErrorText(e instanceof IntegrationError && e.detail ? e.detail : e);
  console.warn(`[unwatched] remove: ${logText(safeErrorText(e))}`);
  return { status: "failed", message: user.role === "admin" ? `That couldn’t be removed. ${reason}` : "That couldn’t be removed." };
}

async function librarian(): Promise<AppUser | null> {
  try {
    return await requireSection("library", "write");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return null;
    throw e;
  }
}

const REFUSED = { ok: false as const, message: "You may not change the library." };
const OWN = { serviceId: "Aerie", section: "library" as const };

export async function removeUnwatched(input: RemoveUnwatchedInput): Promise<RemoveUnwatchedResult> {
  const user = await librarian();
  if (!user) return REFUSED;
  const request = parse(input);
  if (!request) return { ok: false, message: "That can't be removed." };

  const results: RemovalOutcome[] = [];
  let stopped = false;
  let shared: Shared | undefined;
  // One after another: each is judged against what the one before left.
  for (const title of request.titles) {
    const skip = (message: string) => results.push({ ...title, status: "skipped", message });
    if (stopped) {
      skip(BIN_CHANGED);
      continue;
    }
    try {
      shared ??= await readShared([...new Set(request.titles.map((t) => t.kind))], { fresh: true, now: Date.now() });
      const verdict = await judged(title, shared);
      if ("why" in verdict) {
        skip(verdict.why);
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

/** Mark suggested titles as leaving soon. Each is judged again, like a removal. */
export async function markLeaving(titles: Ref[]): Promise<MarkResult> {
  const user = await librarian();
  if (!user) return REFUSED;
  const refs = parseRefs(titles);
  if (!refs) return { ok: false, message: "That can't be marked." };

  const results: MarkOutcome[] = [];
  for (const ref of refs) {
    const done = (status: MarkOutcome["status"], message?: string) => results.push({ ...ref, status, ...(message ? { message } : {}) });
    try {
      const already = (await markedRows()).some((r) => sameTitle(r, ref) && r.until.getTime() > Date.now());
      if (already) {
        done("skipped", "It is already marked.");
        continue;
      }
      const verdict = await judged(ref);
      if ("why" in verdict) {
        done("skipped", verdict.why);
        continue;
      }
      const added = await runOperation({ ...OWN, action: "Mark as leaving soon", target: verdict.title }, () => addLeaving(ref, verdict.title, user.id));
      if (added) done("marked");
      else done("skipped", "It is already marked or protected.");
    } catch (e) {
      console.warn(`[leaving] mark: ${logText(safeErrorText(e))}`);
      done("failed", "That couldn’t be marked.");
    }
  }
  return { ok: true, results };
}

export async function unmarkLeaving(input: Ref): Promise<UnmarkResult> {
  if (!(await librarian())) return REFUSED;
  const [ref] = parseRefs([input]) ?? [];
  if (!ref) return { ok: false, message: "That can't be changed." };
  try {
    const row = await takeLeaving(ref);
    if (!row) return { ok: true };
    try {
      await runOperation({ ...OWN, action: "Take off leaving soon", target: row.title }, async () => {});
    } catch (e) {
      await putBack(row);
      throw e;
    }
    return { ok: true };
  } catch (e) {
    console.warn(`[leaving] take off: ${logText(safeErrorText(e))}`);
    return { ok: false, message: "That couldn’t be taken off. Please try again." };
  }
}
