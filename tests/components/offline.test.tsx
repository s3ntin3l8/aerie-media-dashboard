import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React from "react";

const nav = vi.hoisted(() => ({ pathname: "/", replace: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.pathname, useRouter: () => ({ replace: nav.replace }) }));
const signOutAction = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/actions", () => ({ signOutAction }));
const portal = vi.hoisted(() => ({ value: null as unknown }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));

import { OfflineSupport, saveLastKnown } from "@/components/offline/OfflineSupport";
import { SignedOutCleanup } from "@/components/offline/SignedOutCleanup";
import { disableChanges } from "@/lib/offline/guard";
import { probe, reportUnanswered } from "@/lib/offline/connection";
import { swUrl } from "@/lib/offline/swUrl";
import { endSession, leaveDevice } from "@/lib/offline/signOut";
import { claim, forget, lastPath, MAX_AGE_MS, PENDING_KEY, read, STORE_KEY, ticket, write } from "@/lib/offline/store";

const levels = { requests: "write", approvals: "none", library: "none", downloads: "none", streams: "none", system: "read" };
const as = (id: string, mine: Record<string, string> = levels) => {
  portal.value = { user: { id, role: "user", levels: mine }, levels: mine, role: "user" };
};
const online = (value: boolean) => Object.defineProperty(navigator, "onLine", { configurable: true, value });
const json = (body: unknown) => ({ ok: true, redirected: false, json: async () => body });
const mine = { ok: true, linked: true, items: [{ id: "os-1", title: "The Paper Harbour", kind: "movie", year: 2024, asked: "1 Oct", state: "looking" }] };
const simple = { headline: "All good", detail: "Fine.", answers: [{ key: "watching", title: "Watching", word: "Working", text: "Play.", tone: "ok" }], chip: {}, checkedAt: "" };
const keys = () => Array.from({ length: localStorage.length }, (_, i) => localStorage.key(i)!);
let health = true;
const fetchMock = vi.fn(async (url: string) => {
  if (url === "/api/health") return { ok: health };
  return json(url === "/api/requests/mine" ? mine : simple);
});

beforeEach(() => {
  vi.useFakeTimers();
  localStorage.clear();
  nav.pathname = "/";
  nav.replace.mockReset();
  signOutAction.mockReset().mockResolvedValue(undefined);
  fetchMock.mockClear();
  health = true;
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/");
  online(true);
  as("u1");
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  online(true);
});

