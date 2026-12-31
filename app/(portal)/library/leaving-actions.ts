"use server";
// ============================================================
// AERIE — "Please keep". Needs `requests` write and `library`
// read. The browser names a title; whether it is on the list, and
// how many this person keeps already, is read here.
// ============================================================
import { requireSection } from "@/lib/auth/permissions";
import { logText } from "@/lib/logText";
import { keepFor, readLeaving } from "@/lib/media/leaving";
import { KEEP_LIMIT, sameTitle, type KeepResult } from "@/lib/media/leavingTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { AppUser } from "@/lib/types";

const GONE = "This title is no longer on the list.";
const LIMIT = `You are keeping ${KEEP_LIMIT} titles already, which is all you can.`;

export async function keepTitle(input: { kind: LibraryKind; externalId: number }): Promise<KeepResult> {
  let user: AppUser;
  try {
    user = await requireSection("requests", "write");
    await requireSection("library", "read");
  } catch (e) {
    if (e instanceof Error && e.message === "forbidden") return { ok: false, message: "You may not ask to keep titles." };
    throw e;
  }
  const { kind, externalId } = (input ?? {}) as unknown as Record<string, unknown>;
  if ((kind !== "movie" && kind !== "series") || !Number.isSafeInteger(externalId) || (externalId as number) <= 0) return { ok: false, message: GONE };
  const ref = { kind, externalId: externalId as number } as const;
  try {
    // Also what only the pages know: still in the library, and not watched since.
    if (!(await readLeaving()).some((t) => sameTitle(t, ref))) return { ok: false, message: GONE };
    const kept = await keepFor(user.id, ref);
    if (!kept.ok) return { ok: false, message: kept.why === "limit" ? LIMIT : GONE };
    return { ok: true, until: kept.until.toISOString(), left: kept.left };
  } catch (e) {
    console.warn(`[leaving] keep: ${logText(e)}`);
    return { ok: false, message: "That didn’t work. Please try again." };
  }
}
