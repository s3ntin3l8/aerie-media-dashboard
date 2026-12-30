/**
 * Thirty days of disk history, so the nearly full disk says when it will be full. Background jobs
 * don't run in the demo, so it goes into the scratch database. The sizes are those of the fake
 * Prometheus in ./upstream.mjs; the other disks have no history and say nothing.
 */
import { createClient } from "@libsql/client";

const TiB = 1024 ** 4;
const TOTAL = 48 * TiB;
const USED = 43.68 * TiB;
/** What is left (4.32 TiB) lasts about three months at this pace. */
const PER_DAY = (TOTAL - USED) / 90;

/** The database must already be migrated. `now` is the demo's clock. */
export async function createDemoDiskHistory({ databaseUrl, now = Date.now() }) {
  const client = createClient({ url: databaseUrl });
  try {
    // The visual check also runs this demo against the base branch's code, which may lack the table.
    const { rows } = await client.execute("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'disk_history'");
    if (rows.length === 0) return;
    await client.batch(
      Array.from({ length: 30 }, (_, ago) => ({
        sql: "INSERT OR IGNORE INTO disk_history (disk, day, used_bytes, total_bytes) VALUES ('/mnt/media', ?, ?, ?)",
        args: [new Date(now - ago * 86_400_000).toISOString().slice(0, 10), Math.round(USED - ago * PER_DAY), TOTAL],
      })),
      "write",
    );
  } finally {
    client.close();
  }
}
