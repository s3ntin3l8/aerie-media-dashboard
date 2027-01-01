import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { screen, fireEvent, act, within } from "@testing-library/react";
import { okRegion, render } from "../messages";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { InboxReport, InboxReports, Replacement } from "@/lib/issues/types";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false }));
const replace = vi.hoisted(() => vi.fn());
const close = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({}), useSnapshot: (pick: (s: unknown) => unknown) => pick({}), useRefresh: () => vi.fn() }));
vi.mock("@/app/(portal)/requests/actions", () => ({ reviewRequest: vi.fn(), deleteRequest: vi.fn() }));
vi.mock("@/app/(portal)/requests/report-answer-actions", () => ({ answerReport: vi.fn(), closeReport: close, reopenReport: vi.fn() }));
vi.mock("@/app/(portal)/requests/report-release-actions", () => ({ replaceReportRelease: replace }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));

import { InboxView } from "@/components/views/requests/InboxView";
import { ON_ITS_WAY } from "@/components/views/requests/ReportRelease";

const EPISODE: InboxReport = {
  id: 7, title: "Midnight Ledger", kind: "series", tvdbId: 1, type: "sound", state: "open", season: 2, episode: 3,
  reporterName: "Cleo", note: "Only in Italian.", finding: "Only Italian sound",
  facts: { quality: "WEBDL-1080p", sizeBytes: 3 * 1024 ** 3, audioLanguages: ["Italian"] }, answers: [],
};
const SEASON: InboxReport = { id: 8, title: "Copper Hollow", kind: "series", tvdbId: 2, type: "subtitles", state: "open", season: 1, reporterName: "Ada", note: "", answers: [] };
const WHOLE: InboxReport = { id: 9, title: "Paper Cranes", kind: "series", tvdbId: 3, type: "other", state: "open", reporterName: "Ada", note: "", answers: [] };

let body: InboxReports;
let searched: string[];
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/requests/waiting")) return new Response(JSON.stringify({ items: [], ok: true }));
  if (url.startsWith("/api/media/releases")) {
    searched.push(url);
    const releases = [{ index: 0, title: "Better.Release", indexer: "Lantern", protocol: "usenet", ageMinutes: 1, size: 1, quality: "WEBDL-1080p", customFormats: [], customFormatScore: 0, languages: [], rejected: false, rejections: [] }];
    return new Response(JSON.stringify({ status: "done", searchId: "s1", releases }));
  }
  return new Response(JSON.stringify(body));
});

beforeEach(() => {
  vi.clearAllMocks();
  viewer.levels = { ...NO_LEVELS, approvals: "write", library: "write" };
  viewer.phone = false;
  body = { reports: [EPISODE, SEASON, WHOLE], ok: true };
  searched = [];
  replace.mockResolvedValue({ ok: true, message: "done" });
  close.mockResolvedValue({ ok: true, message: "Report closed" });
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/requests");
});
afterEach(() => vi.unstubAllGlobals());

const open = async () => {
  render(<InboxView />);
  await screen.findByRole("heading", { name: "Something’s wrong with" });
};
const chooseButton = (title: string) => screen.queryByRole("button", { name: `Choose another release of ${title}` });
const withReplacement = (replacement: Replacement) => {
  body = { reports: [{ ...EPISODE, replacement }], ok: true };
};

