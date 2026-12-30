// A stream's person is found by the matched account, never by the media server's display name.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/streams/actions", () => ({ stopStream: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: levelsFor("admin"), role: "admin", user: { id: "u1" } }) }));
const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[], services: [], users: [{ id: "u2", name: "Other Person", avatar: "/other.png" }] }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useRefresh: () => vi.fn(), useSnapshotTime: () => 0 }));

import { NowPlayingPanel } from "@/components/panels/streams";

const stream = (over: Record<string, unknown>) => ({
  id: "1", title: "Film", kind: "movie", src: "plex", device: "TV", res: "—", play: "direct", bitrate: "0", codec: "—", pos: 0.5, dur: 100, paused: false, ...over,
});

describe("NowPlayingPanel person", () => {
  it("keeps its own name and picture when the display name equals another person's id", () => {
    data.nowPlaying = [stream({ user: "u2", userAvatar: "/own.png" })];
    const { container } = render(<NowPlayingPanel role="admin" />);
    expect(screen.getByText("u2")).toBeTruthy();
    expect(screen.queryByText("Other Person")).toBeNull();
    expect([...container.querySelectorAll("img")].map((i) => i.getAttribute("src"))).toContain("/own.png");
    expect(container.innerHTML).not.toContain("/other.png");
  });

  it("shows the matched account", () => {
    data.nowPlaying = [stream({ user: "plexname", portalUser: "u2" })];
    const { container } = render(<NowPlayingPanel role="admin" />);
    expect(screen.getByText("Other Person")).toBeTruthy();
    expect(container.innerHTML).toContain("/other.png");
  });
});
