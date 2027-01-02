import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

const data = vi.hoisted(() => ({ services: [{ id: "jellyfin", active: true, embeddable: true, scheme: "https", host: "jf.test" }] }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: { ...NO_LEVELS, library: "read" } }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useRefresh: () => () => {} }));

import { CarryOn } from "@/components/views/discover/CarryOn";

const ITEMS = [
  { id: "a", kind: "series", title: "Harbour Lights", season: 2, episode: 5, tvdbId: 7900, percent: 62, minutesLeft: 20, plexUrl: "https://app.plex.tv/x" },
  { id: "b", kind: "movie", title: "Lantern Street", year: 2026, tmdbId: 100, percent: 40, minutesLeft: 68, jellyfinItemId: "j1" },
  { id: "c", kind: "movie", title: "Salt Meridian", percent: 10, minutesLeft: 60, plexUrl: "https://app.plex.tv/c" },
  { id: "d", kind: "movie", title: "Glasswing", percent: 10, minutesLeft: 5, plexUrl: "https://app.plex.tv/d" },
];
let items: unknown[];

beforeEach(() => {
  items = ITEMS;
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(items))));
});
afterEach(() => vi.unstubAllGlobals());

describe("Carry on watching", () => {
  it("says what and how much is left, and opens each title where it was stopped", async () => {
    render(<CarryOn />);
    const section = await screen.findByRole("region", { name: "Carry on watching" });
    const [first, second] = within(section).getAllByRole("listitem");
    expect(first).toHaveTextContent("S02E05");
    expect(first).toHaveTextContent("20 min left");
    expect(within(first).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "62");
    expect(within(first).getByRole("link", { name: "Harbour Lights" })).toHaveAttribute("href", "/library/series/7900");
    expect(within(first).getByRole("link", { name: "Watch Harbour Lights" })).toHaveAttribute("href", "https://app.plex.tv/x");
    expect(second).toHaveTextContent("Movie, 2026");
    expect(second).toHaveTextContent("1 h 8 min left");
    expect(within(second).getByRole("link", { name: "Watch Lantern Street" }).getAttribute("href")).toMatch(/^\/s\/jellyfin\?at=/);
  });

  it("opens the rest with Show all", async () => {
    render(<CarryOn />);
    const more = await screen.findByRole("button", { name: "Show all" });
    const list = screen.getByRole("list");
    expect(list).not.toHaveClass("disc-carry-all");
    fireEvent.click(more);
    expect(list).toHaveClass("disc-carry-all");
    expect(screen.queryByRole("button", { name: "Show all" })).toBeNull();
  });

  it("is left out when there is nothing", async () => {
    items = [];
    render(<CarryOn />);
    await act(async () => {});
    expect(screen.queryByRole("region")).toBeNull();
  });
});
