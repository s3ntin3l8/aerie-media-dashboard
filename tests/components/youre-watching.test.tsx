import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";
import { NO_LEVELS } from "@/lib/auth/sections";

const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[] }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useSnapshotTime: () => 0 }));
vi.mock("@/components/hooks/useTick", () => ({ useTick: () => 0 }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: { ...NO_LEVELS, library: "read" } }) }));

import { YoureWatching } from "@/components/views/discover/YoureWatching";

const stream = (id: string, portalUser: string | undefined, over: Record<string, unknown> = {}) => ({ id, title: `Title ${id}`, kind: "movie", pos: 0.42, dur: 100, device: "—", portalUser, ...over });

/** The one card of the person's stream. */
function card(over: Record<string, unknown>) {
  data.nowPlaying = [stream("mine", "me", over)];
  const view = render(<YoureWatching userId="me" />);
  return { ...view, item: screen.getByRole("listitem") };
}

describe("YoureWatching", () => {
  it("shows the person's own streams with their progress, and nobody else's", () => {
    data.nowPlaying = [stream("mine", "me", { art: "/api/artwork?svc=s1&ref=%2Fa" }), stream("theirs", "sam"), stream("unknown", undefined)];
    const { container } = render(<YoureWatching userId="me" />);
    expect(screen.getByRole("region", { name: "You're watching" })).toHaveTextContent("Title mine");
    expect(screen.getByRole("progressbar", { name: "Title mine: progress" })).toHaveAttribute("aria-valuenow", "42");
    expect(container.querySelector("img")).toHaveAttribute("src", "/api/artwork?svc=s1&ref=%2Fa");
    expect(screen.queryByText(/Title theirs|Title unknown/)).toBeNull();
    // No id, no page: the name stays plain text.
    expect(screen.queryByRole("link")).toBeNull();
  });

  it("says which episode plays, where, how much is left, how, and what it is about", () => {
    const { item } = card({ kind: "series", season: 2, episode: 4, ep: "The Tide Table", device: "Living Room TV", local: true, res: "4k", dynamicRange: "Dolby Vision", summary: "Keepers keep secrets." });
    expect(item).toHaveTextContent("Title mine S02E04, The Tide Table");
    expect(item).toHaveTextContent("Living Room TV, at home");
    expect(item).toHaveTextContent("58 min left");
    expect(item).toHaveTextContent("4K Dolby Vision, plays as it is");
    expect(within(item).getByText("Keepers keep secrets.")).toHaveClass("disc-watching-summary");
  });

  it("names an episode once when its numbers are unknown", () => {
    const { item } = card({ kind: "series", ep: "The Tide Table" });
    expect(item.textContent?.match(/The Tide Table/g)).toHaveLength(1);
  });

  it("describes a movie by its year", () => {
    const { item } = card({ year: 2022, device: "iPad", local: false });
    expect(item).toHaveTextContent("Title mine Movie, 2022");
    expect(item).toHaveTextContent("iPad, away");
  });

  it("marks music, so that its cover is square", () => {
    const { item } = card({ kind: "track", ep: "The Lanterns", year: 2020 });
    expect(item).toHaveAttribute("data-kind", "track");
    expect(item).toHaveTextContent("Title mine The Lanterns, 2020");
    expect(item).toHaveTextContent("Plays as it is");
  });

  it("says that a stream is paused", () => {
    const { item } = card({ paused: true });
    expect(item).toHaveTextContent("Paused, 58 min left");
  });

  it("says that a stream is converted", () => {
    const { item } = card({ res: "4k", streamRes: "1080p", videoDecision: "transcode" });
    expect(item).toHaveTextContent("Converted from 4K to HD");
  });

  it.each([0, undefined, NaN])("is short, without empty lines, when only the title is known (duration %s)", (dur) => {
    const { item } = card({ pos: 0, dur });
    expect(item).toHaveTextContent("Title mine Movie");
    expect(item).not.toHaveTextContent("undefined");
    expect(within(item).queryByRole("progressbar")).toBeNull();
    expect(item.querySelector(".aerie-watch-progress, .disc-watching-summary")).toBeNull();
    for (const el of item.querySelectorAll("p, .disc-sub")) expect(el.textContent).not.toBe("");
  });

  it("shows several streams as separate cards", () => {
    data.nowPlaying = [stream("one", "me"), stream("two", "me")];
    render(<YoureWatching userId="me" />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.getAllByRole("progressbar")).toHaveLength(2);
  });

  it("is gone when the stream has ended", () => {
    data.nowPlaying = [stream("mine", "me")];
    const { container, rerender } = render(<YoureWatching userId="me" />);
    data.nowPlaying = [];
    rerender(<YoureWatching userId="me" />);
    expect(container).toBeEmptyDOMElement();
  });
});
