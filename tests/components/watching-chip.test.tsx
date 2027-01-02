import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, type SectionLevels } from "@/lib/auth/sections";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/(portal)/admin/actions", () => ({}));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => data.value,
  useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value),
  useSnapshotTime: () => Date.now(),
}));

import { TopBar } from "@/components/portal/TopBar";
import { MobileAppBar } from "@/components/mobile/MobileAppBar";
import { WatchingNow } from "@/components/views/system/WatchingNow";
import { menuGroups, withWatching, type MenuPage } from "@/components/portal/searchMenuItems";
import { destinationsFor } from "@/lib/nav";

const stream = (id: string, over: Record<string, unknown> = {}) => ({
  id, title: `Title ${id}`, kind: "movie", user: `person-${id}`, src: "plex", device: "iPad", pos: 0.5, dur: 60,
  paused: false, local: true, play: "direct", res: "1080p", bitrate: "8", codec: "h264", ...over,
});
const down = (id: string) => ({ id, name: id, cat: "automation", icon: "dns", host: `${id}.test`, scheme: "https", active: true, status: "down", beats: [0, 0], embeddable: true });

const as = (levels: SectionLevels) => {
  portal.value = {
    role: "admin", realRole: "admin", levels, user: { id: "u1", name: "Ada" },
    favorites: [], keptAliveIds: [], setPaletteOpen: vi.fn(), setModalOpen: vi.fn(),
  };
};
const noStreams: SectionLevels = { ...ADMIN_LEVELS, streams: "none" };

beforeEach(() => {
  nav.path = "/";
  as(ADMIN_LEVELS);
  data.value = {
    services: [down("sonarr"), down("radarr")], visibility: [], users: [], requests: [],
    nowPlaying: [stream("1"), stream("2"), stream("3", { user: "person-2" })],
  };
});

const chip = () => screen.queryByRole("link", { name: /watching$/ });

describe.each([
  ["the desktop bar", () => <TopBar onApps={vi.fn()} />],
  ["the phone's bar", () => <MobileAppBar onApps={vi.fn()} />],
])("the chip in %s", (_name, bar) => {
  it("counts people and leads to Who's watching", () => {
    render(bar());
    expect(chip()).toHaveAttribute("href", "/streams");
    expect(chip()).toHaveAccessibleName(/^2 ?watching$/);
  });

  it("stays away without `streams` read, even with a stream of one's own", () => {
    as(noStreams);
    data.value = { ...data.value, nowPlaying: [stream("1", { portalUser: "u1" })] };
    render(bar());
    expect(chip()).toBeNull();
  });

  it("stays away while nobody watches", () => {
    data.value = { ...data.value, nowPlaying: [] };
    render(bar());
    expect(chip()).toBeNull();
  });
});

describe("the status chip next to it on a phone", () => {
  it("keeps its word for someone who only reads System", async () => {
    as({ ...ADMIN_LEVELS, system: "read" });
    const answer = { chip: { tone: "bad", text: "Plex is down", short: "Down" }, headline: "", detail: "", answers: [], checkedAt: "" };
    vi.stubGlobal("fetch", vi.fn(async () => Response.json(answer)));
    try {
      render(<MobileAppBar onApps={vi.fn()} />);
      const plain = await screen.findByRole("button", { name: "Status: Plex is down" });
      expect(within(plain).getByText("Down")).toBeInTheDocument();
      expect(chip()).toBeInTheDocument();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  const status = () => screen.getByRole("link", { name: /^Status:/ });

  it("is its icon and the number of problems, with the full text for screen readers", () => {
    render(<MobileAppBar onApps={vi.fn()} />);
    expect(within(status()).getByText("2")).toHaveAttribute("aria-hidden", "true");
    expect(status()).toHaveAccessibleName("Status: 2 problems");
  });

  it("keeps its words while there is no watching chip", () => {
    data.value = { ...data.value, nowPlaying: [] };
    render(<MobileAppBar onApps={vi.fn()} />);
    expect(within(status()).getByText("2 problems")).toBeInTheDocument();
  });
});

it("is not in the slim bar of an open app", () => {
  render(<MobileAppBar app={down("sonarr") as never} onApps={vi.fn()} />);
  expect(chip()).toBeNull();
});

describe("Watching now", () => {
  it("shows up to four streams with person, title, device, place, time left and conversion", () => {
    data.value = {
      users: [{ id: "u9", name: "Milo Brandt" }],
      nowPlaying: [
        stream("1", { kind: "series", season: 2, episode: 5, portalUser: "u9", local: false, play: "transcode" }),
        stream("2", { paused: true }), stream("3"), stream("4"), stream("5"),
      ],
    };
    render(<WatchingNow />);
    const section = screen.getByRole("region", { name: "Watching now" });
    expect(within(section).getByRole("link", { name: "Who's watching" })).toHaveAttribute("href", "/streams");
    const items = within(section).getAllByRole("listitem");
    expect(items).toHaveLength(4);
    expect(items[0]).toHaveTextContent("Milo Brandt");
    expect(items[0]).toHaveTextContent("Title 1 S02E05");
    expect(items[0]).toHaveTextContent("iPad, away");
    expect(items[0]).toHaveTextContent("30 min left, converted");
    expect(within(items[0]).getByRole("progressbar")).toHaveAttribute("aria-valuenow", "50");
    expect(items[1]).toHaveTextContent("iPad, at home");
    expect(items[1]).toHaveTextContent("Paused, 30 min left");
    expect(items[1]).not.toHaveTextContent("converted");
  });

  it.each([
    ["without `streams` read", noStreams, [stream("1", { portalUser: "u1" })]],
    ["without streams", ADMIN_LEVELS, []],
  ])("is not there %s", (_why, levels, nowPlaying) => {
    as(levels);
    data.value = { users: [], nowPlaying };
    const { container } = render(<WatchingNow />);
    expect(container).toBeEmptyDOMElement();
  });
});

describe("the search menu", () => {
  const pages: MenuPage[] = destinationsFor(ADMIN_LEVELS, "admin").map((d) => ({ ...d, badge: 0, badgeLabel: "" }));
  const found = (q: string, canWatch: boolean) =>
    menuGroups({ q, pages: withWatching(pages, canWatch), apps: [], recent: [], actions: [], titles: [], canDiscover: false, canRequest: false, canLibrary: false })
      .flatMap((g) => g.items)
      .flatMap((i) => (i.kind === "page" ? [i.href] : []));

  it.each(["who", "watching", "streams"])("finds Who's watching by “%s”", (q) => {
    expect(found(q, true)).toEqual(["/streams"]);
    expect(found(q, false)).toEqual([]);
  });

  it("lists it among the pages, before Settings", () => {
    expect(found("", true).slice(-2)).toEqual(["/streams", "/admin"]);
    expect(withWatching(pages.filter((p) => p.id !== "admin"), true).at(-1)?.href).toBe("/streams");
  });
});
