import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { screen, fireEvent, act, waitFor, within } from "@testing-library/react";
import { expectFailed, okRegion, render } from "../messages";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { WaitingList, WaitingRequest } from "@/lib/requests/waitingTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const reviewRequest = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({ services: [] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [] }), useRefresh: () => refresh }));
vi.mock("@/app/(portal)/requests/report-release-actions", () => ({ replaceReportRelease: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({ reviewRequest, deleteRequest: vi.fn() }));
vi.mock("@/app/(portal)/requests/report-answer-actions", () => ({ answerReport: vi.fn(), closeReport: vi.fn(), reopenReport: vi.fn() }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));

import { InboxView } from "@/components/views/requests/InboxView";
import { WAITING_POLL_MS } from "@/components/views/requests/useWaiting";

const GB = 1024 ** 3;
const FILM: WaitingRequest = { id: "os-1", title: "Tin Moon", kind: "movie", year: 2026, requesterName: "Cleo", sizeBytes: 24 * GB, freeBytes: 1600 * GB, quota: { used: 2, limit: 5, days: 7 } };
const SHOW: WaitingRequest = { id: "os-2", title: "Paper Cranes", kind: "series", year: 2025, seasons: [1, 2], requesterName: "Milo" };
let body: WaitingList;
let fail = false;
const fetchMock = vi.fn(async () => {
  if (fail) throw new Error("offline");
  return new Response(JSON.stringify(body));
});

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, approvals: "write" };
  viewer.phone = false;
  body = { items: [FILM, SHOW], ok: true };
  fail = false;
  vi.clearAllMocks();
  reviewRequest.mockResolvedValue({ ok: true, message: "Request approved" });
  // The problem reports are read beside it and counted by their own tests.
  vi.stubGlobal("fetch", (url: string) => (url.startsWith("/api/issues/") ? Promise.resolve(new Response(JSON.stringify({ reports: [], ok: true }))) : fetchMock()));
  window.history.replaceState(null, "", "/requests");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = async () => {
  const view = render(<InboxView />);
  await screen.findByRole("heading", { level: 1, name: "Friends are waiting." });
  return view;
};
const click = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const dialog = () => within(screen.getByRole("dialog"));

describe("InboxView", () => {
  it("brings the request a notification named into view, once", async () => {
    const into = vi.fn();
    // jsdom has none to spy on.
    Element.prototype.scrollIntoView = into;
    onTestFinished(() => void delete (Element.prototype as Partial<Element>).scrollIntoView);
    window.history.replaceState(null, "", "/requests?request=os-2");
    await open();
    await waitFor(() => expect(into).toHaveBeenCalled());
    expect(into).toHaveBeenCalledTimes(1);
    expect((into.mock.contexts[0] as HTMLElement).dataset.request).toBe("os-2");
    expect(screen.getByRole("button", { name: "Approve Paper Cranes" })).toBeInTheDocument();
  });

  it.each([false, true])("says how much space the asker uses, only to people who may see it (phone %s)", async (phone) => {
    viewer.phone = phone;
    viewer.levels = { ...NO_LEVELS, approvals: "write", library: "write" };
    body = { items: [{ ...SHOW, askerKey: "u3" }], ok: true };
    const people = vi.fn(async () =>
      new Response(JSON.stringify({ history: { known: true, since: "2023-01-01" }, unread: [], people: [{ key: "u3", name: "Milo Brandt", you: false, titles: 3, sizeBytes: 90 * GB, quietBytes: 0 }] })),
    );
    vi.stubGlobal("fetch", (url: string) =>
      url.startsWith("/api/library/") ? people() : url.startsWith("/api/issues/") ? Promise.resolve(new Response(JSON.stringify({ reports: [], ok: true }))) : fetchMock(),
    );
    const loaded = () => screen.findByRole("heading", { level: 1 }).then(() => screen.findByText("Paper Cranes"));
    const view = render(<InboxView />);
    await loaded();
    if (phone) await click("Paper Cranes");
    expect(await screen.findByText("Milo’s titles use 90 GB.")).toBeInTheDocument();
    view.unmount();

    viewer.levels = { ...NO_LEVELS, approvals: "write" };
    people.mockClear();
    window.history.replaceState(null, "", "/requests");
    render(<InboxView />);
    await loaded();
    expect(people).not.toHaveBeenCalled();
  });

  it("shows each request with its size, the free space and the used limit, and the switch", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "write", requests: "read" };
    await open();
    expect(screen.getByText("About 24 GB in 4K. Based on similar movies. 1.6 TB is free. 2 of 5 movies used this week.")).toBeInTheDocument();
    expect(screen.getByText("Seasons 1 and 2")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Yours" })).toHaveAttribute("href", "/requests?view=yours");
    expect(screen.getByRole("link", { name: "To decide" })).toHaveAttribute("aria-current", "page");
  });

  it("offers no list of one's own without `requests` read, but everyone's, and still decides", async () => {
    await open();
    expect(screen.queryByRole("link", { name: "Yours" })).toBeNull();
    expect(screen.getByRole("link", { name: "Everyone" })).toHaveAttribute("href", "/requests?view=everyone");
    expect(screen.getByRole("button", { name: "Approve Tin Moon" })).toBeInTheDocument();
  });

  it("has no buttons with `approvals` read", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "read" };
    await open();
    expect(screen.queryByRole("button", { name: /Approve|Decline/ })).toBeNull();
  });

  it("approves with one tap and reads the list again", async () => {
    await open();
    await click("Approve Tin Moon");
    expect(reviewRequest).toHaveBeenCalledWith("os-1", "approve", undefined);
    expect(within(okRegion()).getByText("Request approved")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("asks for a reason before declining, and says who reads it", async () => {
    await open();
    await click("Decline Tin Moon");
    expect(dialog().getByText(/Cleo will read this/)).toBeInTheDocument();
    expect(dialog().getByRole("button", { name: "Decline" })).toBeDisabled();
    expect(dialog().getByLabelText("Reason")).toHaveAttribute("maxlength", "300");
    await act(async () => fireEvent.click(dialog().getByRole("button", { name: "We already have something like it." })));
    await act(async () => fireEvent.click(dialog().getByRole("button", { name: "Decline" })));
    expect(reviewRequest).toHaveBeenCalledWith("os-1", "decline", "We already have something like it.");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the dialog open with the reason it failed", async () => {
    reviewRequest.mockRejectedValue(new Error("x"));
    await open();
    await click("Decline Tin Moon");
    fireEvent.change(dialog().getByLabelText("Reason"), { target: { value: "Not now" } });
    await act(async () => fireEvent.click(dialog().getByRole("button", { name: "Decline" })));
    expect(dialog().getByRole("alert")).toHaveTextContent("That couldn’t be sent. Please try again.");
    expect(refresh).not.toHaveBeenCalled();
  });

  it("says a request is already decided and reads the list again", async () => {
    reviewRequest.mockResolvedValue({ ok: false, decided: true, message: "Someone else has already decided this request." });
    await open();
    await click("Approve Tin Moon");
    expectFailed("Someone else has already decided this request.");
    expect(refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("shows a refused approval as a failure", async () => {
    reviewRequest.mockResolvedValue({ ok: false, message: "Overseerr refused it." });
    await open();
    await click("Approve Tin Moon");
    expectFailed("Overseerr refused it.");
  });

  it("says when nobody waits, keeps the last list when a read fails, and admits it can't read", async () => {
    vi.useFakeTimers();
    render(<InboxView />);
    await act(async () => {});
    fail = true;
    await act(async () => vi.advanceTimersByTime(WAITING_POLL_MS));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Friends are waiting.");
    fail = false;
    body = { items: [], ok: true };
    await act(async () => vi.advanceTimersByTime(WAITING_POLL_MS));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("Nobody is waiting.");
  });

  it("says so when the list can't be read at all", async () => {
    fail = true;
    render(<InboxView />);
    expect(await screen.findByRole("heading", { level: 1, name: "The requests can’t be read right now." })).toBeInTheDocument();
  });
});

describe("InboxView on a phone", () => {
  beforeEach(() => {
    viewer.phone = true;
  });

  it("opens a request as its own page with Decline and Approve, and goes back", async () => {
    await open();
    expect(screen.getByText("About 24 GB")).toBeInTheDocument();
    await click("Tin Moon");
    expect(window.location.search).toBe("?request=os-1");
    const page = within(screen.getByRole("region", { name: "Tin Moon" }));
    expect(page.getByText("About 24 GB in 4K")).toBeInTheDocument();
    expect(page.getByText("Based on similar movies. 1.6 TB is free.")).toBeInTheDocument();
    expect(page.getByText("2 of 5 movies used this week")).toBeInTheDocument();
    expect(page.getByRole("button", { name: "Decline Tin Moon" })).toBeInTheDocument();
    await act(async () => {
      fireEvent.click(page.getByRole("button", { name: /2 waiting/ }));
      await new Promise((r) => window.addEventListener("popstate", r, { once: true }));
    });
    expect(screen.queryByRole("region", { name: "Tin Moon" })).toBeNull();
  });

  it("opens from its address, and closes once the request is gone", async () => {
    window.history.replaceState(null, "", "/requests?request=os-2");
    render(<InboxView />);
    await screen.findByRole("region", { name: "Paper Cranes" });
    body = { items: [FILM], ok: true };
    await click("Approve Paper Cranes");
    expect(screen.queryByRole("region", { name: "Paper Cranes" })).toBeNull();
    expect(window.location.search).toBe("");
  });

  it("goes back from a page opened by its address", async () => {
    window.history.replaceState(null, "", "/requests?request=os-1");
    body = { items: [{ ...FILM, sizeBytes: undefined }], ok: true };
    render(<InboxView />);
    await screen.findByText("1.6 TB is free.");
    await click(/1 waiting/);
    expect(screen.queryByRole("region", { name: "Tin Moon" })).toBeNull();
  });
});

describe("a decision that is being sent", () => {
  it("shows on the pressed button only, which keeps the focus and sends once", async () => {
    let resolve!: (v: unknown) => void;
    reviewRequest.mockReturnValue(new Promise((r) => (resolve = r)));
    await open();
    const approve = screen.getByRole("button", { name: "Approve Tin Moon" });
    approve.focus();
    fireEvent.click(approve);
    fireEvent.click(approve);
    expect(reviewRequest).toHaveBeenCalledOnce();
    expect(approve).toHaveFocus();
    expect(approve).toHaveAttribute("aria-busy", "true");
    expect(approve).toBeEnabled();
    expect(approve).toHaveTextContent("Approve");
    expect(screen.getByRole("button", { name: "Decline Tin Moon" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Approve Paper Cranes" })).toBeDisabled();
    await act(async () => resolve({ ok: false, message: "Overseerr said no." }));
    expect(approve).toHaveFocus();
    expect(approve).not.toHaveAttribute("aria-busy");
  });

  it("shows in the decline dialog", async () => {
    let resolve!: (v: unknown) => void;
    reviewRequest.mockReturnValue(new Promise((r) => (resolve = r)));
    await open();
    await click("Decline Tin Moon");
    fireEvent.change(dialog().getByRole("textbox"), { target: { value: "No room" } });
    const send = dialog().getByRole("button", { name: "Decline" });
    await act(async () => fireEvent.click(send));
    await act(async () => fireEvent.click(send));
    expect(reviewRequest).toHaveBeenCalledOnce();
    expect(send).toHaveAttribute("aria-busy", "true");
    // The row's button behind the dialog is only off.
    expect(screen.getByRole("button", { name: "Decline Tin Moon" })).not.toHaveAttribute("aria-busy");
    await act(async () => resolve({ ok: true, message: "Request declined" }));
  });
});
