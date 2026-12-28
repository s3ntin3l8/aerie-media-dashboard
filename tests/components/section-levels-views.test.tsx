import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { MediaRequest, NowPlaying, Service } from "@/lib/types";

// What the views show a non-admin, by level.
const portal = vi.hoisted(() => ({
  role: "user", levels: {} as object, user: { id: "me", name: "Mia", email: "mia@x" }, oidc: true,
  favorites: [] as string[], toggleFavorite: () => {}, keptAliveIds: [] as string[], setModalOpen: () => {}, modalOpen: false,
}));
const data = vi.hoisted(() => ({ current: {} as Record<string, unknown> }));

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/" }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.current, useRefresh: () => vi.fn(), usePatchData: () => vi.fn(), useSnapshotTime: () => 0 }));
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn(), setMetricsSource: vi.fn(), setPrometheusInstance: vi.fn(), setBeszelSystem: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({
  submitRequest: vi.fn(), deleteRequest: vi.fn(), editRequest: vi.fn(), reviewRequest: vi.fn(),
  getQualityProfiles: vi.fn(async () => []), getMediaDetail: vi.fn(async () => ({})),
}));

import { Requests } from "@/components/views/Requests";
import { MobileRequests } from "@/components/mobile/screens/MobileRequests";
import { MobileStatus } from "@/components/mobile/screens/MobileStatus";
import { MyRequestsPanel, CentralServices, QueuePanel, StatusPanel } from "@/components/panels";
import { NowPlayingPanel, StreamsView } from "@/components/panels/streams";
import { RequestModal } from "@/components/modals/RequestModal";
import { ServiceCard } from "@/components/views/ServiceCard";
import { Status } from "@/components/views/Status";
import { StreamTech } from "@/components/streams/StreamDetail";

const theirs = { id: "os-1", title: "Dune", kind: "movie", year: 2021, user: "2", status: "pending", requested: "1d", portalUser: "requester-2", requesterName: "Sam" } as MediaRequest;
const service = { id: "plex", name: "Plex", cat: "stream", icon: "dns", host: "plex.test", scheme: "https", status: "up", uptime: 0, ms: 0, beats: new Array(30).fill(-1), version: "", note: "", active: true, central: true, embeddable: false } as unknown as Service;
const stream = { id: "s1", title: "Arrival", kind: "movie", user: "Sam", src: "plex", device: "TV", res: "—", play: "transcode", bitrate: "0", codec: "—", pos: 0.5, dur: 100, paused: false } as NowPlaying;

const levels = (over: Partial<SectionLevels>) => { portal.levels = { ...NO_LEVELS, ...over }; };
const button = (name: string) => screen.queryByRole("button", { name: new RegExp(`${name}$`, "i") });

beforeEach(() => {
  levels({});
  data.current = {
    requests: [theirs], users: [], issues: null, requestCounts: null, services: [service], visibility: [], nowPlaying: [stream],
    bandwidth: null, metrics: null, arrHealth: [], metricsSource: "prometheus", prometheusConfigured: false, beszelConfigured: false, beszelSystemId: null,
  };
});

describe.each([["desktop", () => <Requests />], ["mobile", () => <MobileRequests />], ["dashboard panel", () => <MyRequestsPanel role="user" onAct={vi.fn()} />]])("requests (%s)", (_n, view) => {
  it("hides other people's requests without `approvals` read", () => {
    levels({ requests: "write" });
    render(view());
    expect(screen.queryByText("Dune")).toBeNull();
  });

  it("shows them with `approvals` read, without approve buttons", () => {
    levels({ approvals: "read" });
    render(view());
    expect(screen.getAllByText("Dune").length).toBeGreaterThan(0);
    expect(button("approve")).toBeNull();
    expect(screen.queryByText("Members")).toBeNull();
  });

  it("offers approval with `approvals` write", () => {
    levels({ approvals: "write" });
    render(view());
    expect(button("approve")).not.toBeNull();
    // cancelling someone else's request stays admin-only
    expect(screen.queryByTitle("Cancel request")).toBeNull();
  });
});

describe("RequestModal", () => {
  it("opens a review read-only without `approvals` write", () => {
    levels({ approvals: "read" });
    render(<RequestModal open mode="review" request={theirs} onClose={vi.fn()} onSubmit={vi.fn()} onAct={vi.fn()} />);
    expect(screen.getByRole("heading", { name: "Request details" })).toBeInTheDocument();
    expect(button("approve")).toBeNull();
  });
});

describe("streams", () => {
  it.each([["panel", () => <NowPlayingPanel role="user" />], ["page", () => <StreamsView />]])("shows other people's in the %s only with `streams` read", (_n, view) => {
    const first = render(view());
    expect(screen.queryByText("Arrival")).toBeNull();
    first.unmount();
    levels({ streams: "read" });
    const { container } = render(view());
    expect(screen.getByText("Arrival")).toBeInTheDocument();
    expect(container.textContent).toContain("Sam");
    // the neutral values of a cut-down stream are never shown as facts
    expect(container.textContent).not.toMatch(/0 Mbps|—\s*Mbps|SW/);
  });

  it("shows no engine row when the engine isn't known", () => {
    const { container } = render(<StreamTech s={stream} />);
    expect(container.textContent).toBe("");
  });
});

describe("service figures without `system` write", () => {
  it.each([
    ["service card", () => <ServiceCard s={service} onOpen={vi.fn()} />],
    ["services page", () => <Status />],
    ["mobile status", () => <MobileStatus />],
    ["central services", () => <CentralServices />],
    ["status panel", () => <StatusPanel />],
  ])("shows no zero uptime, response time or version on the %s", (_n, view) => {
    levels({ system: "read" });
    const { container } = render(view());
    expect(container.textContent).not.toMatch(/0\.00|0ms|not monitored|30-day uptime.*%| v(?![a-z])/);
  });

  it("says health isn't shown, rather than asking to connect Gatus, without `system` read", () => {
    data.current.services = [{ ...service, status: "unknown" }];
    render(<CentralServices />);
    expect(screen.getByText(/isn’t shown for your account/)).toBeInTheDocument();
  });

  it("counts nothing as up or down on the services page without `system` read", () => {
    data.current.services = [{ ...service, status: "unknown" }];
    const { container } = render(<Status />);
    expect(container.textContent).not.toContain("0/1");
  });
});

describe("health without `system` read", () => {
  beforeEach(() => {
    data.current = { ...data.current, services: [{ ...service, status: "unknown" }], activeStreams: 0, plays24h: [] };
  });

  it("isn't counted in the status panel's header", () => {
    const { container } = render(<StatusPanel />);
    expect(container.textContent).not.toMatch(/\d+ up|\d+ no data/);
  });
});

describe("download queue", () => {
  it("offers the source switch to admins only", () => {
    Object.assign(data.current, { queue: [], queueSource: "arr", arrQueueConfigured: true, nzbgetConfigured: true, qbittorrentConfigured: false, nzbgetStatus: null, qbittorrent: null });
    levels({ downloads: "write" });
    render(<QueuePanel />);
    expect(button("nzbget")).toBeNull();
  });
});
