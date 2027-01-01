// The demo's dismissed warning is the one its Radarr reports, as the app names it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createDemoDismissed, radarrHealth } from "../../scripts/demo/dismissed.mjs";
import { parseDismissals, splitDismissed } from "@/lib/dismissals";
import { systemProblems } from "@/lib/systemProblems";
import type { HealthIssue } from "@/lib/types";

let dir: string;
let databaseUrl: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "dismissed-"));
  databaseUrl = `file:${path.join(dir, "demo.db")}`;
});
afterEach(() => rm(dir, { recursive: true, force: true }));

describe("createDemoDismissed", () => {
  it("hides Radarr's warning from the admin, three days ago on the demo's clock", async () => {
    const client = createClient({ url: databaseUrl });
    await client.execute("CREATE TABLE users (id text, role text)");
    await client.execute("CREATE TABLE preferences (user_id text PRIMARY KEY, dismissed_problems text)");
    await client.execute("INSERT INTO users VALUES ('admin', 'admin'), ('friend', 'user')");
    await client.execute("INSERT INTO preferences VALUES ('admin', NULL)");
    await createDemoDismissed({ databaseUrl, now: Date.parse("2026-10-15T10:00:00Z") });
    const { rows } = await client.execute("SELECT * FROM preferences");
    client.close();
    expect(rows.map((r) => r.user_id)).toEqual(["admin"]);

    const arrHealth = radarrHealth().map((h) => ({ ...h, svc: "radarr" })) as HealthIssue[];
    const all = systemProblems({ services: [], disks: [], arrHealth });
    expect(all).toHaveLength(1);
    const { problems, dismissed } = splitDismissed(all, parseDismissals(String(rows[0].dismissed_problems)));
    expect(problems).toEqual([]);
    expect(dismissed).toMatchObject([{ title: all[0].line, at: "2026-10-12T10:00:00.000Z" }]);
  });

  // The visual check starts this demo on the base branch's code too, which may not know dismissals.
  it("does nothing on a database without the column, and Radarr reports nothing there", async () => {
    await expect(createDemoDismissed({ databaseUrl })).resolves.toBeUndefined();
    expect(radarrHealth(false)).toEqual([]);
  });
});
