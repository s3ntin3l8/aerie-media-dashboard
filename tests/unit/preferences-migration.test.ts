// Migration 0022 drops the layout of the old dashboard (`preferences.dashboards`) from a database in use.
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient, type Client } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import { afterAll, beforeAll, expect, it } from "vitest";
import * as schema from "@/lib/db/schema";

const LAST_WITH_LAYOUTS = 21;
let dir: string;
let client: Client;

const columns = async () => (await client.execute("PRAGMA table_info(preferences)")).rows.map((r) => String(r.name));

beforeAll(() => {
  dir = mkdtempSync(path.join(tmpdir(), "aerie-migration-test-"));
  client = createClient({ url: `file:${path.join(dir, "aerie.db")}` });
});
afterAll(() => {
  client.close();
  rmSync(dir, { recursive: true, force: true });
});

it("drops saved layouts and keeps every row and every other preference", async () => {
  // The migrations as they were before this one.
  const earlier = path.join(dir, "drizzle");
  cpSync("drizzle", earlier, { recursive: true });
  const journalPath = path.join(earlier, "meta/_journal.json");
  const journal = JSON.parse(readFileSync(journalPath, "utf8")) as { entries: { idx: number }[] };
  writeFileSync(journalPath, JSON.stringify({ ...journal, entries: journal.entries.filter((e) => e.idx <= LAST_WITH_LAYOUTS) }));

  const db = drizzle(client, { schema });
  await migrate(db, { migrationsFolder: earlier });
  const before = await columns();
  expect(before).toContain("dashboards");

  for (const id of ["ada", "bo"]) {
    await client.execute({ sql: "INSERT INTO users (id, name, email, role, created_at) VALUES (?, ?, ?, 'user', 0)", args: [id, id, `${id}@x`] });
  }
  const saved = { theme: "light", favorites: '["plex"]', hidden_announcements: '["a1"]', dismissed_problems: '[{"key":"disk:/mnt"}]' };
  await client.execute({
    sql: "INSERT INTO preferences (user_id, theme, favorites, hidden_announcements, dismissed_problems, dashboards) VALUES ('ada', ?, ?, ?, ?, ?)",
    args: [...Object.values(saved), '[{"id":"home","widgets":[]}]'],
  });
  await client.execute("INSERT INTO preferences (user_id) VALUES ('bo')");

  await migrate(db, { migrationsFolder: "drizzle" });

  expect(await columns()).toEqual(before.filter((name) => name !== "dashboards"));
  expect(await db.select().from(schema.preferences).orderBy(schema.preferences.userId)).toEqual([
    { userId: "ada", theme: "light", favorites: saved.favorites, hiddenAnnouncements: saved.hidden_announcements, dismissedProblems: saved.dismissed_problems },
    { userId: "bo", theme: "dark", favorites: null, hiddenAnnouncements: null, dismissedProblems: null },
  ]);
  expect(await db.select().from(schema.users)).toHaveLength(2);
});
