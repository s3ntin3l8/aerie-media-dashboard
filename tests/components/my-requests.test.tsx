import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, within, act } from "@testing-library/react";
import { expectFailed, okRegion, render } from "../messages";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { MyRequest, MyRequests } from "@/lib/media/requestStatusTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const actions = vi.hoisted(() => ({ deleteRequest: vi.fn() }));
const sent = vi.hoisted(() => ({ result: { ok: true, message: "" } }));
const refresh = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());
vi.mock("@/app/(portal)/library/leaving-actions", () => ({ keepTitle: vi.fn() }));
// "Leaving soon" reads its own list; tests/components/leaving.test.tsx covers it.
const leaving = vi.hoisted(() => ({ data: null as null | { items: object[] } }));
vi.mock("@/components/leaving/useLeaving", () => ({ useLeaving: () => ({ data: leaving.data, reload: () => {} }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: () => {} }) }));
vi.mock("@/components/portal/DataProvider", () => ({
  useData: () => ({ services: [{ id: "jellyfin", active: true, embeddable: true, scheme: "https", host: "j.lan" }] }), useSnapshot: (pick: (s: unknown) => unknown) => pick({ services: [{ id: "jellyfin", active: true, embeddable: true, scheme: "https", host: "j.lan" }] }),
  useRefresh: () => refresh,
}));
vi.mock("@/app/(portal)/requests/report-release-actions", () => ({ replaceReportRelease: vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => actions);
vi.mock("@/app/(portal)/requests/report-actions", () => ({ getReportOptions: vi.fn(async () => ({ status: "no-account" })), reportProblem: vi.fn() }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
vi.mock("@/components/views/requests/InboxView", () => ({ InboxView: () => <div data-testid="inbox" /> }));
// The dialog has its own tests: here it only shows what it was opened with and reports a result.
vi.mock("@/components/requests/RequestDialog", () => ({
  changeTarget: (r: { id: string }) => ({ requestId: r.id }),
  RequestDialog: ({ target, onSent, onClose }: { target: object; onSent: (r: unknown) => void; onClose: () => void }) => (
    <div role="dialog" aria-label="request">
      <span data-testid="target">{JSON.stringify(target)}</span>
      <button onClick={() => onSent(sent.result)}>send</button>
      <button onClick={onClose}>close</button>
    </div>
  ),
}));

import { MyRequestsView, allowanceText, headline } from "@/components/views/requests/MyRequestsView";
import { RequestsScreen } from "@/components/views/requests/RequestsScreen";
import { MY_REQUESTS_POLL_MS } from "@/components/views/requests/useMyRequests";

const row = (id: string, over: Partial<MyRequest>): MyRequest => ({ id, title: id, kind: "movie", year: 2025, tmdbId: 1, asked: "14 Oct", state: "waiting", ...over });
const ITEMS = [
  row("Ready One", { state: "ready", jellyfinItemId: "abc" }),
  row("Coming", { state: "downloading", etaSec: 840, pct: 60 }),
  row("Asked", { state: "waiting", kind: "series", seasons: [2] }),
  row("Half", { state: "partial", kind: "series", episodes: { have: 6, total: 10 }, seasonDetails: [{ season: 1, have: 6, total: 10 }] }),
  row("Nope", { state: "declined", reason: "Too big" }),
];
let body: MyRequests;
let fail = false;
let reports: unknown;
let earlier: unknown;
const fetchMock = vi.fn(async () => {
  if (fail) throw new Error("offline");
  return new Response(JSON.stringify(body));
});

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, requests: "write" };
  viewer.phone = false;
  leaving.data = null;
  body = { items: ITEMS, ok: true, linked: true, left: { movies: 3, seasons: 1, days: 7 } };
  fail = false;
  vi.clearAllMocks();
  actions.deleteRequest.mockResolvedValue({ ok: true, message: "Request cancelled" });
  sent.result = { ok: true, message: "Request updated" };
  reports = { reports: [], ok: true, linked: true };
  earlier = { items: [], ok: true, linked: true };
  vi.stubGlobal("fetch", (url: string) => {
    if (url === "/api/issues/mine") return Promise.resolve(new Response(JSON.stringify(reports)));
    if (url.startsWith("/api/requests/earlier")) return Promise.resolve(new Response(JSON.stringify(earlier)));
    return fetchMock();
  });
});
afterEach(() => vi.unstubAllGlobals());

const rowOf = (title: string) => within(screen.getByRole("heading", { level: 3, name: new RegExp(`^${title}`) }).closest("li")!);
const open = async () => {
  render(<MyRequestsView />);
  await screen.findByRole("heading", { level: 1, name: "One is ready for you." });
};

describe("MyRequestsView", () => {
  it("lists a title that is here and leaving only under Leaving soon", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "write", library: "read" };
    body.items = [
      row("Film", { state: "ready", tmdbId: 7 }),
      row("Show", { state: "partial", kind: "series", tmdbId: undefined as never, tvdbId: 70 }),
      row("Other Show", { state: "partial", kind: "series", tmdbId: undefined as never, tvdbId: 71 }),
    ];
    leaving.data = {
      items: [
        { kind: "movie", externalId: 7, title: "Film", until: "2027-01-08T00:00:00Z" },
        { kind: "series", externalId: 70, title: "Show", until: "2027-01-08T00:00:00Z" },
      ],
    };
    render(<MyRequestsView />);
    await screen.findByText("Other Show");
    for (const name of [/^Film/, /^Show/]) expect(screen.getAllByRole("heading", { level: 3, name })).toHaveLength(1);
    expect(screen.queryByRole("heading", { name: "Ready" })).toBeNull();
  });

  it("shows each request's state, grouped, with what is left to ask for", async () => {
    await open();
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(["Ready", "On their way", "Needs another look"]);
    expect(screen.getByText("3 movies and 1 season left to ask for this week")).toBeInTheDocument();
    expect(rowOf("Coming").getByText("Downloading, 14 minutes left")).toBeInTheDocument();
    expect(rowOf("Coming").getByRole("progressbar")).toHaveAttribute("aria-valuenow", "60");
    expect(rowOf("Asked").getByText("You asked on 14 Oct.")).toBeInTheDocument();
    expect(rowOf("Half").getByText("Season 1: 6 of 10")).toBeInTheDocument();
    expect(rowOf("Nope").getByText("“Too big”")).toBeInTheDocument();
    fireEvent.click(rowOf("Ready One").getByRole("button", { name: /Watch on Jellyfin/ }));
    expect(push).toHaveBeenCalledWith(expect.stringContaining("/s/jellyfin?at="));
  });

  it("says how long ago a request from today was made", async () => {
    body = { ...body, items: [ITEMS[0], row("Fresh", { askedAt: new Date().toISOString() })] };
    await open();
    expect(rowOf("Fresh").getByText("You asked just now.")).toBeInTheDocument();
    expect(rowOf("Fresh").queryByText(/14 Oct/)).toBeNull();
  });

  it("offers change and cancel only while waiting", async () => {
    await open();
    expect(screen.getAllByRole("button", { name: /Cancel request|Change/ })).toHaveLength(2);
    expect(rowOf("Coming").queryByRole("button")).toBeNull();
  });

  it("offers no action without `requests` write", async () => {
    viewer.levels = { ...NO_LEVELS, requests: "read" };
    await open();
    expect(screen.queryByRole("button", { name: /Cancel request|Change|Ask/ })).toBeNull();
  });

  it("cancels through the action and reads the list again", async () => {
    await open();
    await act(async () => fireEvent.click(rowOf("Asked").getByRole("button", { name: "Cancel request" })));
    expect(actions.deleteRequest).toHaveBeenCalledWith("Asked");
    expect(within(okRegion()).getByText("Request cancelled")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("says why a cancel failed", async () => {
    actions.deleteRequest.mockRejectedValue(new Error("x"));
    await open();
    await act(async () => fireEvent.click(rowOf("Asked").getByRole("button", { name: "Cancel request" })));
    expectFailed("The request could not be cancelled. Please try again.");
  });

  it("shows a refused cancel as a failure", async () => {
    actions.deleteRequest.mockResolvedValue({ ok: false, message: "This request is already approved." });
    await open();
    await act(async () => fireEvent.click(rowOf("Asked").getByRole("button", { name: "Cancel request" })));
    expectFailed("This request is already approved.");
  });

  it("changes a waiting request in the dialog and reads the list again", async () => {
    await open();
    fireEvent.click(rowOf("Asked").getByRole("button", { name: /Change/ }));
    expect(screen.getByTestId("target")).toHaveTextContent('{"requestId":"Asked"}');
    await act(async () => fireEvent.click(screen.getByText("send")));
    expect(within(okRegion()).getByText("Request updated")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    fireEvent.click(screen.getByText("close", { selector: "button" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks again for the same title, and shows the reason when that fails", async () => {
    sent.result = { ok: false, message: "Limit reached" };
    await open();
    fireEvent.click(rowOf("Nope").getByRole("button", { name: "Ask again" }));
    expect(screen.getByTestId("target")).toHaveTextContent('"tmdbId":1,"kind":"movie","title":"Nope"');
    await act(async () => fireEvent.click(screen.getByText("send")));
    expect(screen.getByText("Limit reached")).toBeInTheDocument();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("offers to change a waiting movie only to someone who can choose its quality", async () => {
    body = { items: [row("Film", { state: "waiting" })], ok: true, linked: true };
    const { unmount } = render(<MyRequestsView />);
    await screen.findByRole("button", { name: "Cancel request" });
    expect(screen.queryByRole("button", { name: /Change/ })).toBeNull();
    unmount();
    viewer.levels = { ...NO_LEVELS, requests: "write", library: "write" };
    render(<MyRequestsView />);
    expect(await screen.findByRole("button", { name: /Change/ })).toBeInTheDocument();
  });

  it("leads to the search to ask for something", async () => {
    body = { items: [], ok: true, linked: true };
    render(<MyRequestsView />);
    await screen.findByRole("heading", { level: 1, name: "Nothing asked for yet." });
    fireEvent.click(screen.getByRole("button", { name: /Ask for something/ }));
    expect(push).toHaveBeenCalledWith("/");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("keeps the last list when a later read fails", async () => {
    vi.useFakeTimers();
    render(<MyRequestsView />);
    await act(async () => {});
    fail = true;
    await act(async () => vi.advanceTimersByTime(MY_REQUESTS_POLL_MS));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("One is ready for you.");
    body = { items: [], ok: false, linked: true };
    fail = false;
    await act(async () => vi.advanceTimersByTime(MY_REQUESTS_POLL_MS));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("One is ready for you.");
    vi.useRealTimers();
  });

  it("says plainly when nothing can be read or no account is linked", async () => {
    fail = true;
    const { unmount } = render(<MyRequestsView />);
    await screen.findByRole("heading", { level: 1, name: "Your requests can’t be read right now." });
    unmount();
    fail = false;
    body = { items: [], ok: true, linked: false };
    render(<MyRequestsView />);
    expect(await screen.findByText(/account/i)).toBeInTheDocument();
  });

  it("words the headline and the allowance", () => {
    expect(headline(null)).toBe("Your requests");
    expect(headline({ ok: true, linked: true, items: [ITEMS[0], ITEMS[0]] })).toBe("Two are ready for you.");
    expect(headline({ ok: true, linked: true, items: [ITEMS[1]] })).toBe("Nothing new is ready yet.");
    expect(allowanceText(undefined)).toBeNull();
    expect(allowanceText({ movies: 1, days: 30 })).toBe("1 movie left to ask for in these 30 days");
    expect(allowanceText({ seasons: 2 })).toBe("2 seasons left to ask for");
  });
});

describe("RequestsScreen", () => {
  const approvals = { ...NO_LEVELS, requests: "write" as const, approvals: "read" as const };

  it("opens on the inbox for people with `approvals`", () => {
    viewer.levels = approvals;
    render(<RequestsScreen view="decide" />);
    expect(screen.getByTestId("inbox")).toBeInTheDocument();
  });

  it("shows their own list, with the switch, at ?view=yours", async () => {
    viewer.levels = approvals;
    render(<RequestsScreen view="yours" />);
    expect(await screen.findByRole("link", { name: "To decide" })).toHaveAttribute("href", "/requests");
    expect(screen.getByRole("link", { name: "Yours" })).toHaveAttribute("aria-current", "page");
  });

  it("keeps someone without `requests` read on the inbox, even at ?view=yours", () => {
    viewer.levels = { ...NO_LEVELS, approvals: "write" };
    render(<RequestsScreen view="yours" />);
    expect(screen.getByTestId("inbox")).toBeInTheDocument();
  });

  it("has three tabs in order, and opens everyone's requests for `approvals`", async () => {
    viewer.levels = approvals;
    render(<RequestsScreen view="everyone" />);
    expect(await screen.findByRole("heading", { level: 1, name: "Everyone’s requests" })).toBeInTheDocument();
    const tabs = within(screen.getByRole("navigation", { name: "Which requests" })).getAllByRole("link");
    expect(tabs.map((t) => [t.textContent, t.getAttribute("href"), t.getAttribute("aria-current")])).toEqual([
      ["To decide", "/requests", null],
      ["Everyone", "/requests?view=everyone", "page"],
      ["Yours", "/requests?view=yours", null],
    ]);
  });

  it("shows only their own list without `approvals`, whatever the address says", async () => {
    render(<RequestsScreen view="everyone" />);
    await screen.findByRole("heading", { level: 1, name: "One is ready for you." });
    expect(screen.queryByTestId("inbox")).toBeNull();
    expect(screen.queryByRole("navigation", { name: "Which requests" })).toBeNull();
  });
});

describe("Earlier on one's own page", () => {
  const past = { id: "os-9", title: "Long Ago", kind: "movie", year: 2024, state: "declined", reason: "Too big", askedAt: "2026-01-05T10:00:00Z" };

  it("ends the page with what the list leaves out, and how it ended", async () => {
    body = { items: [], ok: true, linked: true };
    earlier = { items: [past], ok: true, linked: true };
    render(<MyRequestsView />);
    const section = await screen.findByRole("region", { name: "Earlier" });
    expect(section).toHaveTextContent("Declined");
    expect(section).toHaveTextContent("“Too big”");
    expect(section).toHaveTextContent("You asked on 5 January 2026.");
    expect(screen.getByRole("heading", { level: 1, name: "Nothing new is ready yet." })).toBeInTheDocument();
    expect(screen.queryByText(/What you ask for shows up here/)).toBeNull();
  });

  it("has no heading when nothing is settled yet", async () => {
    await open();
    expect(screen.queryByRole("region", { name: "Earlier" })).toBeNull();
  });
});

describe("problem reports on the Requests page", () => {
  it("lists the person's reports below the requests", async () => {
    reports = { ok: true, linked: true, reports: [{ id: 4, title: "Broken One", kind: "movie", type: "subtitles", state: "open", note: "Late", answers: [] }] };
    await open();
    expect(await screen.findByRole("region", { name: "Your reports" })).toHaveTextContent("Waiting for an answer");
  });

  it("opens the report dialog from a ready request", async () => {
    await open();
    await act(async () => fireEvent.click(rowOf("Ready One").getByRole("button", { name: "Something’s wrong with Ready One" })));
    const dialog = await screen.findByRole("dialog", { name: "What’s wrong with it?" });
    await act(async () => fireEvent.click(within(dialog).getAllByRole("button", { name: /Close/ })[0]));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
