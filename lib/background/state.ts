// ============================================================
// AERIE — what a background job remembers (server-only)
// A job sees only the keys under its own name. Reads and writes throw:
// an unreadable state is not an empty one, and nothing is sent without
// having been recorded.
// ============================================================
import "server-only";
import { and, eq, gte, lt } from "drizzle-orm";
import { db, schema } from "@/lib/db/client";

const table = schema.backgroundState;
/** `notifications` holds the notification keys (lib/notifications/vapid.ts): no job may take that name. */
const RESERVED = ["notifications"];

export function jobState(job: string, signal?: AbortSignal) {
  if (!/^[a-z][a-z-]*$/.test(job) || RESERVED.includes(job)) throw new Error(`not a job name: ${job}`);
  const full = (key: string) => `${job}:${key}`;

  const write = async (key: string, value: unknown) => {
    const row = { value, updatedAt: new Date() };
    await db.insert(table).values({ key: full(key), ...row }).onConflictDoUpdate({ target: table.key, set: row });
  };
  const remove = async (key: string) => {
    await db.delete(table).where(eq(table.key, full(key)));
  };

  async function get<T>(key: string): Promise<T | undefined> {
    const [row] = await db.select().from(table).where(eq(table.key, full(key)));
    return row?.value as T | undefined;
  }

  return {
    get,
    /** The entries under `prefix`, by their key within this job. */
    async entries<T>(prefix: string): Promise<Map<string, T>> {
      const from = full(prefix);
      const rows = await db.select().from(table).where(and(gte(table.key, from), lt(table.key, `${from}\uffff`)));
      return new Map(rows.map((r) => [r.key.slice(job.length + 1), r.value as T]));
    },
    async set(key: string, value: unknown) {
      signal?.throwIfAborted();
      await write(key, value);
    },
    async delete(key: string) {
      signal?.throwIfAborted();
      await remove(key);
    },
    /**
     * Record, then send: a crash in between loses a message, the other order would repeat one.
     * When `send` throws (nothing went out: see notify()), the record is taken back for the next run.
     */
    async once(key: string, value: unknown, send: () => Promise<unknown>) {
      const before = await get(key);
      signal?.throwIfAborted();
      await write(key, value);
      try {
        await send();
      } catch (e) {
        await (before === undefined ? remove(key) : write(key, before));
        throw e;
      }
    },
  };
}
