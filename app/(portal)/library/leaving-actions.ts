"use server";
// ============================================================
// AERIE — "Please keep". Needs `requests` write and `library`
// read. The browser names a title; whether it is on the list, and
// how many this person keeps already, is read here.
// ============================================================
import { runOperation } from "@/lib/admin/operations";
import { requireSection } from "@/lib/auth/permissions";
import { logText } from "@/lib/logText";
import { keepFor, readLeaving } from "@/lib/media/leaving";
import { KEEP_LIMIT, sameTitle, type KeepResult } from "@/lib/media/leavingTypes";
import type { LibraryKind } from "@/lib/media/libraryTypes";
import type { AppUser } from "@/lib/types";

const GONE = "This title is no longer on the list.";
const LIMIT = `You are keeping ${KEEP_LIMIT} titles already, which is all you can.`;

/** Thrown so that a refused keep isn't recorded as done. */
class Refused extends Error {
  constructor(readonly why: "limit" | "not-listed") {
    super(why === "limit" ? "The limit of kept titles is reached." : "The title is no longer on the list.");
  }
}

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
    const listed = (await readLeaving()).find((t) => sameTitle(t, ref));
    if (!listed) return { ok: false, message: GONE };
    // Open to those who may only look at the library: asking to keep is what `requests` write is for.
    const op = { action: "Keep title", serviceId: "Aerie", target: listed.title, section: "library", level: "read" } as const;
    const kept = await runOperation(op, async () => {
      const done = await keepFor(user.id, ref);
      if (!done.ok) throw new Refused(done.why);
      return done;
    });
    return { ok: true, until: kept.until.toISOString(), left: kept.left };
  } catch (e) {
    if (e instanceof Refused) return { ok: false, message: e.why === "limit" ? LIMIT : GONE };
    console.warn(`[leaving] keep: ${logText(e)}`);
    return { ok: false, message: "That didn’t work. Please try again." };
  }
}
