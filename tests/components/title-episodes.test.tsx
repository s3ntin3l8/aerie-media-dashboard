import React from "react";
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import type { TitleEpisode } from "@/lib/media/episodeTypes";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ phone: false }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
const same = vi.hoisted(() => (url: string) => url);
vi.mock("@/components/hooks/useViewerUrl", () => ({ useViewerUrl: () => same }));
vi.mock("@/components/title/slots", () => ({ EpisodeSlot: () => null, SeasonSlot: () => null }));
vi.mock("@/components/title/TitleContext", () => ({ useTitlePage: () => ({ version: 0 }) }));

import { Seasons } from "@/components/title/Seasons";

const title = {
  kind: "series",
  tvdbId: 7,
  library: { seasons: [{ number: 3, monitored: true, episodeFileCount: 2, episodeCount: 3, totalEpisodeCount: 3, sizeBytes: 0 }] },
} as unknown as TitleDetail;

const file = (resolution: string) => ({ resolution, dynamicRange: "SDR", sound: "EAC3 5.1", audioLanguages: [], subtitles: [] });
const episodes: TitleEpisode[] = [
  { season: 3, episode: 1, title: "One", overview: "A tide table is found.", runtimeMin: 52, airDate: "2026-11-26T12:00:00Z", hasFile: true, file: file("2160p") },
  { season: 3, episode: 2, title: "Two", hasFile: true, file: file("1080p") },
  { season: 3, episode: 3, title: "Three", overview: "The keeper leaves.", hasFile: false },
  { season: 3, episode: 4, title: "Four", hasFile: false },
];

async function open(list = episodes) {
  vi.stubGlobal("fetch", vi.fn(async () => Response.json({ ok: true, episodes: list })));
  render(<Seasons title={title} manages={false} />);
  await act(async () => void fireEvent.click(screen.getByRole("button", { name: /Season 3/ })));
  return within(screen.getByRole("list", { name: "Episodes of Season 3" })).getAllByRole("listitem");
}

beforeEach(() => {
  viewer.phone = false;
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("an opened season's episodes", () => {
  it("show synopsis, date with length and the file's quality, and the season adds its own", async () => {
    const [one, two] = await open();
    expect(one).toHaveTextContent("26 November 2026, 52 min");
    expect(within(one).getByText("A tide table is found.")).toBeVisible();
    expect(within(one).getByText("4K, 5.1")).toBeInTheDocument();
    expect(within(two).getByText("1080p, 5.1")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Season 3/ })).toHaveTextContent("3 episodes, 4K and 1080p");
    // A short one has no "More".
    expect(within(one).queryByRole("button")).toBeNull();
  });

  it("puts the quality under the synopsis on a phone, and beside the state otherwise", async () => {
    viewer.phone = true;
    const [one] = await open();
    expect(within(one).getByText("4K, 5.1").parentElement).toContainElement(within(one).getByText("A tide table is found."));
  });

  it("keeps what an episode that isn't here is about until asked", async () => {
    const [, , three, four] = await open();
    expect(screen.queryByText("The keeper leaves.")).toBeNull();
    const show = within(three).getByRole("button", { name: "Show what it’s about, episode 3" });
    expect(show).toHaveAttribute("aria-expanded", "false");
    fireEvent.click(show);
    expect(within(three).getByText("The keeper leaves.")).toBeVisible();
    fireEvent.click(within(three).getByRole("button", { name: "Hide what it’s about, episode 3" }));
    expect(screen.queryByText("The keeper leaves.")).toBeNull();
    // No synopsis and no file: no button, no quality.
    expect(within(four).queryByRole("button")).toBeNull();
    expect(four.querySelector(".title-episode-quality")).toBeNull();
  });

  it("offers More for a synopsis longer than its three lines", async () => {
    vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(100);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
    const [one] = await open();
    const text = within(one).getByText("A tide table is found.");
    expect(text).toHaveClass("episode-synopsis--cut");
    fireEvent.click(within(one).getByRole("button", { name: "More, episode 1" }));
    expect(text).not.toHaveClass("episode-synopsis--cut");
    fireEvent.click(within(one).getByRole("button", { name: "Less, episode 1" }));
    expect(text).toHaveClass("episode-synopsis--cut");
  });

  it("offers More once a narrower window cuts the synopsis off", async () => {
    const resized: (() => void)[] = [];
    vi.stubGlobal("ResizeObserver", class {
      constructor(f: () => void) { resized.push(f); }
      observe() {}
      disconnect() {}
    });
    const height = vi.spyOn(HTMLElement.prototype, "scrollHeight", "get").mockReturnValue(60);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(60);
    const [one] = await open();
    expect(within(one).queryByRole("button")).toBeNull();
    height.mockReturnValue(100);
    act(() => resized.forEach((f) => f()));
    expect(within(one).getByRole("button", { name: "More, episode 1" })).toBeInTheDocument();
  });
});
