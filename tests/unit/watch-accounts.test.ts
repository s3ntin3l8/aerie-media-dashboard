// With which accounts a person watches: the admin's choice, the route and the snapshot, on the in-memory
// database. Only the session and the two media servers (fetch) are stand-ins.
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/auth", () => ({ auth: vi.fn(async () => ({ user: {} })) }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn() }));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

import { eq } from "drizzle-orm";
import { setWatchAccounts } from "@/app/(portal)/admin/account-actions";
import { GET } from "@/app/api/admin/watch-accounts/route";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { WatchAccounts } from "@/lib/admin/watchAccountTypes";
import { encrypt } from "@/lib/crypto";
import { getSnapshot } from "@/lib/data/snapshot";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { clearCache } from "@/lib/integrations/clients";
import { invalidateRegistryCache } from "@/lib/integrations/registry";
import { getSessionUser } from "@/lib/session";

const CLEO_JF = "jf-cleo";
const down = { tautulli: false, jellyfin: false };

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });

/** Tautulli knows cleo (11), milo (22) and a stranger (33) by e-mail; Jellyfin knows names only. */
async function upstream(input: string | URL | Request): Promise<Response> {
  const url = new URL(String(input));
  if (url.hostname === "tautulli.test") {
    if (down.tautulli) return json({}, 500);
    if (url.searchParams.get("cmd") !== "get_users") return json({ response: { data: {} } });
    return json({
      response: {
        result: "success",
        data: [
          { user_id: 0, username: "Local" },
          { user_id: 11, username: "cleo", friendly_name: "Cleo H", email: "CLEO@x.test" },
          { user_id: 22, username: "milo@x.test", friendly_name: "Milo B", email: "milo@x.test" },
          { user_id: 33, username: "who@else.test", friendly_name: "who@else.test", email: "who@else.test" },
        ],
      },
    });
  }
  if (url.hostname === "jellyfin.test") {
    if (down.jellyfin) return json({}, 500);
    if (url.pathname === "/Users") return json([{ Id: CLEO_JF, Name: "cleo", Policy: { IsDisabled: false } }, { Id: "jf-old", Name: "attic", Policy: { IsDisabled: true } }, { Id: "jf-mail", Name: "box@x.test" }]);
    if (url.pathname === "/Sessions") return json([{ Id: "s1", UserId: CLEO_JF.toUpperCase(), UserName: "cleo", DeviceName: "TV", NowPlayingItem: { Id: "i1", Name: "Harbour Lights", Type: "Movie" } }]);
  }
  return json({}, 404);
}

const as = (role: "admin" | "user") =>
  vi.mocked(getSessionUser).mockResolvedValue({ id: role === "admin" ? "boss" : "cleo", name: "Somebody", email: "", role, groups: [], levels: role === "admin" ? ADMIN_LEVELS : NO_LEVELS });
const linkOf = async (id: string) => (await db.select().from(schema.accountLinks).where(eq(schema.accountLinks.portalUserId, id)))[0];
const ask = (query = "") => GET(new Request(`http://aerie.example/api/admin/watch-accounts${query}`));
const read = async () => (await (await ask()).json()) as WatchAccounts;

beforeAll(async () => {
  await ensureDb();
  for (const id of ["tautulli", "jellyfin"]) {
    await db.insert(schema.services).values({ id, name: id, cat: "stream", icon: "dns", host: `${id}.test`, baseUrl: `http://${id}.test` });
    await db.insert(schema.serviceSecrets).values({ serviceId: id, kind: "apiKey", ...encrypt("key"), updatedAt: new Date() });
  }
  for (const [id, name] of [["boss", "Boss"], ["cleo", "Cleo Hart"], ["milo", "Milo Brandt"]]) {
    await db.insert(schema.users).values({ id, name, email: `${id}@x.test`, role: id === "boss" ? "admin" : "user", createdAt: new Date() });
  }
});

beforeEach(async () => {
  as("admin");
  clearCache();
  invalidateRegistryCache();
  down.tautulli = down.jellyfin = false;
  await db.delete(schema.accountLinks);
  await db.delete(schema.actionLog);
  await db.update(schema.services).set({ active: true });
  vi.stubGlobal("fetch", vi.fn(upstream));
  vi.spyOn(console, "warn").mockImplementation(() => {});
});
afterEach(() => vi.unstubAllGlobals());

