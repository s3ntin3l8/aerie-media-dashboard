import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

// How the client copes with data whose source the person may not see (lib/sourceAlias.ts).
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({}));
vi.mock("@/app/(portal)/actions", () => ({}));
vi.mock("@/components/mobile/screens/MobileDashboard", () => ({ MobileDashboard: () => null }));
vi.mock("@/components/mobile/screens/MobileStreams", () => ({ MobileStreams: () => null }));
vi.mock("@/components/mobile/screens/MobileRequests", () => ({ MobileRequests: () => null }));
vi.mock("@/components/mobile/screens/MobileServices", () => ({ MobileServices: () => null }));
vi.mock("next/navigation", () => ({ usePathname: () => "/s/sonarr", useRouter: () => ({ push: vi.fn() }) }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshotTime: () => Date.now() }));
vi.mock("@/components/mobile/screens/MobileServiceView", () => ({ MobileServiceView: () => <div>app view</div> }));

import { NowPlayingPanel } from "@/components/panels/streams";
import { QueuePanel } from "@/components/panels";
import { ServiceViewById } from "@/components/views/Launcher";
import { MobilePortal } from "@/components/mobile/MobilePortal";

const stream = {
  id: "s7-1", src: "s7", user: "u1", title: "Big Film", kind: "movie", device: "TV", res: "—", play: "direct",
  bitrate: "0", codec: "—", pos: 0.1, dur: 90, paused: false,
};

describe("a stream from a hidden media server", () => {
  it("shows no source name, and still matches a saved source pick", () => {
    portal.value = { user: { id: "u1", role: "user" }, role: "user", levels: levelsFor("user") };
    data.value = { nowPlaying: [stream], services: [], users: [] };
    const { container } = render(<NowPlayingPanel role="user" source="plex" />);
    expect(screen.getByText("Big Film")).toBeInTheDocument();
    expect(container.textContent).not.toMatch(/s7|plex/i);
  });
});

describe("an admin previewing as a member", () => {
  const sonarr = { id: "sonarr", cat: "automation", embeddable: true, keepAlive: false };
  const preview = () => {
    portal.value = { user: { id: "a", role: "admin" }, role: "user", levels: levelsFor("user"), keptAliveIds: [] };
    data.value = { services: [sonarr], visibility: [] };
  };

  it("gets the not-found view for a service friends can't see", () => {
    preview();
    render(<ServiceViewById serviceId="sonarr" />);
    expect(screen.getByText("Page not found.")).toBeInTheDocument();
  });

  it("doesn't get the phone's app view for it either", () => {
    preview();
    render(<MobilePortal phone><div>the page</div></MobilePortal>);
    expect(screen.getByText("the page")).toBeInTheDocument();
    expect(screen.queryByText("app view")).toBeNull();
  });
});

describe("a queue row from a hidden service", () => {
  it("keeps the icon of its source", () => {
    portal.value = { user: { id: "u1", role: "user" }, role: "user", levels: levelsFor("user") };
    data.value = { queue: [{ id: "s6-1", svc: "s6", title: "Big Film", pct: 5, eta: "—", speed: "" }], queueSource: "arr", services: [] };
    render(<QueuePanel />);
    expect(screen.getByText("movie")).toBeInTheDocument();
  });
});
