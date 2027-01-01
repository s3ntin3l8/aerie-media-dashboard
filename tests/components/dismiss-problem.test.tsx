// Dismissing with the real providers: the card, the headline and the chip in the top bar.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import React from "react";

const actions = vi.hoisted(() => ({ dismissProblem: vi.fn(), restoreProblem: vi.fn() }));
vi.mock("@/app/(portal)/system/actions", () => actions);
vi.mock("@/app/(portal)/admin/actions", () => ({ restartServiceContainer: vi.fn() }));
vi.mock("@/app/(portal)/actions", () => ({ signOutAction: vi.fn(), setFavoritesAction: vi.fn() }));
vi.mock("@/app/(portal)/announcements/actions", () => ({ createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn() }));
vi.mock("@/app/(portal)/notifications/actions", () => ({ removeEndpointAction: vi.fn(), releaseForeignEndpointAction: vi.fn(async () => false) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => "/system" }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => false }));

import { DataProvider } from "@/components/portal/DataProvider";
import { PortalProvider } from "@/components/portal/PortalProvider";
import { SimpleStatusChip } from "@/components/status/SimpleStatusChip";
import { SystemView } from "@/components/views/system/SystemView";
import { ADMIN_LEVELS } from "@/lib/auth/sections";
import type { Dismissal } from "@/lib/dismissals";
import { CHANGING } from "@/lib/offline/guard";
import { expectFailed, okRegion, render } from "../messages";
import { emptySnapshot } from "../snapshotFixture";

const snapshot = {
  ...emptySnapshot(),
  services: [{ id: "plex", name: "Plex", cat: "stream", icon: "dns", host: "plex.test", status: "down", uptime: 99, ms: 0, beats: [1, 0, 0], version: "", note: "", active: true }],
  storage: [{ path: "/data", label: "", freeBytes: 7, totalBytes: 100 }],
};
const viewer = (dismissed?: Dismissal[]) => ({ role: "admin" as const, levels: ADMIN_LEVELS, dismissed });
const DISK: Dismissal = { key: "disk:/data", tone: "warn", title: "/data is 93% full", at: "2026-10-02T12:00:00Z" };
/** What the next poll answers. */
let sent: Dismissal[] | undefined;
const poll = vi.fn();

const open = (dismissed: Dismissal[] = []) => {
  sent = dismissed;
  render(
    <PortalProvider user={{ id: "u1", name: "Ada", email: "a@x", groups: [], ...viewer() }} dismissed={dismissed}>
      <DataProvider initial={snapshot as never}>
        <SimpleStatusChip />
        <SystemView />
      </DataProvider>
    </PortalProvider>,
  );
};
const settle = () => act(async () => {});
const close = (title: string) => screen.queryByRole("button", { name: `Dismiss: ${title}` });
const expectState = (headline: string, chip: string) => {
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(headline);
  expect(screen.getByRole("link", { name: `Status: ${chip}` })).toBeInTheDocument();
};
const PLEX = "Plex isn’t responding";

beforeEach(() => {
  vi.clearAllMocks();
  actions.dismissProblem.mockResolvedValue(undefined);
  actions.restoreProblem.mockResolvedValue(undefined);
  poll.mockImplementation(async (url: string) => ({
    ok: true, status: 200, headers: new Headers(), json: async () => (url === "/api/snapshot" ? { ...snapshot, viewer: viewer(sent) } : []),
  }));
  vi.stubGlobal("fetch", poll);
});
afterEach(() => vi.unstubAllGlobals());

