import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, renderHook, screen, cleanup, fireEvent, within, waitFor } from "@testing-library/react";
import React from "react";
import { renderToString } from "react-dom/server";
import { ADMIN_LEVELS, NO_LEVELS, type SectionLevels } from "@/lib/auth/sections";
import type { Announcement } from "@/lib/announcements";
import type { SimpleStatus } from "@/lib/simpleStatus";

const actions = vi.hoisted(() => ({
  createAnnouncement: vi.fn(), updateAnnouncement: vi.fn(), endAnnouncement: vi.fn(), hideAnnouncement: vi.fn(),
}));
vi.mock("@/app/(portal)/announcements/actions", () => actions);
vi.mock("@/app/(portal)/admin/actions", () => ({}));
const viewer = vi.hoisted(() => ({ levels: null as unknown as SectionLevels }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => ({ levels: viewer.levels, setModalOpen: vi.fn() }) }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => ({}), useRefresh: () => vi.fn() }));

import { AnnouncementBanner } from "@/components/announcements/AnnouncementBanner";
import { SystemAnnouncements } from "@/components/announcements/SystemAnnouncements";
import { plannedChip } from "@/components/announcements/usePlannedBreak";
import { SimpleStatusAnswers } from "@/components/status/SimpleStatusAnswers";
import { useSimpleStatus } from "@/components/hooks/useSimpleStatus";
import { AnnouncementsWidget } from "@/components/widgets";

const HOUR = 3_600_000;
const item = (id: number, over: Partial<Announcement> = {}): Announcement => ({
  id, text: `Message ${id}`, startsAt: new Date(Date.now() - HOUR).toISOString(), endsAt: null,
  maintenance: false, notify: false, current: true, hidden: false, ...over,
});
let feed: Announcement[] = [];

beforeEach(() => {
  viewer.levels = ADMIN_LEVELS;
  feed = [];
  vi.clearAllMocks();
  for (const fn of Object.values(actions)) fn.mockResolvedValue({ ok: true });
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify(feed))));
});
afterEach(() => vi.unstubAllGlobals());

describe("the banner", () => {
  it("shows current ones that aren't hidden, as plain text", async () => {
    feed = [
      item(1, { text: '<img src=x onerror=alert(1)> https://example.test' }),
      item(2, { hidden: true }),
      item(3, { current: false }),
    ];
    const { container } = render(<AnnouncementBanner />);
    expect(await screen.findByText(/<img src=x/)).toBeInTheDocument();
    expect(container.querySelector("img, a")).toBeNull();
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
  });

  it("hides one, and brings it back with the reason when that fails", async () => {
    feed = [item(1)];
    render(<AnnouncementBanner />);
    fireEvent.click(await screen.findByRole("button", { name: "Hide announcement" }));
    await waitFor(() => expect(screen.queryByText("Message 1")).toBeNull());
    expect(actions.hideAnnouncement).toHaveBeenCalledWith(1);
  });

  it("says why it could not be hidden", async () => {
    feed = [item(1)];
    actions.hideAnnouncement.mockRejectedValue(new Error("offline"));
    render(<AnnouncementBanner />);
    fireEvent.click(await screen.findByRole("button", { name: "Hide announcement" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("That didn't work.");
    expect(screen.getByText("Message 1")).toBeInTheDocument();
  });
});

describe("Tell everyone", () => {
  const open = () => {
    render(<SystemAnnouncements phone={false} />);
    fireEvent.click(screen.getByRole("button", { name: "Tell everyone" }));
    return screen.getByRole("dialog", { name: "Tell everyone" });
  };
  const write = (dialog: HTMLElement, text: string) =>
    fireEvent.change(within(dialog).getByRole("textbox", { name: "Message" }), { target: { value: text } });
  const submit = (dialog: HTMLElement) => fireEvent.click(within(dialog).getByRole("button", { name: "Show message" }));

  it("is not there without system write", () => {
    viewer.levels = { ...NO_LEVELS, system: "read" };
    const { container } = render(<SystemAnnouncements phone={false} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("sends now and two hours by default", async () => {
    const dialog = open();
    write(dialog, "Short break");
    submit(dialog);
    await waitFor(() => expect(actions.createAnnouncement).toHaveBeenCalled());
    const sent = actions.createAnnouncement.mock.calls[0][0];
    expect(sent).toMatchObject({ text: "Short break", startsAt: null, maintenance: false, notify: false });
    expect(Math.round((Date.parse(sent.endsAt) - Date.now()) / 60_000)).toBe(120);
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
  });

  it("asks for a notification when 'Also notify' is ticked, and shows what an existing one chose", async () => {
    const dialog = open();
    write(dialog, "Film night");
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /Also notify/ }));
    submit(dialog);
    await waitFor(() => expect(actions.createAnnouncement).toHaveBeenCalledWith(expect.objectContaining({ notify: true })));
    cleanup();
    feed = [item(7, { notify: true })];
    render(<SystemAnnouncements phone />);
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    expect(screen.getByRole("checkbox", { name: /Also notify/ })).toBeChecked();
  });

  it("offers no 'Until removed' for maintenance and falls back to two hours", () => {
    const dialog = open();
    fireEvent.click(within(dialog).getByRole("button", { name: "Until removed" }));
    expect(within(dialog).getByText("Stays until you end it.")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("checkbox", { name: /planned maintenance/ }));
    expect(within(dialog).queryByRole("button", { name: "Until removed" })).toBeNull();
    expect(within(dialog).getByRole("button", { name: "2 hours" })).toHaveAttribute("aria-pressed", "true");
  });

  it("names what is wrong, here and from the server", async () => {
    const dialog = open();
    submit(dialog);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("Write a message.");
    write(dialog, "Later");
    fireEvent.click(within(dialog).getByRole("button", { name: "Later" }));
    fireEvent.change(within(dialog).getByLabelText("Start"), { target: { value: "2099-01-01T10:00" } });
    fireEvent.click(within(dialog).getByRole("button", { name: "Pick a time" }));
    fireEvent.change(within(dialog).getByLabelText("End"), { target: { value: "2099-01-01T09:00" } });
    submit(dialog);
    expect(within(dialog).getByRole("alert")).toHaveTextContent("The end must be after the start.");
    expect(actions.createAnnouncement).not.toHaveBeenCalled();

    actions.createAnnouncement.mockResolvedValue({ ok: false, message: "No." });
    fireEvent.change(within(dialog).getByLabelText("End"), { target: { value: "2099-01-01T11:00" } });
    submit(dialog);
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("No."));
    actions.createAnnouncement.mockRejectedValue(new Error("offline"));
    // The message shows a moment before the button stops saying "Saving…".
    await within(dialog).findByRole("button", { name: "Show message" });
    submit(dialog);
    await waitFor(() => expect(within(dialog).getByRole("alert")).toHaveTextContent("That didn't work."));
  });

  it("changes a showing one without moving its start", async () => {
    feed = [item(7, { endsAt: new Date(Date.now() + HOUR).toISOString(), maintenance: true })];
    render(<SystemAnnouncements phone />);
    fireEvent.click(await screen.findByRole("button", { name: "Change" }));
    const dialog = screen.getByRole("dialog", { name: "Change announcement" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Today" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "2 hours" }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Save" }));
    await waitFor(() => expect(actions.updateAnnouncement).toHaveBeenCalled());
    expect(actions.updateAnnouncement.mock.calls[0]).toMatchObject([7, { startsAt: null, maintenance: true }]);
  });

  it("lists planned ones and ends one on the second tap", async () => {
    feed = [item(7, { current: false, startsAt: new Date(Date.now() + HOUR).toISOString() })];
    actions.endAnnouncement.mockResolvedValue({ ok: false, message: "That announcement is already gone." });
    render(<SystemAnnouncements phone={false} />);
    expect(await screen.findByText(/^From .*until removed$/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "End" }));
    expect(actions.endAnnouncement).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "End it now" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("already gone");
    expect(actions.endAnnouncement).toHaveBeenCalledWith(7);
  });
});

