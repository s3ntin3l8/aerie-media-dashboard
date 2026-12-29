// A person's own devices: turning on and off, someone else's device, levels.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createECDH, randomBytes } from "node:crypto";

const lookup = vi.fn();
vi.mock("node:dns/promises", () => ({ lookup: (...a: unknown[]) => lookup(...a) }));
let status = 201;
vi.mock("node:https", () => ({
  request: (_options: unknown, onResponse: (res: unknown) => void) => ({ on: () => {}, end: () => onResponse({ statusCode: status, destroy: () => {} }) }),
}));
const getSessionUser = vi.fn();
vi.mock("@/lib/session", () => ({ getSessionUser: () => getSessionUser() }));
vi.mock("next/navigation", () => ({ notFound: () => { throw new Error("NOT_FOUND"); } }));
vi.mock("@/components/views/Notifications", () => ({ Notifications: () => null }));
vi.mock("@/styles/notifications.css", () => ({}));

import {
  getNotificationStateAction, releaseForeignEndpointAction, removeDeviceAction, removeEndpointAction,
  saveDeviceAction, sendTestAction, setKindsAction,
} from "@/app/(portal)/notifications/actions";
import NotificationsPage from "@/app/(portal)/notifications/page";
import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { env } from "@/lib/env";
import { MAX_DEVICES } from "@/lib/notifications/devices";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { mirrorUser } from "@/lib/integrations/registry";

const setPushOff = (off: boolean) => Object.assign(env, { pushOff: off });
const keys = () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
};
const URL_A = "https://push.example.com/a";
const input = (endpoint = URL_A, name = "Phone") => ({ endpoint, keys: keys(), name });
const as = (id: string, levels = NO_LEVELS, role: "admin" | "user" = "user") => getSessionUser.mockResolvedValue({ id, role, levels });
const mine = async (endpoint: string | null = URL_A) => (await getNotificationStateAction(endpoint))!.devices;

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  setPushOff(false);
  lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.delete(schema.users);
  for (const id of ["ada", "bob"]) await mirrorUser({ id, name: id, email: `${id}@x`, role: "user", groups: [] });
  as("ada");
});

describe("turning on and off", () => {
  it("saves this browser with the kinds the person may get, and hands out no endpoint or key", async () => {
    expect(await saveDeviceAction(input())).toEqual({ ok: true });
    const state = (await getNotificationStateAction(URL_A))!;
    expect(state.kinds).toEqual(["announcements"]);
    expect(state.devices).toEqual([expect.objectContaining({ name: "Phone", kinds: ["announcements"], current: true, lastOkAt: null })]);
    expect(JSON.stringify(state)).not.toContain("push.example.com");
    expect((await mine(null))[0].current).toBe(false);
    await removeEndpointAction(URL_A);
    expect(await mine()).toEqual([]);
  });

  it("keeps the choices of the same person, and moves a browser to whoever registers it", async () => {
    as("ada", ADMIN_LEVELS);
    await saveDeviceAction(input());
    const [before] = await mine();
    await setKindsAction(before.id, ["system"]);
    await saveDeviceAction(input(URL_A, "New name"));
    expect(await mine()).toEqual([{ ...before, name: "New name", kinds: ["system"] }]);
    as("bob");
    await saveDeviceAction(input());
    const [moved] = await mine();
    expect(moved.id).not.toBe(before.id);
    expect(moved.kinds).toEqual(["announcements"]);
    as("ada");
    expect(await mine()).toEqual([]);
  });

  it.each([
    ["no keys", { endpoint: URL_A, keys: null as never }],
    ["a short auth key", { endpoint: URL_A, keys: { ...keys(), auth: "abc" } }],
    ["an http endpoint", { endpoint: "http://push.example.com/a", keys: keys() }],
    ["a private address", { endpoint: "https://inside.example.com/a", keys: keys() }],
  ])("refuses %s in plain words", async (_name, bad) => {
    lookup.mockImplementation(async (host: string) => [{ address: host.startsWith("inside") ? "10.0.0.1" : "93.184.216.34", family: 4 }]);
    expect(await saveDeviceAction({ name: "x", ...bad })).toEqual({ ok: false, message: "This browser's notification service can't be used." });
    expect(await mine()).toEqual([]);
  });

  it("cleans the device's name, and keeps only the newest devices", async () => {
    await saveDeviceAction(input(URL_A, "\n\u0000"));
    expect((await mine())[0].name).toBe("Device");
    await saveDeviceAction({ ...input("https://push.example.com/n"), name: 5 as never });
    for (let i = 0; i < MAX_DEVICES; i++) await saveDeviceAction(input(`https://push.example.com/${i}`, "d".repeat(99)));
    const list = await mine();
    expect(list).toHaveLength(MAX_DEVICES);
    expect(list.at(-1)!.name).toHaveLength(60);
  });
});

