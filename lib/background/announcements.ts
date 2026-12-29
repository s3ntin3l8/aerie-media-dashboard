// ============================================================
// AERIE — job `announcements`: "Also notify", once, when it starts (server-only)
// One that was over before Aerie ran again isn't sent, and a change after
// sending sends nothing.
// ============================================================
import "server-only";
import { errorText, type Job } from "@/lib/background/scheduler";
import { jobState } from "@/lib/background/state";
import { storedViewers } from "@/lib/auth/storedViewer";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { notify } from "@/lib/notifications/send";

async function run(signal: AbortSignal): Promise<void> {
  await ensureDb();
  const state = jobState("announcements", signal);
  const rows = await db.select().from(schema.announcements);
  const now = new Date();
  const running = rows.filter((r) => r.startsAt <= now && (!r.endsAt || now < r.endsAt));
  const sent = await state.entries("sent:");

  // First run after the upgrade: what already shows is not news.
  if ((await state.get("init")) === undefined) {
    for (const row of running) await state.set(`sent:${row.id}`, true);
    await state.set("init", true);
    return;
  }

  for (const row of running) {
    const key = `sent:${row.id}`;
    if (!row.notify || sent.has(key)) continue;
    try {
      const userIds = (await storedViewers()).map((u) => u.id);
      await state.once(key, true, () =>
        notify({ userIds, kind: "announcements", title: row.maintenance ? "Planned break" : "Announcement", body: row.text, url: "/" }),
      );
    } catch (e) {
      signal.throwIfAborted();
      console.warn(`[background] "announcements": ${row.id} not sent: ${errorText(e)}`);
    }
  }
  // Removed announcements need no memory: an id is never used again.
  const ids = new Set(rows.map((r) => `sent:${r.id}`));
  for (const key of sent.keys()) if (!ids.has(key)) await state.delete(key);
}

export const announcementsJob: Job = { name: "announcements", run };
