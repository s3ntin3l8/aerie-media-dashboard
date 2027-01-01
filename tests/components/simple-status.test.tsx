import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, within, act } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import { DEFAULT_SECTION_LEVELS } from "@/lib/db/defaults";
import { cantCheck, type SimpleStatus } from "@/lib/simpleStatus";

const nav = vi.hoisted(() => ({ path: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => nav.path }));
const portal = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/PortalProvider", () => ({ usePortal: () => portal.value }));
const data = vi.hoisted(() => ({ value: {} as Record<string, unknown> }));
vi.mock("@/components/portal/DataProvider", () => ({ useData: () => data.value, useSnapshot: (pick: (s: unknown) => unknown) => pick(data.value) }));

import { SimpleStatusChip } from "@/components/status/SimpleStatusChip";
import { SimpleStatusPage } from "@/components/views/SimpleStatusPage";

const status: SimpleStatus = {
  chip: { tone: "warn", text: "Plex is partly down", short: "Partly" },
  headline: "Plex isn't working right now",
  detail: "Jellyfin still works, so you can keep watching there.",
  link: { label: "Open Jellyfin", app: "jellyfin" },
  answers: [
    { key: "watching", title: "Watching", tone: "warn", word: "Partly working", text: "Plex is down. Jellyfin is up." },
    { key: "speed", title: "Speed", tone: "ok", word: "Good", text: "The server isn't busy." },
  ],
  checkedAt: new Date().toISOString(),
};

const fetchMock = vi.fn();
const reply = (body: unknown, ok = true) => Promise.resolve({ ok, status: ok ? 200 : 500, json: async () => body } as Response);
const as = (levels: unknown, role = "user", realRole = role) => {
  portal.value = { levels, role, realRole, setModalOpen: vi.fn() };
};
const friend = () => as(DEFAULT_SECTION_LEVELS.friends);
const flush = () => act(async () => {});

beforeEach(() => {
  nav.path = "/";
  fetchMock.mockReset().mockImplementation(() => reply(status));
  vi.stubGlobal("fetch", fetchMock);
  data.value = { services: [], storage: [], arrHealth: [], metrics: null };
  friend();
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

const chip = () => screen.getByRole("button", { name: "Status: Plex is partly down" });

describe("SimpleStatusChip", () => {
  it("shows the short status and opens the four answers as a panel", async () => {
    render(<SimpleStatusChip />);
    await flush();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/status/simple");
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(chip());
    const dialog = screen.getByRole("dialog", { name: status.headline });
    expect(dialog).toHaveClass("aerie-status-panel");
    expect(within(dialog).getByText("Partly working")).toBeInTheDocument();
    expect(within(dialog).getByRole("link", { name: "Open Jellyfin" })).toHaveAttribute("href", "/s/jellyfin");
    expect(within(dialog).getByText("Checked a few seconds ago")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("is a bottom sheet with the short word on a phone, closing on Escape, the scrim and a new page", async () => {
    const view = render(<SimpleStatusChip phone />);
    await flush();
    expect(chip()).toHaveTextContent("Partly");
    fireEvent.click(chip());
    expect(screen.getByRole("dialog")).toHaveClass("aerie-status-sheet");
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(chip());
    fireEvent.click(screen.getByRole("dialog").parentElement!);
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(chip());
    nav.path = "/requests";
    view.rerender(<SimpleStatusChip phone />);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  const monitored = (id: string, beats: number[]) => ({ id, name: id, cat: "automation", beats });

  it("tells system write how many problems System lists, and leads there", async () => {
    as(ADMIN_LEVELS, "admin");
    data.value = {
      services: [monitored("radarr", [1, 0, 0])],
      storage: [{ path: "/data", label: "Data", freeBytes: 9, totalBytes: 100 }],
      arrHealth: [],
    };
    render(<SimpleStatusChip />);
    await flush();
    expect(screen.getByRole("link", { name: "Status: 2 problems" })).toHaveAttribute("href", "/system");
    expect(screen.queryByRole("button")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says one problem in the singular", () => {
    as(ADMIN_LEVELS, "admin");
    data.value = { services: [monitored("radarr", [0, 0])] };
    render(<SimpleStatusChip phone />);
    expect(screen.getByRole("link", { name: "Status: 1 problem" })).toBeInTheDocument();
  });

  it("tells system write that everything works, or that it can't check", () => {
    as(ADMIN_LEVELS, "admin");
    data.value = { services: [monitored("radarr", [1, 1])] };
    const view = render(<SimpleStatusChip />);
    expect(screen.getByRole("link", { name: "Status: Everything works" })).toHaveAttribute("data-tone", "ok");
    view.unmount();
    data.value = { services: [monitored("radarr", [-1, -1])] };
    render(<SimpleStatusChip phone />);
    expect(screen.getByRole("link", { name: "Status: Can't check right now" })).toHaveTextContent("Unknown");
  });

  it("asks for the friend's view while an admin previews as a member", async () => {
    as(DEFAULT_SECTION_LEVELS.friends, "user", "admin");
    render(<SimpleStatusChip />);
    await flush();
    expect(fetchMock.mock.calls[0][0]).toBe("/api/status/simple?as=friend");
  });

  it("is absent without system read, and reads nothing", async () => {
    as(NO_LEVELS);
    const { container } = render(<SimpleStatusChip />);
    await flush();
    expect(container).toBeEmptyDOMElement();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("says it can't check after a failed read, and reads again each minute", async () => {
    vi.useFakeTimers();
    fetchMock.mockImplementationOnce(() => reply(status)).mockImplementation(() => reply({}, false));
    render(<SimpleStatusChip />);
    await flush();
    expect(chip()).toBeInTheDocument();
    await act(async () => void vi.advanceTimersByTime(60_000));
    expect(screen.getByRole("button", { name: "Status: Can't check right now" })).toBeInTheDocument();
  });
});

describe("SimpleStatusPage", () => {
  it("shows the same content, read as a friend, with a way back", async () => {
    const initial = { ...status, checkedAt: new Date(Date.now() - 180_000).toISOString() };
    fetchMock.mockImplementation(() => new Promise(() => {}));
    render(<SimpleStatusPage initial={initial} />);
    await flush();
    expect(screen.getByRole("heading", { level: 1, name: status.headline })).toBeInTheDocument();
    expect(screen.getByText("Checked 3 minutes ago")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Back" })).toHaveAttribute("href", "/");
    expect(fetchMock.mock.calls[0][0]).toBe("/api/status/simple?as=friend");
  });

  it("leaves the list out when it can't check", () => {
    fetchMock.mockImplementation(() => new Promise(() => {}));
    render(<SimpleStatusPage initial={cantCheck(new Date(Date.now() - 61_000).toISOString())} />);
    expect(screen.queryByRole("list")).toBeNull();
    expect(screen.getByText("Last tried a minute ago")).toBeInTheDocument();
  });
});
