// What an answer of /api/snapshot redraws, with the real providers and a server that knows tags.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import React, { Profiler } from "react";

vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/notifications/actions", () => ({ removeEndpointAction: vi.fn(), releaseForeignEndpointAction: vi.fn(async () => false) }));
const nav = vi.hoisted(() => ({ path: "/", router: { push: () => {}, replace: () => {} } }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path, useRouter: () => nav.router }));

// Part of the top bar and without a state of its own: drawn exactly when the bar is.
const brand = vi.hoisted(() => ({ drawn: vi.fn() }));
vi.mock("@/components/brand/Brand", () => ({ BrandBadge: () => { brand.drawn(); return null; } }));

import { useStreamProgress } from "@/components/hooks/useStreamProgress";
import { MobileNav } from "@/components/mobile/MobileNav";
import { DataProvider, useData, usePatchData, useRefresh, useSnapshot, useSnapshotTime, type ClientData } from "@/components/portal/DataProvider";
import { PortalProvider, usePortal } from "@/components/portal/PortalProvider";
import { Rail } from "@/components/portal/Rail";
import { TopBar } from "@/components/portal/TopBar";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import type { Snapshot } from "@/lib/data/snapshot";
import type { Dismissal } from "@/lib/dismissals";
import { emptySnapshot } from "../snapshotFixture";

const ACTIVE = 3_000;
const service = (id: string, over = {}) => ({ id, name: id, cat: "stream", icon: "dns", host: `${id}.test`, scheme: "https", embeddable: true, active: true, status: "up", beats: [1], ...over });
const stream = (pos: number, over = {}) => ({ id: "s1", title: "Dune", kind: "movie", src: "plex", user: "Mia", dur: 100, pos, paused: false, ...over });
const snap = (over: object = {}) =>
  ({ ...emptySnapshot(), services: [service("plex"), service("sonarr"), service("gatus")], requests: [{ id: "r1", status: "pending" }], nowPlaying: [stream(0.1)], activeStreams: 1, ...over }) as unknown as Snapshot;

let server: Snapshot;
let dismissed: Dismissal[];
/** The status of each answer, in order. */
let answers: number[];
let down = false;

beforeEach(() => {
  vi.useFakeTimers();
  nav.path = "/";
  server = snap();
  dismissed = [];
  answers = [];
  down = false;
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    if (url !== "/api/snapshot") return new Response("{}", { status: 404 });
    if (down) throw new TypeError("network");
    const body = JSON.stringify({ ...server, viewer: { role: "admin", levels: ADMIN_LEVELS, dismissed } });
    const tag = `"${body}"`;
    const held = (init?.headers as Record<string, string> | undefined)?.["If-None-Match"] === tag;
    answers.push(held ? 304 : 200);
    return { ok: !held, status: held ? 304 : 200, headers: { get: () => tag }, json: async () => JSON.parse(body) };
  }));
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const poll = (ms = ACTIVE) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });
const mount = (children: React.ReactNode, initial = snap()) =>
  render(
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", role: "admin", groups: [], levels: ADMIN_LEVELS }} favorites={["sonarr"]} dismissed={[]}>
      <DataProvider initial={initial}>{children}</DataProvider>
    </PortalProvider>,
  );

