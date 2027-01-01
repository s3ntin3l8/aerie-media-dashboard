/**
 * A warning of Radarr's that the demo's admin has put away, so System has something under "1 dismissed".
 *
 * The visual check also runs this demo against the base branch's code (`baseHarness` in
 * visual/scenes.json). A base that can't dismiss would count the warning on every page, so there
 * Radarr doesn't report it.
 */
import { existsSync } from "node:fs";
import { createClient } from "@libsql/client";

const CAN_DISMISS = existsSync(new URL("../../lib/dismissals.ts", import.meta.url));

const WARNING = {
  source: "UpdateCheck",
  type: "warning",
  message: "New update is available: 5.22.4 (demo)",
  wikiUrl: "https://wiki.servarr.com/radarr/system#new-update-is-available",
};

/** What Radarr's health check answers. */
export const radarrHealth = (canDismiss = CAN_DISMISS) => (canDismiss ? [WARNING] : []);

/** The database must already be migrated, and the admin created. `now` is the demo's clock. */
export async function createDemoDismissed({ databaseUrl, now = Date.now() }) {
  const client = createClient({ url: databaseUrl });
  try {
    const { rows } = await client.execute("SELECT 1 FROM pragma_table_info('preferences') WHERE name = 'dismissed_problems'");
    if (rows.length === 0) return;
    const entry = {
      key: `warning:radarr:${WARNING.source}:${WARNING.message}`, // warningKey() in lib/systemProblems.ts
      tone: "warn",
      title: `Radarr: ${WARNING.message}`,
      at: new Date(now - 3 * 86_400_000).toISOString(),
    };
    await client.execute({
      sql: `INSERT INTO preferences (user_id, dismissed_problems) SELECT id, ? FROM users WHERE role = 'admin'
            ON CONFLICT (user_id) DO UPDATE SET dismissed_problems = excluded.dismissed_problems`,
      args: [JSON.stringify([entry])],
    });
  } finally {
    client.close();
  }
}
