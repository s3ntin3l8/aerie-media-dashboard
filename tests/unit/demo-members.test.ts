import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { jellyfin, switchDemoService } from "../../scripts/demo/jellyfin.mjs";
import { aerieYaml, GATUS_NAMES } from "../../scripts/demo/config.mjs";
import { createDemoMembers } from "../../scripts/demo/members.mjs";
import { startUpstream } from "../../scripts/demo/upstream.mjs";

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

describe("the demo's Jellyfin", () => {
  it("is switched off, so the demo can still say what nobody watched", () => {
    const entry = aerieYaml("http://127.0.0.1:1").split("  - id: ").find((e) => e.startsWith('"jellyfin"'));
    expect(entry).toContain("active: false");
    expect(GATUS_NAMES).not.toContain("Jellyfin");
  });

  it("is switched on for its scene, and only says so when that changed something", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "jellyfin-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    const upstream = await startUpstream({ switchService: (id, on) => switchDemoService({ databaseUrl, id, on }) });
    const closed = await startUpstream();
    const post = (url: string, what: string) => fetch(`${url}/__service/${what}`, { method: "POST" });
    try {
      await client.batch(["CREATE TABLE services (id text PRIMARY KEY, active integer)", "INSERT INTO services VALUES ('jellyfin', 0), ('plex', 1)"]);
      expect(await (await post(upstream.url, "jellyfin/on")).json()).toMatchObject({ changed: true });
      expect(await (await post(upstream.url, "jellyfin/on")).json()).toMatchObject({ changed: false });
      expect((await client.execute("SELECT id FROM services WHERE active = 1 ORDER BY id")).rows.map((r) => r.id)).toEqual(["jellyfin", "plex"]);
      expect((await post(upstream.url, "nothing/on")).status).toBe(404);
      expect((await post(upstream.url, "jellyfin/maybe")).status).toBe(404);
      // Outside a capture nobody can switch anything.
      expect((await post(closed.url, "jellyfin/on")).status).toBe(404);
    } finally {
      await Promise.all([upstream.close(), closed.close()]);
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