describe("useSnapshot", () => {
  const draws = { requests: 0, picked: 0, all: 0 };
  const seen: { client?: ClientData; picked?: unknown } = {};
  const Requests = () => { useSnapshot((s) => s.requests); draws.requests++; return null; };
  const Picked = () => { seen.picked = useSnapshot((s) => ({ names: s.services.map((x) => x.name) })); draws.picked++; return null; };
  const All = () => { seen.client = useData(); draws.all++; return null; };
  beforeEach(() => Object.assign(draws, { requests: 0, picked: 0, all: 0 }));
  const open = async () => {
    mount(<><Requests /><Picked /><All /></>);
    await poll();
    Object.assign(draws, { requests: 0, picked: 0, all: 0 });
  };

  it("redraws nobody for an equal answer, sent in full or as 304", async () => {
    await open();
    await poll();
    expect(answers).toEqual([200, 304]);
    server = { ...snap(), lokiConfigured: true };
    await poll();
    Object.assign(draws, { requests: 0, picked: 0, all: 0 });
    vi.mocked(fetch).mockImplementationOnce(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => JSON.parse(JSON.stringify(server)) }) as never);
    await poll();
    expect(draws).toEqual({ requests: 0, picked: 0, all: 0 });
  });

  it("redraws a reader only when its own part changed", async () => {
    await open();
    server = snap({ nowPlaying: [stream(0.2)] });
    await poll();
    expect(draws).toEqual({ requests: 0, picked: 0, all: 1 });

    server = snap({ nowPlaying: [stream(0.2)], requests: [{ id: "r1", status: "approved" }] });
    await poll();
    expect(draws).toEqual({ requests: 1, picked: 0, all: 2 });

    server = { ...server, services: [service("plex", { ms: 12 }), service("sonarr"), service("gatus")] as never };
    await poll();
    expect(draws).toEqual({ requests: 1, picked: 0, all: 3 });
    server = { ...server, services: [service("plex", { name: "Cinema" }), service("sonarr"), service("gatus")] as never };
    await poll();
    expect(draws.picked).toBe(1);
    expect(seen.picked).toEqual({ names: ["Cinema", "sonarr", "gatus"] });
  });

  it("keeps the objects of what didn't change, and gives useData() the same as before", async () => {
    await open();
    const was = seen.client!;
    server = snap({ services: [service("plex"), service("sonarr", { active: false })] });
    await poll();
    const now = seen.client!;
    expect(now.services.map((s) => s.id)).toEqual(["plex"]);
    expect(now.allServices.map((s) => s.id)).toEqual(["plex", "sonarr"]);
    expect(now.services[0]).toBe(was.services[0]);
    expect(now.requests).toBe(was.requests);
    expect(now).toEqual({ ...server, allServices: server.services, services: [server.services[0]] });
  });

  it("follows a selector that reads something else after a redraw", async () => {
    const One = ({ id }: { id: string }) => <span data-testid="one">{useSnapshot((s) => s.services.find((x) => x.id === id)?.host)}</span>;
    const tree = (id: string) => <DataProvider initial={snap()}><One id={id} /></DataProvider>;
    const { rerender } = render(tree("plex"));
    expect(screen.getByTestId("one")).toHaveTextContent("plex.test");
    rerender(tree("sonarr"));
    expect(screen.getByTestId("one")).toHaveTextContent("sonarr.test");
  });

  it("needs the provider", () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(() => render(<Requests />)).toThrow(/useSnapshot must be used within/);
    spy.mockRestore();
  });
});

describe("the shell", () => {
  it.each(["/", "/s/plex"])("doesn't draw the top bar, the rail and the navigation when only a position moved, on %s", async (path) => {
    nav.path = path;
    const drawn = vi.fn();
    const showAll = () => {};
    mount(
      <>
        <TopBar onApps={showAll} />
        <Profiler id="rail" onRender={drawn}><Rail onApps={showAll} /></Profiler>
        <Profiler id="nav" onRender={drawn}><MobileNav /></Profiler>
      </>,
    );
    await poll();
    await poll();
    drawn.mockClear();
    brand.drawn.mockClear();
    server = snap({ nowPlaying: [stream(0.4)] });
    await poll();
    // Nor for a health check of an app that is in none of them.
    server = { ...server, services: [...server.services.slice(0, 2), service("gatus", { beats: [1, 0], lastIncidentAt: "2026-10-01" })] as never };
    await poll();
    expect(answers.slice(-2)).toEqual([200, 200]);
    expect(drawn).not.toHaveBeenCalled();
    expect(brand.drawn).not.toHaveBeenCalled();
    // The open app's own progress follows all the same.
    if (path !== "/") expect(screen.getByText(/40:0\d \/ 1:40:00/)).toBeInTheDocument();

    server = snap({ requests: [{ id: "r1", status: "pending" }, { id: "r2", status: "pending" }] });
    await poll();
    expect(drawn).toHaveBeenCalled();
    expect(brand.drawn).toHaveBeenCalled();
    for (const count of screen.getAllByText("waiting")) expect(count.parentElement).toHaveTextContent("2 waiting");
  });
});

