// Following, against a real database: who may, only for oneself, and only what the library holds.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const viewer = vi.hoisted(() => ({ user: null as unknown }));
vi.mock("@/lib/session", () => ({ getSessionUser: vi.fn(async () => viewer.user) }));
const services = vi.hoisted(() => ({ on: [] as string[] }));
vi.mock("@/lib/integrations/registry", async (original) => ({
  ...(await original<object>()),
  getServiceConfigs: vi.fn(async () => services.on.map((id) => ({ id, active: true }))),
  getServiceSecret: vi.fn(async (id: string) => (services.on.includes(id) ? "key" : null)),
}));
const arr = vi.hoisted(() => ({ arrGet: vi.fn() }));
vi.mock("@/lib/integrations/clients/arr", () => arr);

import { followSeriesAction, getFollowStateAction, unfollowSeriesAction } from "@/app/(portal)/library/follow-actions";
import { ensureDb } from "@/lib/db/bootstrap";
import { db, schema } from "@/lib/db/client";
import { followsOf } from "@/lib/follows/store";

const signIn = (id: string, levels: Partial<SectionLevels> = { library: "read" }, role = "user") =>
  (viewer.user = { id, name: id, email: `${id}@x`, role, groups: [], levels: { ...NO_LEVELS, ...levels } });
const endpoint = (id: string) => `https://push.example.com/${id}`;
const device = (userId: string) =>
  db.insert(schema.pushDevices).values({ id: userId, userId, endpoint: endpoint(userId), keys: { p256dh: "p", auth: "a" }, name: "Phone", kinds: ["announcements"], createdAt: new Date() });
const kinds = async () => Object.fromEntries((await db.select().from(schema.pushDevices)).map((d) => [d.userId, d.kinds]));

beforeAll(async () => {
  await ensureDb();
  await db.insert(schema.users).values(["ada", "bob"].map((id) => ({ id, name: id, email: `${id}@x`, createdAt: new Date() })));
});
beforeEach(async () => {
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.delete(schema.seriesFollows);
  await db.delete(schema.pushDevices);
  services.on = ["sonarr", "overseerr", "tautulli"];
  arr.arrGet.mockReset().mockResolvedValue([{ tvdbId: 700, tmdbId: 7 }]);
  signIn("ada");
});

describe("follow", () => {
  it("is stored for the signed-in person only, once, and can be undone", async () => {
    expect(await getFollowStateAction(700)).toEqual({ following: false, available: true });
    expect(await followSeriesAction(700, null)).toEqual({ ok: true, following: true, deviceReady: false });
    await followSeriesAction(700, null);
    expect(await followsOf("ada")).toHaveLength(1);
    expect(await followsOf("bob")).toEqual([]);
    expect(await getFollowStateAction(700)).toMatchObject({ following: true });
    signIn("bob");
    await unfollowSeriesAction(700);
    expect(await followsOf("ada")).toHaveLength(1);
    signIn("ada");
    expect(await unfollowSeriesAction(700)).toEqual({ ok: true, following: false, deviceReady: false });
    expect(await followsOf("ada")).toEqual([]);
  });

  it("turns the kind on for this device, never for someone else's", async () => {
    await device("ada");
    await device("bob");
    expect(await followSeriesAction(700, endpoint("bob"))).toMatchObject({ deviceReady: false });
    expect(await followSeriesAction(700, endpoint("ada"))).toMatchObject({ deviceReady: true });
    expect(await followSeriesAction(700, endpoint("ada"))).toMatchObject({ deviceReady: true });
    expect(await kinds()).toEqual({ ada: ["announcements", "follows"], bob: ["announcements"] });
  });

  it("needs `library` read", async () => {
    signIn("ada", {});
    expect(await getFollowStateAction(700)).toBeNull();
    expect(await followSeriesAction(700, null)).toEqual({ ok: false, message: "You may not follow series." });
    expect(await unfollowSeriesAction(700)).toMatchObject({ ok: false });
    expect(await followsOf("ada")).toEqual([]);
    expect(arr.arrGet).not.toHaveBeenCalled();
  });

  it("takes only a series that is in the library", async () => {
    arr.arrGet.mockResolvedValue([]);
    expect(await followSeriesAction(700, null)).toEqual({ ok: false, message: "This series isn't in the library." });
    for (const id of [0, -1, 1.5, Number.NaN]) {
      expect(await followSeriesAction(id, null)).toMatchObject({ ok: false });
      expect(await unfollowSeriesAction(id)).toMatchObject({ ok: false });
      expect(await getFollowStateAction(id)).toBeNull();
    }
    expect(await followsOf("ada")).toEqual([]);
  });

  it("gives the reason of a failure to admins only", async () => {
    arr.arrGet.mockRejectedValue(new Error("sonarr is down"));
    expect(await followSeriesAction(700, null)).toEqual({ ok: false, message: "That didn't work. Please try again." });
    signIn("ada", ADMIN_LEVELS, "admin");
    expect(await followSeriesAction(700, null)).toEqual({ ok: false, message: "sonarr is down" });
    services.on = [];
    expect(await followSeriesAction(700, null)).toMatchObject({ ok: false });
    arr.arrGet.mockResolvedValue({});
    services.on = ["sonarr"];
    expect(await followSeriesAction(700, null)).toMatchObject({ ok: false });
  });

  it("fails plainly when the database does, and still follows when only the device can't be updated", async () => {
    await device("ada");
    const update = vi.spyOn(db, "update").mockImplementationOnce(() => {
      throw new Error("locked");
    });
    expect(await followSeriesAction(700, endpoint("ada"))).toEqual({ ok: true, following: true, deviceReady: false });
    update.mockRestore();
    const fail = () => {
      throw new Error("locked");
    };
    const select = vi.spyOn(db, "select").mockImplementation(fail);
    const remove = vi.spyOn(db, "delete").mockImplementation(fail);
    expect(await getFollowStateAction(700)).toBeNull();
    expect(await unfollowSeriesAction(700)).toEqual({ ok: false, message: "That didn't work. Please try again." });
    select.mockRestore();
    remove.mockRestore();
  });

  it("doesn't swallow other errors", async () => {
    const { getSessionUser } = await import("@/lib/session");
    vi.mocked(getSessionUser).mockRejectedValueOnce(new Error("no database"));
    await expect(followSeriesAction(700, null)).rejects.toThrow("no database");
  });

  it("says when nothing could be told, as this instance is set up", async () => {
    services.on = ["sonarr", "overseerr"];
    expect(await getFollowStateAction(700)).toEqual({ following: false, available: false });
    services.on = ["sonarr", "overseerr", "jellyfin"];
    expect(await getFollowStateAction(700)).toEqual({ following: false, available: true });
  });
});
