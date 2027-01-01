import { describe, it, expect, vi, beforeEach, afterEach, onTestFinished } from "vitest";
import { screen, fireEvent, act, within, renderHook, waitFor } from "@testing-library/react";
import { expectFailed, okRegion, render } from "../messages";
import React from "react";
import { NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { InboxReport, InboxReports } from "@/lib/issues/types";

const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels, phone: false, data: {} as Record<string, unknown> }));
const actions = vi.hoisted(() => ({ answerReport: vi.fn(), closeReport: vi.fn(), reopenReport: vi.fn() }));
const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => viewer.data, useSnapshot: (pick: (s: unknown) => unknown) => pick(viewer.data), useRefresh: () => refresh }));
vi.mock("@/app/(portal)/requests/actions", () => ({ reviewRequest: vi.fn(), deleteRequest: vi.fn() }));
vi.mock("@/app/(portal)/requests/report-answer-actions", () => actions);
vi.mock("@/app/(portal)/requests/report-release-actions", () => ({ replaceReportRelease: vi.fn() }));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => viewer.phone }));
vi.mock("@/components/downloads/useStuckCount", () => ({ useStuckCount: () => 0 }));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [] }));

import { InboxView } from "@/components/views/requests/InboxView";
import { INBOX_REPORTS_POLL_MS } from "@/components/views/requests/useInboxReports";
import { useNavSections } from "@/components/portal/useShellNav";

const SOUND: InboxReport = {
  id: 7, title: "Midnight Ledger", kind: "series", tvdbId: 1, type: "sound", state: "open", season: 2, episode: 3,
  reporterName: "Cleo", note: "Only in Italian.", finding: "Only Italian sound",
  facts: { quality: "WEBDL-1080p", sizeBytes: 3 * 1024 ** 3, audioLanguages: ["Italian"], subtitles: [] },
  answers: [{ who: "you", message: "Looking." }, { who: "reporter", message: "Thanks." }, { who: "answer", message: "Soon." }],
};
const SUBS: InboxReport = { id: 8, title: "Copper Hollow", kind: "series", type: "subtitles", state: "resolved", season: 1, reporterName: "Ada", note: "", answers: [] };

let body: InboxReports;
let waiting: object[];
let fail: boolean;
let asked: string[];
const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/requests/waiting")) return new Response(JSON.stringify({ items: waiting, ok: true }));
  asked.push(url);
  if (fail) throw new Error("offline");
  return new Response(JSON.stringify(body));
});

