import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { drizzle } from "drizzle-orm/libsql";
import { migrate } from "drizzle-orm/libsql/migrator";
import * as schema from "@/lib/db/schema";
import { isVisible } from "@/lib/visibility";
import { createDemoGroups } from "../../scripts/demo/groups.mjs";
import { SERVICES } from "../../scripts/demo/config.mjs";

describe("createDemoGroups", () => {
  it("gives Friends, Helpers and Guests the apps of the pictures, once", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "groups-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    const db = drizzle(client, { schema });
    try {
      await migrate(db, { migrationsFolder: "drizzle" });
      await db.insert(schema.groups).values([{ name: "friends", label: "Friends" }, { name: "guests", label: "Guests" }]);
      await db.insert(schema.services).values(SERVICES.map((s) => ({ id: s.id, name: s.name, cat: s.cat, icon: s.icon, host: `${s.id}.test` })));
      await createDemoGroups({ databaseUrl });
      await createDemoGroups({ databaseUrl });

      const rules = await db.select().from(schema.serviceVisibility);
      const apps = (group: string) => SERVICES.filter((s) => isVisible(s, { role: "user", groups: [group] }, rules)).map((s) => s.name);
      expect(apps("friends")).toEqual(["Plex", "Audiobookshelf", "Overseerr", "Jellyfin"]);
      expect(apps("media-helpers")).toEqual(["Plex", "Overseerr"]);
      expect(apps("guests")).toEqual(["Plex"]);
      // The friend of a branch preview counts as `friends`, which stays untouched.
      expect(rules.filter((r) => r.groupName === "friends")).toEqual([]);

      expect(await db.select().from(schema.groups)).toContainEqual({ name: "media-helpers", label: "Helpers" });
      const levels = await db.select().from(schema.sectionPermissions);
      expect(Object.fromEntries(levels.map((l) => [`${l.groupName}.${l.section}`, l.level]))).toEqual({
        "media-helpers.requests": "write",
        "media-helpers.approvals": "write",
        "media-helpers.library": "read",
        "media-helpers.downloads": "write",
        "media-helpers.streams": "read",
        "media-helpers.system": "write",
      });
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });
});