describe("someone else's device", () => {
  it("can't be removed, changed or tested", async () => {
    await saveDeviceAction(input());
    const [{ id }] = await mine();
    as("bob");
    const gone = { ok: false, message: "That device is no longer in your list." };
    expect(await removeDeviceAction(id)).toEqual(gone);
    expect(await setKindsAction(id, [])).toEqual(gone);
    expect(await sendTestAction(id)).toEqual(gone);
    await removeEndpointAction(URL_A);
    as("ada");
    expect(await mine()).toHaveLength(1);
    expect(await removeDeviceAction(id)).toEqual({ ok: true });
  });

  it("is forgotten when its browser now belongs to another session", async () => {
    await saveDeviceAction(input());
    expect(await releaseForeignEndpointAction(URL_A)).toBe(false);
    as("bob");
    expect(await releaseForeignEndpointAction(URL_A)).toBe(true);
    as("ada");
    expect(await mine()).toEqual([]);
  });
});

describe("levels", () => {
  it("can't choose a kind the person may not have", async () => {
    await saveDeviceAction(input());
    const [{ id }] = await mine();
    await setKindsAction(id, ["system", "approvals", "announcements", "nonsense" as never]);
    expect((await mine())[0].kinds).toEqual(["announcements"]);
    await setKindsAction(id, "system" as never);
    expect((await mine())[0].kinds).toEqual([]);
  });
});

describe("the test button and failures", () => {
  it("says a demo sends nothing", async () => {
    await saveDeviceAction(input());
    setPushOff(true);
    expect(await sendTestAction((await mine())[0].id)).toEqual({ ok: false, message: "This is a demo: it sends no notifications." });
    expect((await getNotificationStateAction(null))!.off).toBe(true);
  });

  it.each([
    [201, { ok: true, message: "Test sent. It should arrive in a few seconds." }],
    [500, { ok: false, message: "The test could not be sent. Please try again later." }],
    [410, { ok: false, message: "This device is no longer registered. Turn notifications on again." }],
  ])("says what became of a test the push service answered %i", async (code, result) => {
    await saveDeviceAction(input());
    status = code;
    expect(await sendTestAction((await mine())[0].id)).toEqual(result);
  });

  it("needs a signed-in person", async () => {
    as("anon");
    await expect(saveDeviceAction(input())).rejects.toThrow("unauthorized");
    await expect(getNotificationStateAction(null)).rejects.toThrow("unauthorized");
    await expect(NotificationsPage()).rejects.toThrow("NOT_FOUND");
  });

  it("opens the page for everyone signed in, with their kinds", async () => {
    expect((await NotificationsPage()).props).toEqual({ kinds: ["announcements"], off: false });
  });

  it("gives technical reasons to admins only, and reads as nothing when the database fails", async () => {
    const select = vi.spyOn(db, "select").mockImplementation(() => { throw new Error("SQLITE_BROKEN"); });
    expect(await getNotificationStateAction(null)).toBeNull();
    select.mockRestore();
    const del = vi.spyOn(db, "delete").mockImplementation(() => { throw new Error("SQLITE_BROKEN"); });
    expect(await removeDeviceAction("x")).toEqual({ ok: false, message: "That didn't work. Please try again." });
    as("ada", ADMIN_LEVELS, "admin");
    expect(await removeDeviceAction("x")).toEqual({ ok: false, message: "SQLITE_BROKEN" });
    del.mockRestore();
  });
});