beforeEach(() => {
  viewer.levels = { ...NO_LEVELS, approvals: "write" };
  viewer.phone = false;
  viewer.data = { requests: [], issues: null };
  body = { reports: [SOUND, SUBS], ok: true };
  waiting = [];
  fail = false;
  asked = [];
  vi.clearAllMocks();
  actions.answerReport.mockResolvedValue({ ok: true, message: "Answer sent" });
  actions.closeReport.mockResolvedValue({ ok: true, message: "Report closed" });
  actions.reopenReport.mockResolvedValue({ ok: true, message: "Report opened again" });
  vi.stubGlobal("fetch", fetchMock);
  window.history.replaceState(null, "", "/requests");
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const open = async () => {
  render(<InboxView />);
  await screen.findByRole("heading", { name: "Something’s wrong with" });
};
const click = (name: string | RegExp) => act(async () => fireEvent.click(screen.getByRole("button", { name })));
const write = (text: string) => fireEvent.change(screen.getByRole("textbox", { name: "Your answer" }), { target: { value: text } });

describe("the reports in the inbox", () => {
  it("shows who, what, the file and what it shows first", async () => {
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "One problem was reported." })).toBeInTheDocument();
    expect(screen.getByText("S02E03")).toBeInTheDocument();
    expect(screen.getByText("S01, all episodes")).toBeInTheDocument();
    expect(screen.getByText("Only Italian sound.")).toBeInTheDocument();
    expect(screen.getByText("Subtitles.")).toBeInTheDocument();
    expect(screen.getByText("WEBDL-1080p · 3 GB · Sound: Italian · Subtitles: none")).toBeInTheDocument();
    expect(screen.getByText("Closed")).toBeInTheDocument();
    for (const who of ["You", "Answer"]) expect(screen.getAllByText(who).length).toBeGreaterThan(0);
  });

  it.each([
    [false, ["Something’s wrong with", "Would like to watch"]],
    [true, ["Would like to watch", "Something’s wrong with"]],
  ])("reads in the order it shows (phone: %s)", async (phone, order) => {
    viewer.phone = phone;
    waiting = [{ id: "os-1", title: "Paper Cranes", kind: "series", year: 2025, requesterName: "Milo" }];
    await open();
    await screen.findByRole("heading", { name: "Would like to watch" });
    expect(screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent)).toEqual(order);
  });

  it("links the title only with `library` read", async () => {
    await open();
    expect(screen.queryByRole("link", { name: "Midnight Ledger" })).toBeNull();
    viewer.levels = { ...viewer.levels, library: "read" };
    render(<InboxView />);
    expect(await screen.findByRole("link", { name: "Midnight Ledger" })).toHaveAttribute("href", "/library/series/1");
  });

  it("has no actions with `approvals` read", async () => {
    viewer.levels = { ...NO_LEVELS, approvals: "read" };
    await open();
    expect(screen.queryByRole("button", { name: /Answer|Close|Open/ })).toBeNull();
  });

  it("closes and opens again from the list, and reads the list and the number again", async () => {
    await open();
    const reads = asked.length;
    await click("Close the report about Midnight Ledger");
    expect(actions.closeReport).toHaveBeenCalledWith(7, undefined);
    expect(within(okRegion()).getByText("Report closed")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(asked.length).toBeGreaterThan(reads);
    await click("Open again: Copper Hollow");
    expect(actions.reopenReport).toHaveBeenCalledWith(8);
  });

  it("answers in a dialog, with the state that was shown", async () => {
    await open();
    await click("Answer about Midnight Ledger");
    const dialog = within(screen.getByRole("dialog"));
    expect(dialog.getByRole("button", { name: "Send answer" })).toBeDisabled();
    expect(dialog.getByRole("button", { name: "Close report" })).toBeEnabled();
    write("  On it. ");
    await click("Send answer");
    expect(actions.answerReport).toHaveBeenCalledWith(7, "On it.", "open");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("shows a refused answer as a failure", async () => {
    actions.answerReport.mockResolvedValue({ ok: false, message: "The answer was refused." });
    await open();
    await click("Answer about Midnight Ledger");
    write("On it.");
    await click("Send answer");
    expectFailed("The answer was refused.");
  });

  it("keeps a failed answer, and drops one that was sent although closing failed", async () => {
    await open();
    await click("Answer about Midnight Ledger");
    write("Done.");
    actions.closeReport.mockRejectedValueOnce(new Error("offline"));
    await click("Send and close");
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("That couldn’t be sent. Please try again.");
    expect(screen.getByRole("textbox")).toHaveValue("Done.");
    actions.closeReport.mockResolvedValueOnce({ ok: false, answered: true, changed: true, message: "Sent, not closed." });
    await click("Send and close");
    expect(screen.getByRole("textbox")).toHaveValue("");
    expect(within(screen.getByRole("dialog")).getByRole("alert")).toHaveTextContent("Sent, not closed.");
  });

  it("opens a closed one again from the dialog", async () => {
    await open();
    await click("Answer about Copper Hollow");
    await click("Open again");
    expect(actions.reopenReport).toHaveBeenCalledWith(8);
  });

  it("asks for the report the address names, and brings it into view once", async () => {
    const into = vi.fn();
    Element.prototype.scrollIntoView = into;
    onTestFinished(() => void delete (Element.prototype as Partial<Element>).scrollIntoView);
    window.history.replaceState(null, "", "/requests?report=8");
    await open();
    expect(asked).toContain("/api/issues/inbox?report=8");
    // The effect runs after the list is on the screen.
    await waitFor(() => expect(into).toHaveBeenCalledTimes(1));
    expect((into.mock.contexts[0] as HTMLElement).dataset.report).toBe("8");
  });

  it("opens a report's own page on a phone and goes back", async () => {
    viewer.phone = true;
    await open();
    await click("Midnight Ledger");
    expect(window.location.search).toBe("?report=7");
    const page = within(screen.getByRole("region", { name: "Midnight Ledger" }));
    expect(page.getByText("Looking.")).toBeInTheDocument();
    write("Hello");
    await click("Send answer");
    expect(actions.answerReport).toHaveBeenCalledWith(7, "Hello", "open");
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /Waiting$/ }));
      await new Promise((r) => setTimeout(r, 20));
    });
    expect(screen.getByRole("heading", { name: "Something’s wrong with" })).toBeInTheDocument();
  });

  it("opens the page from the address on a phone, without actions for a reader, and leaves when it is gone", async () => {
    viewer.phone = true;
    viewer.levels = { ...NO_LEVELS, approvals: "read" };
    window.history.replaceState(null, "", "/requests?report=7");
    vi.useFakeTimers({ shouldAdvanceTime: true });
    render(<InboxView />);
    await screen.findByRole("region", { name: "Midnight Ledger" });
    expect(screen.queryByRole("textbox")).toBeNull();
    body = { reports: [], ok: true };
    await act(async () => void (await vi.advanceTimersByTimeAsync(INBOX_REPORTS_POLL_MS)));
    expect(window.location.search).toBe("");
  });

  it("opens the phone page from the Answer button", async () => {
    viewer.phone = true;
    await open();
    await click("Answer about Midnight Ledger");
    expect(screen.getByRole("region", { name: "Midnight Ledger" })).toBeInTheDocument();
  });

  it("says when the reports can't be read", async () => {
    fail = true;
    render(<InboxView />);
    expect(await screen.findByText("The problem reports can’t be read right now.")).toBeInTheDocument();
  });
});

describe("the number on Requests", () => {
  const badge = () => renderHook(() => useNavSections()).result.current.find((s) => s.id === "requests")!.badge;

  it("counts open reports with the waiting requests, for who decides", () => {
    viewer.data = { requests: [{ status: "pending" }, { status: "approved" }], issues: { open: 2, items: [] } };
    expect(badge()).toBe(3);
    viewer.data = { requests: [{ status: "pending" }], issues: null };
    expect(badge()).toBe(1);
    viewer.levels = { ...NO_LEVELS, requests: "write" };
    viewer.data = { requests: [{ status: "pending" }], issues: { open: 2, items: [] } };
    expect(badge()).toBe(0);
  });
});
