import { describe, expect, it } from "vitest";
import { createClient } from "@libsql/client";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { ADMIN, PARTIAL, tvdbIdOf } from "../../scripts/demo/catalog.mjs";
import { createDemoFollows } from "../../scripts/demo/follows.mjs";

describe("createDemoFollows", () => {
  it("lets the admin follow one series, once, and skips a database without the table", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "follows-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await createDemoFollows({ databaseUrl });
      await client.execute("CREATE TABLE users (id text PRIMARY KEY, email text)");
      await client.execute("CREATE TABLE series_follows (user_id text, tvdb_id integer, created_at integer, PRIMARY KEY (user_id, tvdb_id))");
      await client.execute({ sql: "INSERT INTO users VALUES ('u1', ?)", args: [ADMIN.email] });
      await createDemoFollows({ databaseUrl, now: 2_000_000_000 });
      await createDemoFollows({ databaseUrl });
      const { rows } = await client.execute("SELECT user_id, tvdb_id, created_at FROM series_follows");
      expect(rows.map((r) => [r.user_id, Number(r.tvdb_id), Number(r.created_at)])).toEqual([["u1", tvdbIdOf(PARTIAL.tmdbId), 1_913_600]]);
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