describe("the dashboard widget", () => {
  it("shows the current ones, hidden or not", async () => {
    feed = [item(1, { hidden: true }), item(2), item(3, { current: false })];
    render(<AnnouncementsWidget />);
    expect(await screen.findByText("Message 1")).toBeInTheDocument();
    expect(screen.getByText("Message 2")).toBeInTheDocument();
    expect(screen.queryByText("Message 3")).toBeNull();
  });

  it("is empty without any", () => {
    render(<AnnouncementsWidget />);
    expect(screen.getByText("No announcements")).toBeInTheDocument();
  });
});

describe("the simple status", () => {
  const until = new Date();
  until.setHours(23, 59, 0, 0);
  const status: SimpleStatus = {
    chip: { tone: "planned", text: "Planned break", short: "Break" },
    headline: "Planned break",
    detail: "Please try again later.",
    answers: [{ key: "watching", title: "Watching", tone: "planned", word: "Planned break", text: "" }],
    notices: [{ id: 1, text: "<b>Back soon</b>" }],
    plannedUntil: until.toISOString(),
    checkedAt: new Date().toISOString(),
  };

  it("writes the end in the person's time, and shows the announcements as text", () => {
    render(<SimpleStatusAnswers status={status} />);
    expect(screen.getByRole("heading")).toHaveTextContent("Planned break until 23:59");
    expect(screen.getByText("Planned break until 23:59.")).toBeInTheDocument();
    expect(screen.getByRole("list", { name: "Announcements" })).toHaveTextContent("<b>Back soon</b>");
  });

  it("leaves the time out on the server, which doesn't know the zone", () => {
    expect(renderToString(<SimpleStatusAnswers status={status} />)).not.toContain("23:59");
  });

  it("gives the chip a short form", () => {
    expect(plannedChip("Planned break until 22:00")).toEqual({ text: "Planned break until 22:00", short: "Until 22:00" });
    expect(plannedChip("Planned break")).toEqual({ text: "Planned break", short: "Break" });
  });
});

describe("a failed status poll", () => {
  it("keeps the announcements it already had", async () => {
    const notices = [{ id: 1, text: "Back soon" }];
    const initial: SimpleStatus = {
      chip: { tone: "ok", text: "Everything works", short: "All good" }, headline: "Everything works", detail: "",
      answers: [], notices, checkedAt: new Date().toISOString(),
    };
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 500 })));
    const { result } = renderHook(() => useSimpleStatus("/api/status/simple", true, initial));
    await waitFor(() => expect(result.current?.headline).toBe("Can't check right now"));
    expect(result.current?.notices).toEqual(notices);
  });
});
