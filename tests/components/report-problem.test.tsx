// "Something's wrong": where it is offered, what the dialog asks and what it sends.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { ProblemReport, ReportOptions } from "@/lib/issues/types";
import type { TitleDetail } from "@/lib/media/titleTypes";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
const data = vi.hoisted(() => ({ nowPlaying: [] as unknown[], services: [] as unknown[] }));
const actions = vi.hoisted(() => ({ getReportOptions: vi.fn(), reportProblem: vi.fn() }));
vi.mock("@/app/(portal)/requests/report-actions", () => actions);
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: () => {} }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data, useSnapshot: (pick: (s: unknown) => unknown) => pick(data), useSnapshotTime: () => 0 }));
// The stream progress line ticks with the panels' clock.
vi.mock("@/components/hooks/useTick", () => ({ useTick: () => 0 }));

import { TitleReport } from "@/components/issues/TitleReport";
import { YourReports } from "@/components/issues/YourReports";
import { YoureWatching } from "@/components/views/discover/YoureWatching";
import { RequestRow } from "@/components/views/requests/RequestRow";

const ready = (over: Partial<Extract<ReportOptions, { status: "ready" }>> = {}): ReportOptions => ({ status: "ready", seasons: [{ season: 1, episodes: 10 }, { season: 2, episodes: 8 }], open: [], ...over });
const report = (over: Partial<ProblemReport> = {}): ProblemReport => ({
  id: 1, title: "Harbour", kind: "series", tvdbId: 79201, type: "sound", state: "open", season: 2, episode: 3,
  note: "Only Italian", answers: [{ who: "answer", message: "Working on it" }], ...over,
});
const title = (over: Partial<TitleDetail> = {}): TitleDetail =>
  ({ kind: "movie", tmdbId: 603, title: "The Matrix", library: { state: "available", file: {} }, ...over }) as TitleDetail;

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, requests: "write" };
  data.nowPlaying = [];
  actions.getReportOptions.mockResolvedValue(ready({ seasons: [] }));
  actions.reportProblem.mockResolvedValue({ ok: true, message: "Sent. You can follow it on your Requests page." });
});
afterEach(() => vi.clearAllMocks());

const button = () => screen.queryByRole("button", { name: /Something’s wrong/ });
const open = async (name: RegExp = /Something’s wrong/) => {
  await act(async () => fireEvent.click(screen.getByRole("button", { name })));
  const dialog = await screen.findByRole("dialog", { name: "What’s wrong with it?" });
  await act(async () => {});
  return dialog;
};

