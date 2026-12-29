// Sending, against a real database. Only the network is stubbed.
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createECDH, randomBytes } from "node:crypto";
import { EventEmitter } from "node:events";
import { eq } from "drizzle-orm";

const lookup = vi.fn();
vi.mock("node:dns/promises", () => ({ lookup: (...a: unknown[]) => lookup(...a) }));
type Options = { hostname: string; path: string; headers: Record<string, string>; agent: unknown; lookup: (h: string, o: { all?: boolean }, cb: (...a: unknown[]) => void) => void };
const sent: { options: Options; body: Buffer }[] = [];
let answer: (options: Options) => number | Error = () => 201;
vi.mock("node:https", () => ({
  request: (options: Options, onResponse: (res: unknown) => void) => {
    const req = new EventEmitter() as EventEmitter & { end: (b: Buffer) => void };
    req.end = (body) => {
      sent.push({ options, body });
      const result = answer(options);
      if (result instanceof Error) req.emit("error", result);
      else onResponse({ statusCode: result, destroy: vi.fn() });
    };
    return req;
  },
}));

import { db, schema } from "@/lib/db/client";
import { ensureDb } from "@/lib/db/bootstrap";
import { env } from "@/lib/env";
import { notify, sendTest } from "@/lib/notifications/send";
import { saveDevice } from "@/lib/notifications/devices";
import { VAPID_STATE_KEY, vapidKeys, vapidPublicKey } from "@/lib/notifications/vapid";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { mirrorUser } from "@/lib/integrations/registry";

const setPushOff = (off: boolean) => Object.assign(env, { pushOff: off });
const keys = () => {
  const ecdh = createECDH("prime256v1");
  ecdh.generateKeys();
  return { p256dh: ecdh.getPublicKey().toString("base64url"), auth: randomBytes(16).toString("base64url") };
};
const person = (id: string, groups: string[]) => mirrorUser({ id, name: id, email: `${id}@x`, role: "user", groups });
const device = (userId: string, host: string, levels = ADMIN_LEVELS) =>
  saveDevice(userId, levels, { endpoint: `https://${host}/send/secret-token`, keys: keys(), name: host });
const devices = () => db.select().from(schema.pushDevices);
const message = { userIds: ["ada", "bob"], kind: "requests" as const, title: "Ready", body: "Tap to watch.", url: "/requests" };

beforeAll(async () => { await ensureDb(); });
beforeEach(async () => {
  sent.length = 0;
  answer = () => 201;
  setPushOff(false);
  lookup.mockReset().mockResolvedValue([{ address: "93.184.216.34", family: 4 }]);
  vi.spyOn(console, "warn").mockImplementation(() => {});
  await db.delete(schema.users);
  await db.delete(schema.sectionPermissions);
  await db.insert(schema.groups).values([{ name: "asking" }, { name: "nothing" }]).onConflictDoNothing();
  await db.insert(schema.sectionPermissions).values({ groupName: "asking", section: "requests", level: "write" });
  await person("ada", ["asking"]);
  await person("bob", ["asking"]);
});

describe("the key pair", () => {
  it("is made once, even by two first requests at once, and keeps the private key encrypted", async () => {
    await db.delete(schema.backgroundState);
    const [a, b] = await Promise.all([vapidPublicKey(), vapidPublicKey()]);
    expect(a).toBe(b);
    const [row] = await db.select().from(schema.backgroundState).where(eq(schema.backgroundState.key, VAPID_STATE_KEY));
    const { privateKey, publicKey } = await vapidKeys();
    expect(publicKey).toBe(a);
    expect(JSON.stringify(row.value)).not.toContain(privateKey);
  });
});