describe("what the device keeps", () => {
  it("is the person's own requests and the status, with their time", async () => {
    render(<OfflineSupport />);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    const data = read()!;
    expect(data.owner).toEqual(expect.any(String));
    expect(data.requests!.items).toEqual([{ title: "The Paper Harbour", year: 2024, text: expect.any(String) }]);
    expect(data.status!.value.answers).toEqual([{ title: "Watching", word: "Working", text: "Play.", tone: "ok" }]);
    expect(data.requests!.at).toBe(Date.now());
    expect(data.path!.href).toBe("/");
    fetchMock.mockClear();
    await act(() => vi.advanceTimersByTimeAsync(120_000));
    expect(fetchMock).toHaveBeenCalledWith("/api/requests/mine", { cache: "no-store" });
  });

  it("leaves out, and deletes, what the person may not read", async () => {
    claim("u1");
    write(ticket("u1"), { status: { at: Date.now(), value: { headline: "", detail: "", answers: [] } } });
    await saveLastKnown("u1", { requests: true, status: false });
    expect(read()!.status).toBeUndefined();
    await saveLastKnown("u1", { requests: false, status: false });
    expect(read()!.requests).toBeUndefined();
  });

  it("keeps what was there when a read fails", async () => {
    claim("u1");
    await saveLastKnown("u1", { requests: true, status: true });
    fetchMock.mockImplementationOnce(async () => ({ ok: false }) as never).mockImplementationOnce(async () => {
      throw new TypeError("offline");
    });
    await saveLastKnown("u1", { requests: true, status: true });
    expect(read()!.requests!.items).toHaveLength(1);
    expect(read()!.status).toBeDefined();
  });

  it("is deleted when someone else signs in", async () => {
    claim("u1");
    await saveLastKnown("u1", { requests: true, status: true });
    localStorage.setItem("aerie.lastService", "sonarr");
    localStorage.setItem("aerie.theme", "light");
    as("u2");
    render(<OfflineSupport />);
    expect(ticket("u2")).not.toBeNull();
    expect(ticket("u1")).toBeNull();
    expect(read()!.requests).toBeUndefined();
    expect(localStorage.getItem("aerie.lastService")).toBeNull();
    expect(localStorage.getItem("aerie.theme")).toBe("light");
  });

  it("is never written for a session without a person", async () => {
    as("anon");
    render(<OfflineSupport />);
    await act(() => vi.advanceTimersByTimeAsync(3000));
    expect(localStorage.getItem(STORE_KEY)).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("drops anything older than 7 days", () => {
    claim("u1");
    write(ticket("u1"), { path: { at: Date.now(), href: "/requests" }, requests: { at: Date.now(), items: [] } });
    vi.advanceTimersByTime(MAX_AGE_MS + 1);
    expect(lastPath("u1")).toBeNull();
    claim("u1");
    expect(read()).toEqual({ owner: expect.any(String), token: expect.any(String) });
  });
});

describe("signing out", () => {
  it("leaves nothing personal, and a late answer doesn't bring it back", async () => {
    claim("u1");
    let answer!: (value: unknown) => void;
    fetchMock.mockImplementationOnce(() => new Promise((resolve) => (answer = resolve)) as never);
    const saving = saveLastKnown("u1", { requests: true, status: false });
    localStorage.setItem("aerie.lastService", "sonarr");
    localStorage.setItem("aerie.theme", "dark");
    leaveDevice();
    answer(json(mine));
    await saving;
    expect(keys().sort()).toEqual([PENDING_KEY, "aerie.theme"].sort());
  });

  it("finishes later when the server can't be reached", async () => {
    signOutAction.mockRejectedValueOnce(new TypeError("offline"));
    leaveDevice();
    await endSession(signOutAction);
    window.dispatchEvent(new Event("online"));
    expect(signOutAction).toHaveBeenCalledTimes(2);
  });

  it("is completed on the next visit when it never reached the server", () => {
    localStorage.setItem(PENDING_KEY, "1");
    render(<OfflineSupport />);
    expect(signOutAction).toHaveBeenCalled();
    expect(read()).toBeNull();
  });

  it("never keeps the address, signed in or signed out", () => {
    claim("ann@example.com");
    expect(JSON.stringify(localStorage.getItem(STORE_KEY))).not.toContain("ann");
    leaveDevice();
    expect(keys().map((k) => localStorage.getItem(k))).toEqual(["1"]);
  });

  it("the sign-in page deletes what is left, however the session ended", () => {
    claim("u1");
    localStorage.setItem(PENDING_KEY, "1");
    render(<SignedOutCleanup />);
    expect(localStorage.length).toBe(0);
  });

  it("a sign-in from a page opened before clears a later note", () => {
    render(<SignedOutCleanup />);
    localStorage.setItem(PENDING_KEY, "1");
    window.dispatchEvent(new Event("submit"));
    expect(localStorage.getItem(PENDING_KEY)).toBeNull();
  });

  it("copes with a browser without storage", () => {
    const blocked = () => {
      throw new Error("blocked");
    };
    const spies = [vi.spyOn(Storage.prototype, "getItem"), vi.spyOn(Storage.prototype, "setItem"), vi.spyOn(Storage.prototype, "removeItem"), vi.spyOn(Storage.prototype, "key")];
    spies.forEach((spy) => spy.mockImplementation(blocked));
    expect(() => {
      claim("u1");
      forget();
      leaveDevice();
      render(<SignedOutCleanup />);
      render(<OfflineSupport />);
    }).not.toThrow();
    spies.forEach((spy) => spy.mockRestore());
  });
});

describe("a launch from the home screen", () => {
  const remember = (href: string, owner = "u1") => {
    claim(owner);
    write(ticket(owner), { path: { at: Date.now(), href } });
  };
  const launch = () => {
    window.history.replaceState(null, "", "/?launch=home");
    render(<OfflineSupport />);
  };

  it("returns to the last page", () => {
    remember("/requests");
    launch();
    expect(nav.replace).toHaveBeenCalledWith("/requests");
  });

  it.each(["//evil.example", "/login", "/api/health", "/downloads"])("goes to the start page instead of %s", (href) => {
    remember(href);
    launch();
    expect(nav.replace).toHaveBeenCalledWith("/");
  });

  it("never overrides a link or a notification", () => {
    remember("/requests");
    render(<OfflineSupport />);
    nav.pathname = "/system";
    window.history.replaceState(null, "", "/system?launch=home");
    render(<OfflineSupport />);
    expect(nav.replace).not.toHaveBeenCalled();
  });

  it("never returns to someone else's page", () => {
    remember("/requests", "u2");
    launch();
    expect(nav.replace).toHaveBeenCalledWith("/");
  });
});

describe("a lost connection", () => {
  const page = (
    <>
      <button className="btn btn-primary">Approve</button>
      <button className="btn btn-danger" disabled>Busy</button>
      <button className="btn">Close</button>
      <OfflineSupport />
    </>
  );
  const button = (name: string) => screen.getByRole("button", { name }) as HTMLButtonElement;

  it("says so, turns off what changes something, and undoes both", async () => {
    render(page);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    online(false);
    await act(async () => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByRole("status")).toHaveTextContent("No connection");
    expect(button("Approve").disabled).toBe(true);
    expect(button("Close").disabled).toBe(false);
    online(true);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    expect(button("Approve").disabled).toBe(false);
    expect(button("Busy").disabled).toBe(true);
  });

  it("says Aerie can't be reached when the network is up, and asks again until it answers", async () => {
    render(page);
    health = false;
    await act(async () => {
      reportUnanswered();
    });
    expect(screen.getByRole("status")).toHaveTextContent("Aerie can't be reached");
    health = true;
    await act(() => vi.advanceTimersByTimeAsync(5000));
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("starts that way when opened without a network", async () => {
    online(false);
    await act(async () => {
      render(page);
    });
    expect(button("Approve").disabled).toBe(true);
    expect(await probe()).toBe("offline");
  });

  it("treats a health route that can't be fetched as unreachable", async () => {
    fetchMock.mockRejectedValueOnce(new TypeError("down"));
    expect(await probe()).toBe("unreachable");
  });

  it("turns off marked controls of any kind", () => {
    document.body.innerHTML = '<input type="checkbox" data-changes><select data-changes></select><button data-changes data-offline-ok>ok</button>';
    const restore = disableChanges();
    expect([...document.body.children].map((c) => (c as HTMLInputElement).disabled)).toEqual([true, true, false]);
    restore();
    document.body.innerHTML = "";
  });

  it("follows buttons that appear or change while away", async () => {
    document.body.innerHTML = '<button class="btn-primary" id="a">A</button>';
    const a = document.getElementById("a") as HTMLButtonElement;
    const restore = disableChanges();
    a.disabled = false; // the view enables it
    await Promise.resolve();
    expect(a.disabled).toBe(true);
    const late = document.createElement("button");
    late.type = "submit";
    document.body.append(late);
    await Promise.resolve();
    expect(late.disabled).toBe(true);
    late.setAttribute("disabled", ""); // the view's own now
    await Promise.resolve();
    restore();
    expect(a.disabled).toBe(false);
    expect(late.disabled).toBe(true);
    document.body.innerHTML = "";
  });
});

describe("the worker's address", () => {
  afterEach(() => void vi.unstubAllEnvs());
  it("carries the build, and none in development", () => {
    vi.stubEnv("NEXT_PUBLIC_AERIE_BUILD", "abc 1");
    expect(swUrl()).toBe("/sw.js?v=abc%201");
    vi.stubEnv("NEXT_PUBLIC_AERIE_BUILD", "");
    expect(swUrl()).toBe("/sw.js");
  });
});
