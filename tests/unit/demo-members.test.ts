import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { jellyfin } from "../../scripts/demo/jellyfin.mjs";
import { createDemoMembers } from "../../scripts/demo/members.mjs";

describe("createDemoMembers", () => {
  it("adds members without a password, once", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "members-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await client.execute("CREATE TABLE users (id text PRIMARY KEY, name text, email text, role text, password_hash text, created_at integer)");
      await client.execute("CREATE TABLE account_links (portal_user_id text PRIMARY KEY, jellyfin_user_id text, linked integer)");
      await createDemoMembers({ databaseUrl });
      await createDemoMembers({ databaseUrl });
      const { rows } = await client.execute("SELECT name, role, password_hash FROM users ORDER BY created_at");
      expect(rows.map((r) => [r.name, r.role, r.password_hash])).toEqual([
        ["Noah Reyes", "user", null],
        ["Cleo Hart", "user", null],
        ["Milo Brandt", "user", null],
        ["Ada Lind", "user", null],
        ["Jonas Weir", "user", null],
      ]);
      // Two of them have an account on the demo's Jellyfin.
      const links = await client.execute("SELECT u.name, l.jellyfin_user_id AS id FROM account_links l JOIN users u ON u.id = l.portal_user_id ORDER BY u.name");
      expect(links.rows.map((r) => r.name)).toEqual(["Cleo Hart", "Milo Brandt"]);
      const known = (jellyfin("GET", "Users") as { Id: string }[]).map((a) => a.Id);
      for (const row of links.rows) expect(known).toContain(row.id);
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
