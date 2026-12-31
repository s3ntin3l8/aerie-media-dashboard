import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { ADMIN } from "../../scripts/demo/catalog.mjs";
import { ACTIVITY, createDemoActivity } from "../../scripts/demo/activity.mjs";

describe("createDemoActivity", () => {
  it("writes the entries oldest first, in seconds before the demo's clock, under the admin's own id", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "activity-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await client.execute("CREATE TABLE users (id text PRIMARY KEY, email text)");
      await client.execute("CREATE TABLE action_log (id integer PRIMARY KEY AUTOINCREMENT, at integer, user_id text, user_name text, action text, service_id text, target text, ok integer, error text)");
      await client.execute({ sql: "INSERT INTO users VALUES ('u1', ?)", args: [ADMIN.email] });
      await createDemoActivity({ databaseUrl, now: 2_000_000_000_000 });
      const { rows } = await client.execute("SELECT * FROM action_log ORDER BY id");
      expect(rows).toHaveLength(ACTIVITY.length);
      expect(Number(rows.at(-1)!.at)).toBe(2_000_000_000 - 18 * 60);
      expect(rows.at(-1)!.user_id).toBe("u1");
      expect(rows.map((r) => Number(r.at))).toEqual([...rows.map((r) => Number(r.at))].sort((a, b) => a - b));
      expect(rows.filter((r) => Number(r.ok) === 0).map((r) => r.action)).toEqual(["Restart container"]);
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
