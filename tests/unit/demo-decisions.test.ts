// The demo's decline reasons, and approving and declining in a running demo.
import { describe, it, expect } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { createClient } from "@libsql/client";
import { createDemoDecisions } from "../../scripts/demo/decisions.mjs";
import { createRequesting } from "../../scripts/demo/requesting.mjs";
import { REQUESTS } from "../../scripts/demo/catalog.mjs";
import { LONG_AGO } from "../../scripts/demo/history.mjs";
import { myRequestList } from "@/lib/media/requestStatus";

describe("createDemoDecisions", () => {
  it("stores a reason for the declined requests of the admin and the friend, once", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "decisions-"));
    const databaseUrl = `file:${path.join(dir, "demo.db")}`;
    const client = createClient({ url: databaseUrl });
    try {
      await client.execute("CREATE TABLE request_decisions (request_id integer PRIMARY KEY, decision text, reason text, by_user_id text, at integer)");
      const now = Date.parse("2026-10-15T10:00:00Z");
      await createDemoDecisions({ databaseUrl, now });
      await createDemoDecisions({ databaseUrl, now });
      const { rows } = await client.execute("SELECT request_id, decision, reason, at FROM request_decisions ORDER BY request_id");
      // Recent enough on the demo's clock for the person who asked to still see them.
      const declined = rows.filter((r) => r.decision === "declined").map((r) => ({ id: `os-${r.request_id}`, title: "x", kind: "movie" as const, year: 2025, status: "declined" as const, user: "1", requested: "" }));
      const decisions = new Map(rows.filter((r) => r.decision === "declined").map((r) => [Number(r.request_id), { decision: "declined" as const, reason: String(r.reason), at: new Date(Number(r.at) * 1000) }]));
      const shown = myRequestList(declined, { movies: null, series: null, downloads: null }, decisions, now);
      expect(shown.map((r) => r.id).sort()).toEqual(["os-29", "os-42"]);
      expect(shown.every((r) => r.reason)).toBe(true);
      // The older ones have left the current list: they are what "Earlier" holds.
      expect(rows.map((r) => [r.request_id, r.decision])).toEqual([[10, "declined"], [12, "approved"], [13, "declined"], [14, "approved"], [29, "declined"], [42, "declined"]]);
      for (const row of rows) expect([...REQUESTS, ...LONG_AGO].find((r) => r.id === row.request_id)?.status).toBe(row.decision === "declined" ? 3 : 2);
    } finally {
      client.close();
      await rm(dir, { recursive: true, force: true });
    }
  });

  // The visual check starts this demo on the base branch's code too, which may be older than the table.
  it("starts without reasons on a database that has no table for them", async () => {
    const dir = await mkdtemp(path.join(tmpdir(), "decisions-"));
    try {
      await expect(createDemoDecisions({ databaseUrl: `file:${path.join(dir, "demo.db")}` })).resolves.toBeUndefined();
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  });
});

describe("deciding in a running demo", () => {
  const post = { method: "POST" } as never;

  it("keeps what was decided about a catalogue request", async () => {
    const requesting = createRequesting({ adminId: 1, requests: REQUESTS });
    const waiting = REQUESTS.find((r) => r.id === 36)!;
    expect(await requesting.handle(post, "request/36/approve", undefined, [])).toMatchObject({ id: 36, status: 2 });
    expect(requesting.current(waiting).status).toBe(2);
    expect(await requesting.handle({ method: "GET" } as never, "request/36", undefined, [])).toMatchObject({ status: 2 });
    expect(waiting.status).toBe(1);
    expect(await requesting.handle(post, "request/999/decline", undefined, [])).toBeUndefined();
  });

  it("really removes a catalogue request, also one only some lists hold", async () => {
    const requesting = createRequesting({ adminId: 1, requests: REQUESTS, older: LONG_AGO });
    const get = { method: "GET" } as never;
    expect(await requesting.handle(get, "request/14", undefined, [])).toMatchObject({ status: 2, media: { status: 3 } });
    await requesting.handle({ method: "DELETE" } as never, "request/14", undefined, []);
    expect(await requesting.handle(get, "request/14", undefined, [])).toBeUndefined();
    expect(requesting.listed(LONG_AGO).map((r) => r.id)).not.toContain(14);
    await requesting.handle({ method: "DELETE" } as never, "request/36", undefined, []);
    expect(requesting.listed(REQUESTS)).toHaveLength(REQUESTS.length - 1);
  });

  it("decides a request made while it runs", async () => {
    const requesting = createRequesting({ adminId: 1, requests: REQUESTS });
    const body = (async function* () {
      yield JSON.stringify({ mediaType: "movie", mediaId: 9103 });
    })();
    const made = await requesting.handle(Object.assign(body, { method: "POST" }) as never, "request", "3", []);
    expect(await requesting.handle(post, `request/${made!.id}/decline`, undefined, [])).toMatchObject({ status: 3 });
  });
});