describe("TitleReport", () => {
  it("is offered only on a title that is here, with `requests` write", () => {
    const { rerender } = render(<TitleReport title={title()} />);
    expect(button()).toBeInTheDocument();
    rerender(<TitleReport title={title({ library: { state: "missing", file: null } as never })} />);
    expect(button()).toBeNull();
    rerender(<TitleReport title={title({ library: null })} />);
    expect(button()).toBeNull();
    rerender(<TitleReport title={title({ library: { state: "partial", file: null } as never })} />);
    expect(button()).toBeInTheDocument();
    viewer.levels = { ...NO_LEVELS, requests: "read" };
    rerender(<TitleReport title={title()} />);
    expect(button()).toBeNull();
  });

  it("asks what is wrong and sends it", async () => {
    render(<TitleReport title={title()} />);
    const dialog = within(await open());
    const send = dialog.getByRole("button", { name: "Send" });
    expect(send).toBeDisabled();
    expect(dialog.getAllByRole("radio")).toHaveLength(4);
    fireEvent.click(dialog.getByRole("radio", { name: /Subtitles/ }));
    fireEvent.change(dialog.getByRole("textbox", { name: "Tell us more, if you like" }), { target: { value: "Missing" } });
    await act(async () => fireEvent.click(send));
    expect(actions.reportProblem).toHaveBeenCalledWith({ kind: "movie", tmdbId: 603, tvdbId: undefined, type: "subtitles", note: "Missing" });
    expect(dialog.getByRole("status")).toHaveTextContent("Sent.");
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Done" })));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("asks for the season and episode of a series and shows what is already reported", async () => {
    actions.getReportOptions.mockResolvedValue(ready({ open: [report()] }));
    render(<TitleReport title={title({ kind: "series", tmdbId: 1399, tvdbId: 79201, title: "Harbour" })} />);
    const dialog = within(await open());
    fireEvent.click(dialog.getByRole("radio", { name: /Picture/ }));
    expect(dialog.getByRole("button", { name: "Send" })).toBeDisabled();
    expect(dialog.getByRole("combobox", { name: "Episode" })).toBeDisabled();
    fireEvent.change(dialog.getByRole("combobox", { name: "Season" }), { target: { value: "2" } });
    fireEvent.change(dialog.getByRole("combobox", { name: "Episode" }), { target: { value: "3" } });
    expect(dialog.getByText("Only Italian")).toBeInTheDocument();
    expect(dialog.getByText("Working on it")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Send" })).toBeNull();
    fireEvent.change(dialog.getByRole("combobox", { name: "Episode" }), { target: { value: "4" } });
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Send" })));
    expect(actions.reportProblem).toHaveBeenCalledWith(expect.objectContaining({ season: 2, episode: 4, type: "picture" }));
  });

  it("shows why it failed, or the report that was already there", async () => {
    actions.reportProblem.mockResolvedValueOnce({ ok: false, message: "No luck" });
    render(<TitleReport title={title()} />);
    const dialog = within(await open());
    fireEvent.click(dialog.getByRole("radio", { name: /Something else/ }));
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Send" })));
    expect(dialog.getByRole("alert")).toHaveTextContent("No luck");
    actions.reportProblem.mockRejectedValueOnce(new Error("offline"));
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Send" })));
    expect(dialog.getByRole("alert")).toHaveTextContent("could not be sent");
    actions.reportProblem.mockResolvedValueOnce({ ok: false, message: "x", report: report({ kind: "movie", season: undefined, episode: undefined }) });
    await act(async () => fireEvent.click(dialog.getByRole("button", { name: "Send" })));
    expect(dialog.getByText("Only Italian")).toBeInTheDocument();
    expect(dialog.queryByRole("button", { name: "Send" })).toBeNull();
  });

  it.each([
    [{ status: "no-account" }, "No request account is linked to you"],
    [{ status: "failed", message: "Not now" }, "Not now"],
  ])("explains %o instead of the form", async (options, text) => {
    actions.getReportOptions.mockResolvedValue(options);
    render(<TitleReport title={title()} />);
    const dialog = within(await open());
    expect(dialog.getByText(new RegExp(text))).toBeInTheDocument();
    expect(dialog.queryByRole("radio")).toBeNull();
    expect(dialog.getAllByRole("button", { name: /Close/ }).length).toBeGreaterThan(0);
  });

  it("says when the check itself fails", async () => {
    actions.getReportOptions.mockRejectedValue(new Error("offline"));
    render(<TitleReport title={title()} />);
    const dialog = within(await open());
    expect(dialog.getByRole("alert")).toHaveTextContent("couldn’t be checked");
  });
});

describe("You're watching", () => {
  const stream = (over: Record<string, unknown>) => ({ id: "s", title: "Harbour", kind: "series", pos: 0.5, portalUser: "me", ...over });

  it("fills in the season and episode of the person's stream and keeps the dialog when it ends", async () => {
    data.nowPlaying = [stream({ tvdbId: 79201, season: 2, episode: 5 })];
    actions.getReportOptions.mockResolvedValue(ready());
    const { rerender } = render(<YoureWatching userId="me" />);
    const dialog = within(await open());
    expect(dialog.getByRole("combobox", { name: "Season" })).toHaveValue("2");
    expect(dialog.getByRole("combobox", { name: "Episode" })).toHaveValue("5");
    expect(actions.getReportOptions).toHaveBeenCalledWith({ kind: "series", tmdbId: undefined, tvdbId: 79201 });
    data.nowPlaying = [];
    rerender(<YoureWatching userId="me" />);
    expect(screen.getByRole("dialog", { name: "What’s wrong with it?" })).toBeInTheDocument();
  });

  it("has a movie by its TMDB id, and no button without an id or `requests` write", () => {
    data.nowPlaying = [stream({ kind: "movie", tmdbId: 603, title: "M" }), stream({ id: "t", kind: "series", tmdbId: 9, title: "NoId" }), stream({ id: "u", kind: "track", title: "Song" })];
    const { rerender } = render(<YoureWatching userId="me" />);
    expect(screen.getAllByRole("button", { name: /Something’s wrong/ }).map((b) => b.getAttribute("aria-label"))).toEqual(["Something’s wrong with M"]);
    viewer.levels = { ...NO_LEVELS, requests: "read" };
    rerender(<YoureWatching userId="me" />);
    expect(button()).toBeNull();
  });
});

describe("RequestRow", () => {
  const row = (state: string, write = true, onReport = vi.fn()) => {
    const request = { id: "os-1", title: "M", kind: "movie" as const, year: 2025, tmdbId: 603, asked: "14 Oct", state: state as never };
    render(<RequestRow request={request} write={write} canQuality={false} onChange={vi.fn()} onCancel={vi.fn()} onAskAgain={vi.fn()} onReport={onReport} />);
    return { request, onReport };
  };

  it("offers the report on a ready request", () => {
    const { request, onReport } = row("ready");
    fireEvent.click(screen.getByRole("button", { name: "Something’s wrong with M" }));
    expect(onReport).toHaveBeenCalledWith(request);
  });

  it("not while it is on its way, nor without `requests` write", () => {
    row("downloading");
    row("ready", false);
    expect(button()).toBeNull();
  });
});

describe("YourReports", () => {
  it("lists what was wrong, where it stands and the answers as plain text", () => {
    render(<YourReports data={{ ok: true, linked: true, reports: [report({ answers: [{ who: "answer", message: "[see](http://x)" }, { who: "you", message: "ok" }] }), report({ id: 2, state: "resolved", season: undefined, episode: undefined, note: "", answers: [] })] }} />);
    expect(screen.getByRole("region", { name: "Your reports" })).toBeInTheDocument();
    expect(screen.getByText("Sound or language · Season 2, episode 3")).toBeInTheDocument();
    expect(screen.getByText("Answered, still open")).toBeInTheDocument();
    expect(screen.getByText("Sorted")).toBeInTheDocument();
    expect(screen.getByText("[see](http://x)")).toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "see" })).toBeNull();
  });

  it("is absent without reports and says when they can't be read", () => {
    const { container, rerender } = render(<YourReports data={null} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<YourReports data={{ reports: [], ok: true, linked: true }} />);
    expect(container).toBeEmptyDOMElement();
    rerender(<YourReports data={{ reports: [], ok: false, linked: true }} />);
    expect(screen.getByText("Your reports can’t be read right now.")).toBeInTheDocument();
  });
});

describe("RequestRow's quality line", () => {
  const row = (quality?: string) =>
    render(<RequestRow request={{ id: "os-1", title: "Salt Meridian", kind: "movie", year: 2023, asked: "1 Jan", state: "ready", quality }} write={false} canQuality={false} onChange={vi.fn()} onCancel={vi.fn()} onAskAgain={vi.fn()} />);

  it("stands under the state, and there is none without an answer", () => {
    const { container, unmount } = row("4K, Dolby Vision, Atmos");
    expect(container.querySelector(".disc-state")!.nextElementSibling).toHaveTextContent("4K, Dolby Vision, Atmos");
    unmount();
    expect(row().container.querySelectorAll(".myreq-body p")).toHaveLength(0);
  });
});
