import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, waitFor, act } from "@testing-library/react";
import React from "react";

const data = vi.hoisted(() => ({ services: [] as unknown[] }));
const portal = vi.hoisted(() => ({ levels: undefined as Record<string, string> | undefined, role: "user" }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ setModalOpen: vi.fn(), levels: portal.levels, role: portal.role }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data) }));

import { Surprise } from "@/components/views/discover/Surprise";

const film = (over: Record<string, unknown> = {}) => ({ id: "a-1", kind: "movie", title: "Salt Meridian", year: 2023, runtime: 126, overview: "A map.", backdrop: "/back", art: "/poster", plexUrl: "https://app.plex.tv/x", ...over });
const ok = (title = film(), over: Record<string, unknown> = {}) => ({ status: "ok", title, unwatched: true, restarted: false, ...over });
const replies: unknown[] = [];
const fetchMock = vi.fn(async (_url: string) => {
  const next = replies.shift();
  if (next instanceof Error) throw next;
  return next instanceof Response ? next : new Response(JSON.stringify(next));
});
const urls = () => fetchMock.mock.calls.map((c) => c[0]);
const press = (name: string | RegExp) => fireEvent.click(screen.getByRole("button", { name }));
const start = (kind = "Movie") => {
  render(<Surprise />);
  press("Surprise me");
  press(kind);
};

beforeEach(() => {
  replies.length = 0;
  fetchMock.mockClear();
  data.services = [];
  portal.levels = undefined;
  portal.role = "user";
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => vi.unstubAllGlobals());

describe("Surprise me", () => {
  it("asks movie or series before anything is read", () => {
    render(<Surprise />);
    press("Surprise me");
    expect(screen.getByRole("group", { name: "What would you like?" })).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the title with Watch, and skips what was shown on Another one", async () => {
    replies.push(ok(), ok(film({ id: "a-2", title: "Second" })), ok(film({ id: "a-1" }), { restarted: true }), ok());
    start();
    expect(await screen.findByRole("heading", { name: "Salt Meridian" })).toBeTruthy();
    expect(screen.getByText("2023 · 2 h 6 min")).toBeTruthy();
    expect(screen.getByText("You haven’t watched this yet.")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Watch" }).getAttribute("href")).toBe("https://app.plex.tv/x");
    press("Another one");
    await screen.findByRole("heading", { name: "Second" });
    press("Another one");
    await screen.findByRole("heading", { name: "Salt Meridian" });
    press("Another one");
    await waitFor(() => expect(urls()).toHaveLength(4));
    expect(urls()).toEqual([
      "/api/discover/surprise?kind=movie",
      "/api/discover/surprise?kind=movie&skip=a-1",
      "/api/discover/surprise?kind=movie&skip=a-1%2Ca-2",
      // The round began again.
      "/api/discover/surprise?kind=movie&skip=a-1",
    ]);
  });

  it("keeps the focus on the button under the suggestion while the next one is read", async () => {
    replies.push(ok(), ok(film({ id: "a-2", title: "Second" })));
    start();
    await screen.findByRole("heading", { name: "Salt Meridian" });
    const button = screen.getByRole("button", { name: "Another one" });
    expect(document.activeElement).toBe(button);
    press("Another one");
    expect(button.getAttribute("aria-disabled")).toBe("true");
    fireEvent.click(button);
    await screen.findByRole("heading", { name: "Second" });
    expect(document.activeElement).toBe(button);
    expect(urls()).toHaveLength(2);
  });

  it("claims nothing about an unread history, and opens Jellyfin inside the portal", async () => {
    data.services = [{ id: "jellyfin", active: true, embeddable: true, scheme: "https", host: "jf.test" }];
    replies.push(ok(film({ kind: "series", runtime: 48, plexUrl: undefined, jellyfinItemId: "m1" }), { unwatched: false }));
    start("Series");
    await screen.findByRole("heading", { name: "Salt Meridian" });
    expect(screen.queryByText(/haven’t watched/)).toBeNull();
    expect(screen.getByText("2023 · 48 min an episode")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Watch" }).getAttribute("href")).toBe(`/s/jellyfin?at=${encodeURIComponent("/web/#/details?id=m1")}`);
  });

  it("links the name to the title's page, where there is one", async () => {
    portal.levels = { library: "read" };
    replies.push(ok(film({ tmdbId: 9103 })), ok(film({ id: "a-2", title: "Second" })));
    start();
    expect((await screen.findByRole("link", { name: "Salt Meridian" })).getAttribute("href")).toBe("/library/movie/9103");
    press("Another one");
    await screen.findByRole("heading", { name: "Second" });
    expect(screen.queryByRole("link", { name: "Second" })).toBeNull();
  });

  it("falls back to the poster, then to an icon", async () => {
    replies.push(ok());
    start();
    await screen.findByRole("heading", { name: "Salt Meridian" });
    const image = () => document.querySelector(".surp-picture img");
    expect(image()?.getAttribute("src")).toBe("/back");
    fireEvent.error(image()!);
    expect(image()?.getAttribute("src")).toBe("/poster");
    fireEvent.error(image()!);
    expect(image()).toBeNull();
  });

  it("says when nothing is left, and lets the other kind be chosen", async () => {
    replies.push({ status: "none" });
    start();
    expect(await screen.findByText("There’s nothing left to suggest here.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /Another one/ })).toBeNull();
    press("Choose again");
    expect(screen.getByRole("group", { name: "What would you like?" })).toBeTruthy();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Movie" }));
  });

  it("says whose account isn't known, naming only the servers in the answer", async () => {
    replies.push({ status: "no-account", servers: ["plex", "jellyfin"] }, { status: "no-account", servers: ["jellyfin"] }, { status: "no-account", servers: [] });
    start();
    expect(await screen.findByText("Aerie doesn’t know your Plex or Jellyfin account yet.")).toBeTruthy();
    expect(screen.queryByRole("link")).toBeNull();
    press("Try again");
    expect(await screen.findByText("Aerie doesn’t know your Jellyfin account yet.")).toBeTruthy();
    press("Try again");
    expect(await screen.findByText("Nothing can be suggested right now.")).toBeTruthy();
  });

  it("leads an admin to where accounts are chosen", async () => {
    portal.role = "admin";
    replies.push({ status: "no-account", servers: ["plex"] }, { status: "no-account", servers: [] });
    start();
    expect((await screen.findByRole("link", { name: "Choose it under People" })).getAttribute("href")).toBe("/admin/people");
    press("Try again");
    await screen.findByText("Nothing can be suggested right now.");
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("can be tried again after a failure", async () => {
    replies.push(new Error("offline"), new Response("no", { status: 500 }), ok());
    start();
    await screen.findByText("Nothing can be suggested right now.");
    press("Try again");
    await waitFor(() => expect(urls()).toHaveLength(2));
    await screen.findByText("Nothing can be suggested right now.");
    press("Try again");
    expect(await screen.findByRole("heading", { name: "Salt Meridian" })).toBeTruthy();
  });

  it("drops an answer that arrives after the dialog was closed", async () => {
    let answer!: (r: Response) => void;
    fetchMock.mockImplementationOnce(() => new Promise<Response>((r) => (answer = r)));
    start();
    expect(await screen.findByText("Looking for something…")).toBeTruthy();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.activeElement).toBe(screen.getByRole("button", { name: "Surprise me" }));
    await act(async () => answer(new Response(JSON.stringify(ok()))));
    press("Surprise me");
    expect(screen.getByRole("group", { name: "What would you like?" })).toBeTruthy();
  });
});
