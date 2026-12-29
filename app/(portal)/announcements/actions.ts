"use server";
// ============================================================
// AERIE — tell everyone: create, change, end and hide announcements
// Writing needs `system` write and is logged. A refusal comes back as
// a message: a thrown error's text never reaches the browser.
// ============================================================
import { eq } from "drizzle-orm";
import { runOperation } from "@/lib/admin/operations";
import { checkAnnouncement, type AnnouncementInput, type AnnouncementResult, type AnnouncementValues } from "@/lib/announcements";
import { requireSection } from "@/lib/auth/permissions";
import { saveHidden } from "@/lib/data/announcements";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { getSessionUser } from "@/lib/session";

/** The log shows one line: the start of the message is enough to tell them apart. */
const LOG_CHARS = 80;
const GONE = "That announcement is already gone.";

const logText = (text: string) => {
  const chars = Array.from(text.replace(/\s+/g, " "));
  return chars.length > LOG_CHARS ? `${chars.slice(0, LOG_CHARS - 1).join("")}…` : chars.join("");
};

const failed = (message: string): AnnouncementResult => ({ ok: false, message });

async function logged(action: string, target: string, fn: () => Promise<unknown>): Promise<AnnouncementResult> {
  try {
    await runOperation({ action, serviceId: "Aerie", target: logText(target), section: "system" }, fn);
    return { ok: true };
  } catch (e) {
    console.warn(`[announcements] "${action}" failed: ${e instanceof Error ? e.message : String(e)}`);
    return failed("That didn't work. Try again.");
  }
}

async function find(id: number) {
  if (!Number.isInteger(id)) return undefined;
  await ensureDb();
  const [row] = await db.select().from(schema.announcements).where(eq(schema.announcements.id, id)).limit(1);
  return row;
}

export async function createAnnouncement(input: AnnouncementInput): Promise<AnnouncementResult> {
  const user = await requireSection("system", "write");
  const values = checkAnnouncement(input, new Date());
  if ("error" in values) return failed(values.error);
  return logged("Tell everyone", values.text, async () => {
    await ensureDb();
    await db.insert(schema.announcements).values({ ...values, createdBy: user.id, createdAt: new Date() });
  });
}

export async function updateAnnouncement(id: number, input: AnnouncementInput): Promise<AnnouncementResult> {
  await requireSection("system", "write");
  const row = await find(id);
  if (!row) return failed(GONE);
  // "Now" on one that is already showing keeps the start it had.
  const now = new Date();
  const startsAt = input?.startsAt === null && row.startsAt <= now ? row.startsAt.toISOString() : input?.startsAt;
  const values: AnnouncementValues | { error: string } = checkAnnouncement({ ...input, startsAt }, now);
  if ("error" in values) return failed(values.error);
  return logged("Change announcement", values.text, () =>
    db.update(schema.announcements).set(values).where(eq(schema.announcements.id, id)),
  );
}

export async function endAnnouncement(id: number): Promise<AnnouncementResult> {
  await requireSection("system", "write");
  const row = await find(id);
  if (!row) return failed(GONE);
  return logged("End announcement", row.text, () => db.delete(schema.announcements).where(eq(schema.announcements.id, id)));
}

/** Hide one on Discover, for the session's own user only. */
export async function hideAnnouncement(id: number): Promise<AnnouncementResult> {
  const user = await getSessionUser();
  // A defensive guest has no users row; saving would fail.
  if (user.id === "anon" || !Number.isInteger(id)) return failed("That didn't work. Try again.");
  try {
    return (await saveHidden(user.id, id)) ? { ok: true } : failed(GONE);
  } catch (e) {
    console.warn(`[announcements] not hidden: ${e instanceof Error ? e.message : String(e)}`);
    return failed("That didn't work. Try again.");
  }
}