describe("dismissing a problem", () => {
  it("takes the card away at once; headline and chip say the same, the table keeps the real state", async () => {
    open();
    await settle();
    expectState("Two things need you.", "2 problems");
    expect(screen.queryByText(/dismissed$/)).toBeNull();
    let saved = () => {};
    actions.dismissProblem.mockReturnValue(new Promise<void>((done) => { saved = done; }));
    expect(close(PLEX)!.matches(CHANGING)).toBe(true);
    close(PLEX)!.focus();
    fireEvent.click(close(PLEX)!);
    expect(close(PLEX)).toBeNull();
    expectState("One thing needs you.", "1 problem");
    // Not before it is saved: an Undo must not overtake it.
    expect(okRegion()).toBeEmptyDOMElement();
    const toggle = screen.getByRole("button", { name: "1 dismissed" });
    expect(toggle).toHaveFocus();
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(within(screen.getByRole("table")).getByText("Not responding")).toBeInTheDocument();
    expect(actions.dismissProblem).toHaveBeenCalledWith({ key: "service:plex", tone: "bad", title: PLEX });

    // Saved, and asked for again; an answer without the list changes nothing.
    sent = undefined;
    const before = poll.mock.calls.filter(([url]) => url === "/api/snapshot").length;
    await act(async () => saved());
    expect(okRegion()).toHaveTextContent("Dismissed");
    await waitFor(() => expect(poll.mock.calls.filter(([url]) => url === "/api/snapshot").length).toBe(before + 1));
    await settle();
    expect(close(PLEX)).toBeNull();
  });

  it("gets it back with Undo", async () => {
    open();
    await settle();
    sent = [{ key: "service:plex", tone: "bad", title: PLEX, at: "2026-10-15T10:00:00Z" }];
    fireEvent.click(close(PLEX)!);
    await settle();
    expect(close(PLEX)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    expect(close(PLEX)).not.toBeNull();
    expectState("Two things need you.", "2 problems");
    await settle();
    expect(actions.restoreProblem).toHaveBeenCalledWith("service:plex");
  });

  it("brings the card back and says so when saving fails", async () => {
    actions.dismissProblem.mockRejectedValue(new Error("offline"));
    open();
    await settle();
    close(PLEX)!.focus();
    fireEvent.click(close(PLEX)!);
    expect(screen.getByRole("button", { name: "1 dismissed" })).toHaveFocus();
    await settle();
    expect(close(PLEX)).toHaveFocus();
    expect(screen.queryByRole("button", { name: "Undo" })).toBeNull();
    expectState("Two things need you.", "2 problems");
    expectFailed(`Couldn’t dismiss “${PLEX}”. Try again.`);
  });
});

it("forgets the list with the level, and shows the problems again when it comes back", async () => {
  open([DISK]);
  await settle();
  const answer = async (levels: object, dismissed?: Dismissal[]) => {
    poll.mockImplementation(async () => ({ ok: true, status: 200, headers: new Headers(), json: async () => ({ ...snapshot, viewer: { ...viewer(dismissed), levels } }) }));
    await act(async () => { document.dispatchEvent(new Event("visibilitychange")); });
  };
  await answer(ADMIN_LEVELS);
  expect(close(DISK.title)).toBeNull();
  await answer({ ...ADMIN_LEVELS, system: "none" });
  await answer(ADMIN_LEVELS);
  expect(close(DISK.title)).not.toBeNull();
});

describe("the dismissed ones", () => {
  it("lists title, date and what brings a disk back, and shows one again", async () => {
    open([DISK]);
    await settle();
    expectState("One thing needs you.", "1 problem");
    fireEvent.click(screen.getByRole("button", { name: "1 dismissed" }));
    expect(screen.getByText("/data is 93% full")).toBeInTheDocument();
    expect(screen.getByText("Dismissed on 2 October. Comes back at 95%.")).toBeInTheDocument();
    const again = screen.getByRole("button", { name: "Show again: /data is 93% full" });
    again.focus();
    sent = [];
    fireEvent.click(again);
    expect(close(DISK.title)).toHaveFocus();
    expect(screen.queryByText(/dismissed$/)).toBeNull();
    await settle();
    expectState("Two things need you.", "2 problems");
    expect(actions.restoreProblem).toHaveBeenCalledWith(DISK.key);
  });

  it("keeps it dismissed when showing it again fails", async () => {
    actions.restoreProblem.mockRejectedValue(new Error("offline"));
    open([DISK]);
    await settle();
    fireEvent.click(screen.getByRole("button", { name: "1 dismissed" }));
    fireEvent.click(screen.getByRole("button", { name: "Show again: /data is 93% full" }));
    await settle();
    expect(close(DISK.title)).toBeNull();
    expectFailed("Couldn’t show “/data is 93% full” again. Try again.");
  });
});