describe("setWatchAccounts", () => {
  it("refuses a member and writes nothing", async () => {
    as("user");
    await expect(setWatchAccounts({ userId: "cleo", jellyfin: CLEO_JF })).rejects.toThrow("forbidden");
    expect(await linkOf("cleo")).toBeUndefined();
  });

  it("writes only the columns of the choice, and logs it", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "cleo", overseerrUserId: "7", linked: true });
    expect(await setWatchAccounts({ userId: "cleo", jellyfin: CLEO_JF })).toEqual({ ok: true });
    expect(await setWatchAccounts({ userId: "cleo", plex: "33" })).toEqual({ ok: true });
    expect(await linkOf("cleo")).toEqual({ portalUserId: "cleo", plexUserId: null, tautulliUserId: "33", jellyfinUserId: CLEO_JF, overseerrUserId: "7", linked: true });
    expect((await db.select().from(schema.actionLog)).map((r) => [r.serviceId, r.target, r.ok])).toEqual([["jellyfin", "Cleo Hart (Jellyfin)", true], ["tautulli", "Cleo Hart (Plex)", true]]);
  });

  it("clears a choice, also a Plex id in the older column, without asking the servers", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "cleo", plexUserId: "33", tautulliUserId: "33", jellyfinUserId: CLEO_JF });
    down.tautulli = down.jellyfin = true;
    expect(await setWatchAccounts({ userId: "cleo", plex: null })).toEqual({ ok: true });
    expect(await linkOf("cleo")).toMatchObject({ plexUserId: null, tautulliUserId: null, jellyfinUserId: CLEO_JF });
    expect(await setWatchAccounts({ userId: "cleo", jellyfin: null })).toEqual({ ok: true });
    expect((await linkOf("cleo")).jellyfinUserId).toBeNull();
  });

  it.each([
    ["an id the server doesn't know", { userId: "cleo", jellyfin: "jf-nobody" }, /doesn't have this account/],
    ["Tautulli's anonymous user", { userId: "cleo", plex: "0" }, /doesn't have this account/],
    ["an unknown person", { userId: "nobody", jellyfin: CLEO_JF }, /no longer exists/],
    ["no choice at all", { userId: "cleo" }, /isn't a choice/],
    ["an empty id", { userId: "cleo", plex: " " }, /isn't a choice/],
    ["something that is no id", { userId: "cleo", plex: 11 as never }, /isn't a choice/],
  ])("refuses %s", async (_, change, error) => {
    expect(await setWatchAccounts(change)).toEqual({ ok: false, error: expect.stringMatching(error) });
    expect(await db.select().from(schema.accountLinks)).toEqual([]);
  });

  it("refuses an account linked to someone else, however its id is written, and names them", async () => {
    await db.insert(schema.accountLinks).values([{ portalUserId: "milo", jellyfinUserId: " JF-CLEO ", plexUserId: "33" }]);
    const refusal = { ok: false, error: "This account already belongs to Milo Brandt." };
    expect(await setWatchAccounts({ userId: "cleo", jellyfin: CLEO_JF })).toEqual(refusal);
    expect(await setWatchAccounts({ userId: "cleo", plex: "33" })).toEqual(refusal);
    expect(await linkOf("cleo")).toBeUndefined();
  });

  it("refuses a Plex account found for someone else by e-mail, unless they are linked to another", async () => {
    expect(await setWatchAccounts({ userId: "cleo", plex: "22" })).toEqual({ ok: false, error: "This account already belongs to Milo Brandt." });
    expect(await setWatchAccounts({ userId: "milo", plex: "33" })).toEqual({ ok: true });
    expect(await setWatchAccounts({ userId: "cleo", plex: "22" })).toEqual({ ok: true });
  });

  it("gives one account to one person when two are saved at once", async () => {
    const results = await Promise.all(["cleo", "milo"].map((userId) => setWatchAccounts({ userId, jellyfin: CLEO_JF })));
    expect(results.filter((r) => r.ok)).toHaveLength(1);
    expect((await db.select().from(schema.accountLinks)).filter((l) => l.jellyfinUserId === CLEO_JF)).toHaveLength(1);
  });

  it("changes nothing while the server can't be read", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "cleo", jellyfinUserId: "jf-old" });
    down.jellyfin = true;
    expect(await setWatchAccounts({ userId: "cleo", jellyfin: CLEO_JF })).toEqual({ ok: false, error: expect.stringMatching(/Jellyfin's accounts couldn't be read/) });
    expect((await linkOf("cleo")).jellyfinUserId).toBe("jf-old");
  });
});

describe("the snapshot", () => {
  it("gives a Jellyfin stream to the person once the account is linked", async () => {
    const owner = async () => (await getSnapshot()).nowPlaying.find((s) => s.src === "jellyfin")?.portalUser;
    expect(await owner()).toBeUndefined();
    await setWatchAccounts({ userId: "milo", jellyfin: CLEO_JF });
    // By the account alone: its name is another member's.
    expect(await owner()).toBe("milo");
  });
});

describe("GET /api/admin/watch-accounts", () => {
  it("refuses a member, and an admin who previews as one", async () => {
    expect((await ask("?as=friend")).status).toBe(403);
    as("user");
    expect((await ask()).status).toBe(403);
  });

  it("sends both lists and who has which account", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "cleo", tautulliUserId: "33", jellyfinUserId: "JF-Cleo" });
    expect(await read()).toEqual({
      servers: {
        plex: [
          { id: "33", name: "Account 33", disabled: false },
          { id: "11", name: "cleo", disabled: false },
          { id: "22", name: "Milo B", disabled: false },
        ],
        jellyfin: [
          { id: "jf-mail", name: "Account jf-mail", disabled: false },
          { id: "jf-old", name: "attic", disabled: true },
          { id: CLEO_JF, name: "cleo", disabled: false },
        ],
      },
      people: {
        boss: { plex: null, jellyfin: null, plexByEmail: null },
        // What is found without the choice is still said, for the select's first option.
        cleo: { plex: "33", jellyfin: CLEO_JF, plexByEmail: "cleo" },
        milo: { plex: null, jellyfin: null, plexByEmail: "Milo B" },
      },
    });
  });

  it("sends no account's e-mail address, also when its name is one", async () => {
    // A person's own id can be their address (a local account), so only what comes from the servers is looked at.
    const { servers, people } = await read();
    expect(servers.plex).toHaveLength(3);
    expect(JSON.stringify([servers, Object.values(people)])).not.toContain("@");
  });

  it("keeps the choice when a server can't be read, and leaves out one that isn't set up", async () => {
    await db.insert(schema.accountLinks).values({ portalUserId: "cleo", jellyfinUserId: CLEO_JF });
    down.jellyfin = true;
    await db.update(schema.services).set({ active: false }).where(eq(schema.services.id, "tautulli"));
    invalidateRegistryCache();
    const { servers, people } = await read();
    expect(servers).toEqual({ jellyfin: null });
    expect(people.cleo.jellyfin).toBe(CLEO_JF);
  });
});
