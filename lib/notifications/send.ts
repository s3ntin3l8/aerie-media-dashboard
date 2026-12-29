// ============================================================
// AERIE — sending notifications (server-only)
//
//   const result = await notify({ userIds, kind, title, body, url });
//
// The result counts devices, not people: `sent` were accepted by their
// push service (not proof that anyone saw it), `removed` no longer exist,
// `failed` could not be reached and `skipped` were not tried because this
// instance sends nothing (the demo). All zero: nobody was due the message.
// Throws only before anything was sent: when people or devices can't be read, or `url` is not a path
// inside Aerie.
// ============================================================
import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import { storedViewers } from "@/lib/auth/storedViewer";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { env } from "@/lib/env";
import { logText } from "@/lib/logText";
import { mayGetKind, type NotificationKind } from "@/lib/notifications/kinds";
import { isAppPath } from "@/lib/notifications/path";
import { sendPush, type PushOutcome, type PushPayload } from "@/lib/notifications/push";
import { vapidKeys } from "@/lib/notifications/vapid";

export interface NotifyResult {
  sent: number;
  removed: number;
  failed: number;
  skipped: number;
}

export interface Notification {
  userIds: readonly string[];
  /** With several, a device that has any one of them on gets the message, once. */
  kind: NotificationKind | readonly NotificationKind[];
  title: string;
  body: string;
  /** A path inside Aerie, e.g. "/requests". */
  url: string;
}

const table = schema.pushDevices;
type Row = typeof table.$inferSelect;
const AT_ONCE = 10;

/** Push services take about 4 KB. */
const clip = (text: string, max: number) => (text.length > max ? `${text.slice(0, max - 1)}…` : text);

async function deliver(rows: Row[], message: PushPayload): Promise<NotifyResult> {
  const result: NotifyResult = { sent: 0, removed: 0, failed: 0, skipped: 0 };
  if (rows.length === 0) return result;
  // Off: nothing to sign, so no key pair is made or read.
  if (env.pushOff) return { ...result, skipped: rows.length };
  const vapid = await vapidKeys();
  const payload = { ...message, title: clip(message.title, 120), body: clip(message.body, 500) };
  // Never throws: once a message is out, a caller must not take the call for one that sent nothing.
  const record = async (row: Row, outcome: PushOutcome) => {
    // Matched on the endpoint too: the device may have been saved anew meanwhile.
    const same = and(eq(table.id, row.id), eq(table.endpoint, row.endpoint));
    if (outcome === "sent") {
      result.sent++;
      await db.update(table).set({ lastOkAt: new Date() }).where(same);
    } else if (outcome === "gone") {
      result.removed++;
      await db.delete(table).where(same);
    } else if (outcome === "off") result.skipped++;
    else result.failed++;
  };
  for (let i = 0; i < rows.length; i += AT_ONCE) {
    await Promise.all(
      rows.slice(i, i + AT_ONCE).map(async (row) => {
        const outcome = await sendPush(row, payload, vapid);
        await record(row, outcome).catch((e) => console.warn(`[notifications] device not updated: ${logText(e)}`));
      }),
    );
  }
  return result;
}

/** To every device of these people that has the kind turned on. Levels are checked now, per kind. */
export async function notify({ userIds, kind, title, body, url }: Notification): Promise<NotifyResult> {
  if (!isAppPath(url)) throw new Error("a notification's url must be a path inside Aerie");
  await ensureDb();
  const wanted = new Set(userIds);
  const kinds = [kind].flat();
  const message = { title, body, kind: kinds[0], url };
  const allowed = new Map(
    (await storedViewers())
      .filter((u) => wanted.has(u.id))
      .map((u) => [u.id, kinds.filter((k) => mayGetKind(u.levels, k))] as const)
      .filter(([, own]) => own.length > 0),
  );
  if (allowed.size === 0) return deliver([], message);
  const rows = await db.select().from(table).where(inArray(table.userId, [...allowed.keys()]));
  return deliver(rows.filter((r) => allowed.get(r.userId)!.some((k) => r.kinds.includes(k))), message);
}

/** The test button: one of the person's own devices, whatever kinds it has on. */
export async function sendTest(userId: string, deviceId: string): Promise<NotifyResult | null> {
  await ensureDb();
  const [row] = await db.select().from(table).where(and(eq(table.userId, userId), eq(table.id, deviceId))).limit(1);
  if (!row) return null;
  return deliver([row], { title: "Aerie", body: "Notifications work on this device.", kind: "announcements", url: "/notifications" });
}
