// The Now Playing widget and Who's watching show someone without `streams` read their own stream.
import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/streams/actions", () => ({ stopStream: vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: levelsFor("user"), role: "user", user: { id: "ada@x" } }) }));
const stream = (id: string, title: string, portalUser?: string) => ({
  id, title, portalUser, kind: "movie", user: "ada@x", src: "plex", device: "TV", res: "—", play: "direct", bitrate: "0", codec: "—", pos: 0.5, dur: 100, paused: false,
});
// Another account's stream carries the person's id as its *name*, which must not count.
const data = { nowPlaying: [stream("1", "Mine", "ada@x"), stream("2", "Theirs")], services: [], users: [] };
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useRefresh: () => vi.fn(), useSnapshotTime: () => 0 }));

import { NowPlayingPanel } from "@/components/panels/streams";
import { Streams } from "@/components/views/Streams";

describe.each([
  ["NowPlayingPanel", () => <NowPlayingPanel role="user" />],
  ["Who's watching", () => <Streams />],
])("%s without `streams` read", (_name, element) => {
  it("shows only the person's own stream", () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ json: async () => ({ history: [] }) })));
    render(element());
    expect(screen.getAllByText("Mine", { exact: false })).not.toHaveLength(0);
    expect(screen.queryByText("Theirs", { exact: false })).toBeNull();
  });
});