describe("choosing another release from a report", () => {
  it.each([
    ["approvals write", { approvals: "read", library: "write" }],
    ["library write", { approvals: "write", library: "read" }],
  ] as const)("is not offered without %s", async (_, levels) => {
    viewer.levels = { ...NO_LEVELS, ...levels };
    await open();
    expect(screen.queryByRole("button", { name: /Choose another release/ })).not.toBeInTheDocument();
    expect(screen.queryByText(/pick a season/)).not.toBeInTheDocument();
  });

  it("is offered for an episode and a season, and explained for a whole series", async () => {
    await open();
    expect(chooseButton("Midnight Ledger")).toBeInTheDocument();
    expect(chooseButton("Copper Hollow")).toBeInTheDocument();
    expect(chooseButton("Paper Cranes")).not.toBeInTheDocument();
    expect(screen.getByText("To choose another release, open the series and pick a season.")).toBeInTheDocument();
  });

  it("is not offered for a closed report", async () => {
    body = { reports: [{ ...EPISODE, state: "resolved", replacement: { state: "coming", notes: [] } }], ok: true };
    await open();
    expect(chooseButton("Midnight Ledger")).not.toBeInTheDocument();
    expect(screen.queryByText("A new file is on its way.")).not.toBeInTheDocument();
  });

  it("searches for the episode with the reason on top, and grabs through the report", async () => {
    await open();
    await act(async () => fireEvent.click(chooseButton("Midnight Ledger")!));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Cleo reported: Only Italian sound.")).toBeInTheDocument();
    expect(within(dialog).getByText("“Only in Italian.”")).toBeInTheDocument();
    expect(searched[0]).toBe("/api/media/releases?kind=series&id=1&season=2&episode=3");
    const before = fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/issues/inbox")).length;
    await act(async () => fireEvent.click(await within(dialog).findByRole("button", { name: /Grab/ })));
    expect(replace).toHaveBeenCalledWith(7, { searchId: "s1", index: 0 });
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(within(okRegion()).getByText(ON_ITS_WAY)).toBeInTheDocument();
    expect(fetchMock.mock.calls.filter(([u]) => String(u).startsWith("/api/issues/inbox")).length).toBeGreaterThan(before);
  });

  it("says the picture, sound and shared languages of the reported file", async () => {
    body = {
      ok: true,
      reports: [{ ...EPISODE, facts: { quality: "WEBDL-1080p", picture: "Dolby Vision", sound: "DTS 5.1", audioLanguages: ["English", "German", "Italian"], sharedLanguages: ["English", "German"] } }],
    };
    await open();
    await act(async () => void fireEvent.click(chooseButton("Midnight Ledger")!));
    expect((await screen.findByText("Here now:")).parentElement).toHaveTextContent("Here now: 1080p WEB-DL, Dolby Vision, DTS 5.1, English and German");
    expect(screen.getByText("Here now:").parentElement).not.toHaveTextContent("Italian");
  });

  it("shows the state and what happened to the old release", async () => {
    withReplacement({ state: "coming", notes: ["The old release is blocked, so it isn’t chosen again."] });
    await open();
    expect(screen.getByText("A new file is on its way.")).toBeInTheDocument();
    expect(screen.getByText("The old release is blocked, so it isn’t chosen again.")).toBeInTheDocument();
  });

  it("asks whether to close a replaced one", async () => {
    withReplacement({ state: "replaced", notes: [] });
    await open();
    expect(screen.getByText("Replaced. Close the report?")).toBeInTheDocument();
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Yes, close the report about Midnight Ledger" })));
    expect(close).toHaveBeenCalledWith(7, undefined);
  });

  it("offers the choice again after a failed download", async () => {
    withReplacement({ state: "failed", notes: [] });
    await open();
    expect(screen.getByText("The download failed. Choose another release.")).toBeInTheDocument();
    expect(chooseButton("Midnight Ledger")).toBeInTheDocument();
  });

  it.each([
    ["/downloads?import=sonarr:4", true],
    [undefined, false],
  ])("says a download was refused, linking to it when it can (%s)", async (importHref, linked) => {
    withReplacement({ state: "refused", notes: [], importHref });
    await open();
    expect(screen.getByText(/isn’t rated higher/)).toBeInTheDocument();
    if (linked) expect(screen.getByRole("link", { name: "Import it by hand" })).toHaveAttribute("href", importHref);
    else expect(screen.getByText("Someone who manages downloads can import it by hand.")).toBeInTheDocument();
  });

  it("has the same on a phone's report page", async () => {
    viewer.phone = true;
    withReplacement({ state: "coming", notes: [] });
    window.history.replaceState(null, "", "/requests?report=7");
    render(<InboxView />);
    const page = await screen.findByRole("region", { name: "Midnight Ledger" });
    expect(within(page).getByText("A new file is on its way.")).toBeInTheDocument();
    expect(within(page).getByRole("button", { name: "Choose another release of Midnight Ledger" })).toBeInTheDocument();
  });
});