describe("notify", () => {
  it("takes several kinds, sends once per device and checks the level of each", async () => {
    await db.insert(schema.groups).values({ name: "reading" }).onConflictDoNothing();
    await db.insert(schema.sectionPermissions).values({ groupName: "reading", section: "library", level: "read" });
    await person("cleo", ["reading"]);
    await device("cleo", "cleo.example.com");
    await device("ada", "ada.example.com");
    const both = { ...message, userIds: ["ada", "cleo"], kind: ["requests", "follows"] as const };
    // ada has no library read, cleo no requests write: each counts by the kind they may have.
    expect(await notify(both)).toMatchObject({ sent: 2 });
    sent.length = 0;
    await db.update(schema.pushDevices).set({ kinds: ["requests"] });
    expect(await notify(both)).toMatchObject({ sent: 1 });
    expect(sent[0].options.hostname).toBeDefined();
    await db.update(schema.pushDevices).set({ kinds: ["follows"] });
    expect(await notify({ ...message, userIds: ["cleo"], kind: "requests" })).toMatchObject({ sent: 0 });
    expect(await notify({ ...message, userIds: ["cleo"], kind: ["requests", "follows"] })).toMatchObject({ sent: 1 });
  });

  it("does not fail once a message is out, when the device can't be updated", async () => {
    await device("ada", "one.example.com");
    const update = vi.spyOn(db, "update").mockImplementation(() => { throw new Error("database is locked"); });
    expect(await notify(message)).toEqual({ sent: 1, removed: 0, failed: 0, skipped: 0 });
    update.mockRestore();
  });

  it("sends to every device of these people, to the checked address, encrypted", async () => {
    await device("ada", "one.example.com");
    await device("bob", "two.example.com");
    expect(await notify(message)).toEqual({ sent: 2, removed: 0, failed: 0, skipped: 0 });
    const { options, body } = sent[0];
    expect(options.path).toBe("/send/secret-token");
    expect(options.agent).toBe(false);
    expect(options.headers.Authorization).toMatch(/^vapid /);
    expect(body.toString()).not.toContain("Ready");
    // Whatever the name answers by now, the connection goes where the check looked.
    const one = vi.fn();
    options.lookup("x", {}, one);
    expect(one).toHaveBeenCalledWith(null, "93.184.216.34", 4);
    options.lookup("x", { all: true }, one);
    expect(one).toHaveBeenLastCalledWith(null, [{ address: "93.184.216.34", family: 4 }]);
    expect((await devices()).every((d) => d.lastOkAt)).toBe(true);
  });

  it("leaves out other people, a kind turned off and a level since lost", async () => {
    await device("ada", "one.example.com");
    await device("bob", "two.example.com");
    await db.update(schema.pushDevices).set({ kinds: ["announcements"] }).where(eq(schema.pushDevices.userId, "bob"));
    expect((await notify({ ...message, userIds: ["ada", "bob", "nobody"] })).sent).toBe(1);
    await person("ada", ["nothing"]);
    expect(await notify(message)).toEqual({ sent: 0, removed: 0, failed: 0, skipped: 0 });
    expect(sent).toHaveLength(1);
  });

  it.each([404, 410])("removes a device the push service answers %i for", async (status) => {
    await device("ada", "one.example.com");
    answer = () => status;
    expect(await notify(message)).toMatchObject({ removed: 1, sent: 0 });
    expect(await devices()).toEqual([]);
  });

  it.each([
    ["a redirect", () => 302],
    ["a server error", () => 500],
    ["a network error", (o: Options) => Object.assign(new Error(`connect ${o.hostname}`), { code: "ECONNRESET" })],
    ["an error naming the host", (o: Options) => new Error(`bad certificate for ${o.hostname}`)],
  ])("keeps the device after %s and logs without the endpoint", async (_name, result) => {
    await device("ada", "one.example.com");
    answer = result as typeof answer;
    expect(await notify(message)).toMatchObject({ failed: 1, removed: 0 });
    expect(sent).toHaveLength(1); // no redirect followed
    expect(await devices()).toHaveLength(1);
    const log = vi.mocked(console.warn).mock.calls.flat().join(" ");
    expect(log).not.toContain("secret-token");
    expect(log).not.toContain("one.example.com");
  });

  it("checks the address again when sending", async () => {
    await device("ada", "one.example.com");
    lookup.mockResolvedValue([{ address: "192.168.1.1", family: 4 }]);
    expect(await notify(message)).toMatchObject({ failed: 1 });
    expect(sent).toHaveLength(0);
  });

  it("gives up on a name that never resolves", async () => {
    await device("ada", "one.example.com");
    vi.spyOn(AbortSignal, "timeout").mockImplementationOnce(() => {
      const abort = new AbortController();
      setTimeout(() => abort.abort(), 5);
      return abort.signal;
    });
    lookup.mockReturnValue(new Promise(() => {}));
    expect(await notify(message)).toMatchObject({ failed: 1 });
    expect(vi.mocked(console.warn).mock.calls.flat().join(" ")).toContain("timed out");
  });

  it("sends nothing where push is off, and never counts that as delivered", async () => {
    await device("ada", "one.example.com");
    setPushOff(true);
    await db.delete(schema.backgroundState);
    expect(await notify(message)).toEqual({ sent: 0, removed: 0, failed: 0, skipped: 1 });
    expect(sent).toHaveLength(0);
    expect(await db.select().from(schema.backgroundState)).toEqual([]);
  });

  it("refuses an address outside Aerie", async () => {
    await expect(notify({ ...message, url: "https://evil.example/" })).rejects.toThrow("path inside Aerie");
  });

  it("clips long texts", async () => {
    await device("ada", "one.example.com");
    expect((await notify({ ...message, title: "t".repeat(9000), body: "b".repeat(9000) })).sent).toBe(1);
    expect(sent[0].body.length).toBeLessThan(4096);
  });
});

describe("sendTest", () => {
  it("sends to one's own device only", async () => {
    await device("ada", "one.example.com", NO_LEVELS);
    const [row] = await devices();
    expect(await sendTest("bob", row.id)).toBeNull();
    expect(await sendTest("ada", row.id)).toMatchObject({ sent: 1 });
  });
});
