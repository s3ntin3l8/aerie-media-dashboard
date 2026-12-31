import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createDemoMembers } from "../../scripts/demo/members.mjs";

describe("createDemoMembers", () => {
  it("adds members without a password, once", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "members-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await client.execute("CREATE TABLE users (id text PRIMARY KEY, name text, email text, role text, password_hash text, created_at integer)");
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
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
