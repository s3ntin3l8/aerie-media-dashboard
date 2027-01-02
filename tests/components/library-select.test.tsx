// "Select" on the library page: what is picked, how, and what is sent.
import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import React from "react";
import { ADMIN_LEVELS, NO_LEVELS } from "@/lib/auth/sections";
import type { LibraryEntry, LibraryPage } from "@/lib/media/libraryTypes";

const state = vi.hoisted(() => ({ phone: false, levels: {} as object, search: "" }));
const bulkUpdate = vi.hoisted(() => vi.fn());
const refresh = vi.hoisted(() => vi.fn());

vi.mock("@/app/(portal)/library/actions", () => ({ bulkUpdate }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(state.search) }));
vi.mock("next/link", () => ({
  default: ({ href, children, prefetch: _p, ...rest }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { href: string; prefetch?: boolean }) => (
    <a href={href} {...rest}>
      {children}
    </a>
  ),
}));
vi.mock("@/components/mobile/useIsMobile", () => ({ useIsMobile: () => state.phone }));
vi.mock("@/components/portal/DataProvider", () => ({ useRefresh: () => refresh }));
vi.mock("@/components/portal/PortalProvider", () => ({
  usePortal: () => ({ levels: state.levels, role: "admin", user: { id: "u1" }, modalOpen: false, paletteOpen: false, setModalOpen: vi.fn() }),
}));
vi.mock("@/components/hooks/useVisibleServices", () => ({ useVisibleServices: () => [] }));

import { Library } from "@/components/views/Library";
import { resetLibraryMemory } from "@/components/library/memory";
import { LONG_PRESS_MS } from "@/components/library/useLongPress";

const movie = (n: number): LibraryEntry => ({ kind: "movie", serviceId: "radarr", tmdbId: n, title: `Movie ${n}`, sortTitle: `movie ${n}`, state: "complete" });
const show: LibraryEntry = { kind: "series", serviceId: "sonarr", tvdbId: 1, title: "Show", sortTitle: "show", state: "complete" };
let items: LibraryEntry[] = [];
let usual: number | undefined;

const fetchMock = vi.fn(async (url: string) => {
  if (url.startsWith("/api/media/add-options")) return { ok: true, json: async () => ({ profiles: [{ id: 1, name: "HD" }, { id: 2, name: "Ultra" }], profileId: usual }) };
  if (url === "/api/downloads") return { ok: true, json: async () => ({ items: [] }) };
  const page: LibraryPage = { items, total: items.length, page: 1, pageSize: 50, counts: { movie: { all: 0, missing: 0 }, series: { all: 0, missing: 0 } }, genres: [], sources: [{ id: "radarr", kind: "movie", name: "Radarr", ok: true }] };
  return { ok: true, json: async () => page };
});

