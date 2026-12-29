// The real public/sw.js, run against a stand-in for the worker's globals.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const ORIGIN = "https://aerie.example.com";
type Handler = (event: Record<string, unknown>) => void;
const handlers = new Map<string, Handler>();
const self = {
  location: { origin: ORIGIN },
  addEventListener: (type: string, fn: Handler) => handlers.set(type, fn),
  skipWaiting: vi.fn(),
  registration: { showNotification: vi.fn() },
  clients: { claim: vi.fn(), matchAll: vi.fn(), openWindow: vi.fn() },
};
runInNewContext(readFileSync("public/sw.js", "utf8"), { self, URL });

async function fire(type: string, event: Record<string, unknown>) {
  const waits: Promise<unknown>[] = [];
  handlers.get(type)!({ waitUntil: (p: Promise<unknown>) => waits.push(p), ...event });
  await Promise.all(waits);
}
const shown = () => self.registration.showNotification.mock.calls.at(-1)!;
const push = (payload: unknown) => fire("push", { data: { json: () => payload } });
const click = (url: unknown) => fire("notificationclick", { notification: { close: vi.fn(), data: { url } } });
const client = (url: string) => ({ url, focus: vi.fn().mockResolvedValue(undefined), navigate: vi.fn().mockResolvedValue(undefined) });

beforeEach(() => {
  self.registration.showNotification.mockReset();
  self.clients.matchAll.mockReset().mockResolvedValue([]);
  self.clients.openWindow.mockReset();
});

describe("the worker's lifecycle", () => {
  it("keeps the installable handlers", async () => {
    await fire("install", {});
    await fire("activate", {});
    await fire("fetch", {});
    expect(self.skipWaiting).toHaveBeenCalled();
    expect(self.clients.claim).toHaveBeenCalled();
  });
});

describe("push", () => {
  it("shows title, text and keeps the path", async () => {
    await push({ title: "Ready", body: "Tap to watch.", kind: "requests", url: "/requests" });
    expect(shown()).toEqual(["Ready", { body: "Tap to watch.", icon: "/icon-192.png", data: { kind: "requests", url: "/requests" } }]);
  });

  it("drops another address, and still shows something for an unreadable message", async () => {
    await push({ title: "x", url: "https://evil.example/" });
    expect(shown()[1].data.url).toBe("/");
    await fire("push", { data: null });
    expect(shown()[0]).toBe("Aerie");
    await push(null);
    expect(shown()[0]).toBe("Aerie");
  });
});

describe("notificationclick", () => {
  it("opens a window when there is none", async () => {
    await click("/requests");
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/requests`);
  });

  it.each(["https://evil.example/", "//evil.example", "/\\evil.example", "/\n/evil.example", 5])("never opens %j", async (url) => {
    await click(url);
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/`);
  });

  it("uses an existing window, preferring the one already there", async () => {
    const other = client(`${ORIGIN}/`);
    const there = client(`${ORIGIN}/requests`);
    self.clients.matchAll.mockResolvedValue([client("https://elsewhere.example/"), other, there]);
    await click("/requests");
    expect(there.focus).toHaveBeenCalled();
    expect(there.navigate).not.toHaveBeenCalled();
    self.clients.matchAll.mockResolvedValue([other]);
    await click("/requests");
    expect(other.navigate).toHaveBeenCalledWith(`${ORIGIN}/requests`);
    expect(self.clients.openWindow).not.toHaveBeenCalled();
  });

  it("opens a new one when the window can't be navigated", async () => {
    const other = client(`${ORIGIN}/`);
    other.navigate.mockRejectedValue(new TypeError("not controlled"));
    self.clients.matchAll.mockResolvedValue([other]);
    await click("/requests");
    expect(self.clients.openWindow).toHaveBeenCalledWith(`${ORIGIN}/requests`);
  });
});