describe("a 304", () => {
  const Time = () => <span data-testid="time">{useSnapshotTime()}</span>;
  const time = () => Number(screen.getByTestId("time").textContent);

  it("counts as a good answer: the time moves on and the next poll follows", async () => {
    const away = vi.fn();
    window.addEventListener("aerie:unanswered", away);
    mount(<Time />);
    await poll();
    const first = time();
    await poll();
    await poll();
    expect(answers).toEqual([200, 304, 304]);
    expect(time()).toBe(first + 2 * ACTIVE);
    expect(away).not.toHaveBeenCalled();
    down = true;
    await poll();
    expect(away).toHaveBeenCalledTimes(1);
    expect(time()).toBe(first + 2 * ACTIVE);
    window.removeEventListener("aerie:unanswered", away);
  });

  it("takes back a patch the server knows nothing of", async () => {
    const Patch = () => {
      const patch = usePatchData();
      const refresh = useRefresh();
      const n = useSnapshot((s) => s.requests.length);
      return <><span data-testid="n">{n}</span><button onClick={() => patch((s) => ({ ...s, requests: [] }))}>patch</button><button onClick={refresh}>refresh</button></>;
    };
    mount(<Patch />);
    await poll();
    act(() => screen.getByText("patch").click());
    expect(screen.getByTestId("n")).toHaveTextContent("0");
    await act(async () => screen.getByText("refresh").click());
    expect(answers.at(-1)).toBe(304);
    expect(screen.getByTestId("n")).toHaveTextContent("1");
  });

  it("keeps what the person dismissed right, also what another tab changed", async () => {
    const one: Dismissal = { key: "disk:/data", tone: "warn", title: "/data is 93% full", at: "2026-10-02T12:00:00Z" };
    const List = () => {
      const { dismissed: list, settleDismissal } = usePortal();
      return <><span data-testid="list">{list.map((d) => d.key).join()}</span><button onClick={() => settleDismissal({ key: one.key, entry: null }, true)}>restore</button></>;
    };
    mount(<List />);
    await poll();
    dismissed = [one];
    await poll();
    expect(answers).toEqual([200, 200]);
    expect(screen.getByTestId("list")).toHaveTextContent("disk:/data");
    await poll();
    expect(answers.at(-1)).toBe(304);
    expect(screen.getByTestId("list")).toHaveTextContent("disk:/data");
    // Shown again here, but the server still has it: its answer holds, as a full one would.
    act(() => screen.getByText("restore").click());
    expect(screen.getByTestId("list")).toBeEmptyDOMElement();
    await poll();
    expect(answers.at(-1)).toBe(304);
    expect(screen.getByTestId("list")).toHaveTextContent("disk:/data");
  });
});

describe("a stream's progress", () => {
  const Bar = () => {
    const s = useSnapshot((d) => d.nowPlaying[0]);
    return <span data-testid="sec">{Math.round(useStreamProgress(s).cur)}</span>;
  };
  const sec = () => Number(screen.getByTestId("sec").textContent);

  it("doesn't go back when an answer repeats the position, and follows a new one", async () => {
    mount(<Bar />);
    await poll();
    const first = sec();
    await poll();
    expect(answers.at(-1)).toBe(304);
    expect(sec()).toBe(first + 3);
    // In full, because something else changed: the same.
    server = snap({ nowPlaying: [stream(0.1, { bitrate: "9" })] });
    await poll();
    expect(answers.at(-1)).toBe(200);
    expect(sec()).toBe(first + 6);

    server = snap({ nowPlaying: [stream(0.5)] });
    await poll();
    expect(sec()).toBeGreaterThanOrEqual(3000);
    expect(sec()).toBeLessThanOrEqual(3001);
  });

  it("counts from the moment playback went on after a pause", async () => {
    server = snap({ nowPlaying: [stream(0.1, { paused: true })] });
    mount(<Bar />, server);
    await poll(ACTIVE * 4);
    expect(sec()).toBe(600);
    server = snap({ nowPlaying: [stream(0.1)] });
    await poll();
    expect(sec()).toBeLessThanOrEqual(601);
  });
});
