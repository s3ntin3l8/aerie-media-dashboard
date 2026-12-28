import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, fireEvent } from "@testing-library/react";
import React from "react";
import { levelsFor } from "../levels";

// HistoryList pulls in @/components/panels, which imports a server action
// (lib/db via "server-only"); stub the server-side deps for jsdom.
vi.mock("@/app/(portal)/admin/actions", () => ({ setQueueSource: vi.fn() }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: vi.fn(), useRefresh: () => vi.fn() }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ role: "admin", levels: levelsFor("admin"), user: { id: "u1" }, modalOpen: false, setModalOpen: vi.fn() }),
}));

import type { StreamHistoryItem } from "@/lib/types";
import { HistoryList } from "@/components/streams/HistoryList";

// HistoryList reads its rows from `/api/history` (not useData) on mount.
function mockHistory(history: StreamHistoryItem[] | undefined) {
  const fetchMock = vi.fn(async () => ({ json: async () => ({ history }) }) as unknown as Response);
  global.fetch = fetchMock as unknown as typeof fetch;
  return fetchMock;
}

const movie = (id: number, over: Partial<StreamHistoryItem> = {}): StreamHistoryItem => ({
  id,
  title: `Movie ${id}`,
  kind: "movie",
  year: 2010 + (id % 5),
  user: "Ada",
  started: 1_700_000_000 - id * 600,
  duration: 3 * 3600 + 12 * 60,
  watchedStatus: 1,
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("HistoryList — loading + empty + error states", () => {
  it("shows the empty state when the feed returns no rows", async () => {
    mockHistory([]);
    render(<HistoryList isAdmin={false} />);
    expect(await screen.findByText("No streams in the last 7 days")).toBeInTheDocument();
  });

  it("shows the empty state when the feed omits a history array", async () => {
    mockHistory(undefined);
    render(<HistoryList isAdmin={false} />);
    expect(await screen.findByText("No streams in the last 7 days")).toBeInTheDocument();
  });

  it("shows an error state when the fetch rejects", async () => {
    const fetchMock = vi.fn(async () => { throw new Error("boom"); });
    global.fetch = fetchMock as unknown as typeof fetch;
    render(<HistoryList isAdmin={false} />);
    expect(await screen.findByText("Couldn't load history")).toBeInTheDocument();
  });
});

describe("HistoryList — row rendering", () => {
  it("renders a row per item with title, count, and formatted duration", async () => {
    mockHistory([movie(1), movie(2)]);
    const { container } = render(<HistoryList isAdmin={false} />);

    expect(await screen.findByText("Movie 1")).toBeInTheDocument();
    expect(screen.getByText("Movie 2")).toBeInTheDocument();
    // The panel surfaces the total count (2) in its header chip.
    expect(container.textContent).toContain("2");
    // 3h 12m duration is formatted from seconds.
    expect(screen.getAllByText(/3h 12m/).length).toBeGreaterThan(0);
  });

  it("formats an episode as SxxExx with the series title", async () => {
    mockHistory([
      movie(3, {
        kind: "episode",
        title: "Pilot",
        grandparentTitle: "The Show",
        parentMediaIndex: 1,
        mediaIndex: 4,
      }),
    ]);
    render(<HistoryList isAdmin={false} />);

    expect(await screen.findByText("The Show")).toBeInTheDocument();
    expect(screen.getByText(/S01E04 · Pilot/)).toBeInTheDocument();
  });

  it("renders a transcode badge when a decision is present", async () => {
    mockHistory([movie(4, { transcodeDecision: "transcode" })]);
    render(<HistoryList isAdmin={false} />);
    expect(await screen.findByText("TRANSCODE")).toBeInTheDocument();
  });
});

describe("HistoryList — admin vs user", () => {
  it("hides the watcher's name for non-admins", async () => {
    mockHistory([movie(5, { user: "Bob" })]);
    render(<HistoryList isAdmin={false} />);
    await screen.findByText("Movie 5");
    expect(screen.queryByText("Bob")).toBeNull();
  });

  it("shows the watcher's name for admins", async () => {
    mockHistory([movie(6, { user: "Bob" })]);
    render(<HistoryList isAdmin={true} />);
    await screen.findByText("Movie 6");
    expect(screen.getByText("Bob")).toBeInTheDocument();
  });
});

describe("HistoryList — pagination (25 per page)", () => {
  // The pager buttons are icon-only (no accessible name), so they can only be
  // reached positionally. Re-query on every use: reusing a snapshot of the
  // button list across clicks can click a node a re-render has replaced.
  const nextBtn = () => screen.getAllByRole("button").at(-1)!;
  const prevBtn = () => screen.getAllByRole("button").at(-2)!;

  it("renders only the first 25 of 30 rows, then pages to the rest", async () => {
    const items = Array.from({ length: 30 }, (_, i) => movie(i + 1));
    mockHistory(items);
    render(<HistoryList isAdmin={false} />);

    // First page: rows 1..25 present, 26 not yet.
    await screen.findByText("Movie 1");
    expect(screen.getByText("Movie 25")).toBeInTheDocument();
    expect(screen.queryByText("Movie 26")).toBeNull();
    expect(screen.getByText("1 / 2")).toBeInTheDocument();

    // → page 2. Assert the indicator first: if the page state were ever
    // clobbered, this fails with "1 / 2" received instead of an opaque
    // "Movie 26 not found".
    fireEvent.click(nextBtn());
    expect(await screen.findByText("2 / 2")).toBeInTheDocument();
    expect(screen.getByText("Movie 26")).toBeInTheDocument();
    expect(screen.getByText("Movie 30")).toBeInTheDocument();
    expect(screen.queryByText("Movie 1")).toBeNull();

    // ← back to page 1, re-querying the controls against the current render.
    fireEvent.click(prevBtn());
    expect(await screen.findByText("1 / 2")).toBeInTheDocument();
    expect(screen.getByText("Movie 1")).toBeInTheDocument();
    expect(screen.queryByText("Movie 26")).toBeNull();
  });

  it("renders no page controls when the list fits on one page", async () => {
    mockHistory([movie(1), movie(2)]);
    render(<HistoryList isAdmin={false} />);
    await screen.findByText("Movie 1");
    // No "n / n" page indicator rendered for a single page.
    expect(screen.queryByText(/\d+ \/ \d+/)).toBeNull();
  });
});

describe("HistoryList — what it says about its source", () => {
  it("loads covers through a neutral artwork link", async () => {
    mockHistory([movie(1, { thumb: "/library/1/thumb" })]);
    const { container } = render(<HistoryList isAdmin={false} />);
    await screen.findByText("Movie 1", { selector: "div" });
    expect(container.querySelector("img")?.getAttribute("src")).toContain("/api/artwork?svc=s1&ref=");
  });

  it.each([
    [false, "Finished streams will appear here."],
    [true, "Completed streams from Tautulli will appear here."],
  ])("names the service in the empty state only when names=%s", async (names, text) => {
    mockHistory([]);
    render(<HistoryList isAdmin names={names} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });

  it.each([
    [false, "Please try again later."],
    [true, "Check that Tautulli is configured and connected."],
  ])("names the service in the error state only when names=%s", async (names, text) => {
    global.fetch = vi.fn(async () => Promise.reject(new Error("down"))) as unknown as typeof fetch;
    render(<HistoryList isAdmin names={names} />);
    expect(await screen.findByText(text)).toBeInTheDocument();
  });
});