const tick = (ms = 0) => act(async () => void (await vi.advanceTimersByTimeAsync(ms)));
const draw = async () => {
  const view = render(<Library />);
  await tick();
  return view;
};
const boxes = () => screen.queryAllByRole("checkbox");
const box = (name: string) => screen.getByRole("checkbox", { name: new RegExp(`^${name}`) });
const checked = () => boxes().filter((b) => b.getAttribute("aria-checked") === "true").length;
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const bar = (name: string) => within(screen.getByRole("group", { name: "Selected titles" })).getByRole("button", { name });
const click = async (element: Element, init?: MouseEventInit) => {
  fireEvent.click(element, init);
  await tick();
};
const done = { ok: true, lines: ["2 movies changed."], undone: { movies: [], series: [] } };

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal("fetch", fetchMock);
  resetLibraryMemory();
  state.phone = false;
  state.levels = ADMIN_LEVELS;
  state.search = "";
  items = [movie(1), movie(2), movie(3), movie(4)];
  usual = undefined;
  bulkUpdate.mockReset().mockResolvedValue(done);
  refresh.mockClear();
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("Select mode", () => {
  it("is not offered with only library read", async () => {
    state.levels = { ...NO_LEVELS, library: "read" };
    await draw();
    expect(screen.queryByRole("button", { name: "Select" })).toBeNull();
  });

  it("turns tiles into checkboxes and back with Escape", async () => {
    const { container } = await draw();
    expect(container.querySelectorAll("a.aerie-lib-tile")).toHaveLength(4);
    await click(button("Select"));
    expect(container.querySelectorAll("a.aerie-lib-tile")).toHaveLength(0);
    await click(box("Movie 2"));
    expect(checked()).toBe(1);
    expect(screen.getByText("1 selected")).toBeInTheDocument();
    fireEvent.keyDown(window, { key: "Escape" });
    await tick();
    expect(boxes()).toHaveLength(0);
    await click(button("Select"));
    expect(checked()).toBe(0);
  });

  it("selects a range with shift, and all that is shown", async () => {
    await draw();
    await click(button("Select"));
    await click(box("Movie 3"));
    await click(box("Movie 1"), { shiftKey: true });
    expect(checked()).toBe(3);
    await click(box("Movie 2"));
    expect(checked()).toBe(2);
    await click(button("Select all shown"));
    expect(checked()).toBe(4);
  });

  it("keeps the selection when the list changes and says how many aren't shown", async () => {
    const view = await draw();
    await click(button("Select"));
    await click(box("Movie 1"));
    await click(box("Movie 2"));
    items = [movie(2), show];
    state.search = "q=x";
    view.rerender(<Library />);
    await tick();
    expect(screen.getByText("2 selected")).toBeInTheDocument();
    expect(screen.getByText("(1 not shown here)")).toBeInTheDocument();
  });

  it("sends the ids in two lists, reloads and leaves the mode", async () => {
    items = [movie(1), show];
    await draw();
    await click(button("Select"));
    await click(button("Select all shown"));
    const reads = fetchMock.mock.calls.length;
    expect(button("Change quality profile")).toBeDisabled();
    expect(button("Change quality profile")).toHaveAccessibleDescription(/not both/);
    await click(button("Look for better versions"));
    expect(bulkUpdate).toHaveBeenCalledWith({ movies: [1], series: [1], change: { action: "monitor" } });
    expect(boxes()).toHaveLength(0);
    expect(screen.getByText("2 movies changed.")).toBeInTheDocument();
    expect(refresh).toHaveBeenCalled();
    expect(fetchMock.mock.calls.length).toBeGreaterThan(reads);
    await click(button("Dismiss"));
    expect(screen.queryByText("2 movies changed.")).toBeNull();
  });

  it("keeps what failed selected", async () => {
    bulkUpdate.mockResolvedValue({ ok: true, lines: ["1 movie changed.", "1 movie is gone."], undone: { movies: [2], series: [] } });
    await draw();
    await click(button("Select"));
    await click(box("Movie 1"));
    await click(box("Movie 2"));
    await click(button("Stop looking"));
    expect(checked()).toBe(1);
    expect(box("Movie 2")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByRole("alert")).toHaveTextContent("1 movie is gone.");
  });

  it("says that the outcome is unknown when Aerie doesn't answer", async () => {
    bulkUpdate.mockRejectedValue(new Error("network"));
    await draw();
    await click(button("Select"));
    await click(box("Movie 1"));
    await click(bar("Search"));
    expect(screen.getByRole("alert")).toHaveTextContent("unknown");
    expect(checked()).toBe(1);
  });

  it("changes the quality profile with the chosen one", async () => {
    await draw();
    await click(button("Select"));
    await click(box("Movie 1"));
    await click(button("Change quality profile"));
    const dialog = screen.getByRole("dialog", { name: "Change quality profile" });
    fireEvent.change(within(dialog).getByRole("combobox"), { target: { value: "2" } });
    await click(within(dialog).getByRole("button", { name: "Apply" }));
    expect(bulkUpdate).toHaveBeenCalledWith({ movies: [1], series: [], change: { action: "profile", profileId: 2 } });
  });

  it("starts with the profile the service mostly uses", async () => {
    usual = 2;
    await draw();
    await click(button("Select"));
    await click(box("Movie 1"));
    await click(button("Change quality profile"));
    expect(within(screen.getByRole("dialog")).getByRole("combobox")).toHaveValue("2");
  });

  it("asks before searching more than 20 titles", async () => {
    items = Array.from({ length: 21 }, (_, i) => movie(i + 1));
    await draw();
    await click(button("Select"));
    await click(button("Select all shown"));
    await click(bar("Search"));
    const dialog = screen.getByRole("dialog", { name: "Search for 21 titles?" });
    await click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(bulkUpdate).not.toHaveBeenCalled();
    await click(bar("Search"));
    await click(within(screen.getByRole("dialog")).getByRole("button", { name: "Search 21 titles" }));
    expect(bulkUpdate).toHaveBeenCalledWith(expect.objectContaining({ change: { action: "search", confirmed: true } }));
  });
});

describe("long press on a phone", () => {
  const press = (element: Element, ms: number, move?: number) => {
    fireEvent.pointerDown(element, { pointerType: "touch", clientX: 10, clientY: 10 });
    if (move) fireEvent.pointerMove(element, { pointerType: "touch", clientX: 10, clientY: 10 + move });
    return tick(ms);
  };

  beforeEach(() => {
    state.phone = true;
  });

  it("starts the mode with that title, and the tap that ends it changes nothing", async () => {
    await draw();
    const tile = screen.getByRole("link", { name: /Movie 2/ });
    const menu = fireEvent.contextMenu(tile);
    expect(menu).toBe(false);
    await press(tile, LONG_PRESS_MS);
    expect(box("Movie 2")).toHaveAttribute("aria-checked", "true");
    fireEvent.pointerUp(box("Movie 2"));
    await click(box("Movie 2"));
    expect(box("Movie 2")).toHaveAttribute("aria-checked", "true");
    // The next tap is an ordinary one.
    fireEvent.pointerDown(box("Movie 3"), { pointerType: "touch" });
    fireEvent.pointerUp(box("Movie 3"));
    await click(box("Movie 3"));
    expect(checked()).toBe(2);
  });

  it("selects nothing for a short tap, a scroll or a cancelled touch", async () => {
    await draw();
    const tile = screen.getByRole("link", { name: /Movie 1/ });
    await press(tile, LONG_PRESS_MS - 100);
    fireEvent.pointerUp(tile);
    await tick(LONG_PRESS_MS);
    await press(tile, LONG_PRESS_MS, 30);
    await press(tile, 100);
    fireEvent.pointerCancel(tile);
    await tick(LONG_PRESS_MS);
    expect(boxes()).toHaveLength(0);
  });
});
